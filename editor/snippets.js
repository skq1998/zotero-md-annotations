import {isolateHistory} from '@codemirror/commands';
import {EditorView, ViewPlugin, keymap} from '@codemirror/view';
import {ChangeSet, EditorState, Prec, StateEffect, StateField, Transaction} from '@codemirror/state';

function mapField(field, changes, waiting = false) {
    return {
        // Adjacent empty fields start at the same offset. Inserted text
        // belongs only to the active one. Later fields move past it.
        anchor: changes.mapPos(field.anchor, waiting ? 1 : -1), head: changes.mapPos(field.head, 1),
        mirrors: field.mirrors.map(m => ({
            anchor: changes.mapPos(m.anchor, 1), head: changes.mapPos(m.head, 1)
        }))
    };
}
const mapQueue = (points, changes) => changes.empty ? points :
    points.map((p, i) => mapField(p, changes, i > 0));
const placeholders = StateEffect.define({
    map: mapQueue
});
const empty = Object.freeze([]);
const session = StateField.define({
    create: () => empty,
    update(queue, tr) {
        const change = tr.effects.find(e => e.is(placeholders));
        if (change) {
            const fields = change.value, first = fields[0];
            // A trailing empty stop is the exit caret, not another field.
            if (fields.length === 1 && first.anchor === first.head && !first.mirrors.length) return empty;
            return fields;
        }
        if (!queue.length || tr.isUserEvent('undo') || tr.isUserEvent('redo') ||
            tr.isUserEvent('select.pointer')) return empty;
        const mapped = tr.docChanged ? mapQueue(queue, tr.changes) : queue;
        const cursor = tr.newSelection.main;
        if (cursor.from < mapped[0].anchor || cursor.to > mapped[0].head) return empty;
        return mapped;
    }
});

// Public view of pending fields for editor feedback. Use document offsets
// (including empty fields), without exposing mutable session objects.
export function snippetFields(state) {
    const pending = state.field(session, false);
    if (!pending?.length) return empty;
    const points = [];
    for (const [i, field] of pending.entries()) {
        const active = i === 0;
        points.push({from: field.anchor, to: field.head, active, mirror: false});
        for (const {anchor, head} of field.mirrors)
            points.push({from: anchor, to: head, active, mirror: true});
    }
    return points.sort((a, b) => a.from - b.from || a.to - b.to);
}

function mirrorEdits(doc, [field, ...next]) {
    const insert = doc.sliceString(field.anchor, field.head);
    const edits = [], mirrors = [];
    let shift = 0;
    for (const {anchor, head} of field.mirrors) {
        if (doc.sliceString(anchor, head) !== insert) edits.push({from: anchor, to: head, insert});
        // Preserve the boundaries even if two empty mirrors coincide.
        mirrors.push({anchor: anchor + shift, head: anchor + shift + insert.length});
        shift += insert.length - (head - anchor);
    }
    const changes = ChangeSet.of(edits, doc.length);
    const fields = [{...field, mirrors}, ...next.map(p => mapField(p, changes, true))];
    return {changes, fields};
}

// Gecko owns the composition range until the final DOM change arrives.
// Updating a second range during pre-edit can move the IME to the first
// line. Join the one final echo to CodeMirror's composition undo group.
export function finishMirrors(view) {
    if (view.compositionStarted || view.state.readOnly) return;
    const fields = view.state.field(session, false);
    if (!fields?.[0]?.mirrors.length) return;
    const echo = mirrorEdits(view.state.doc, fields);
    if (!echo.changes.empty) view.dispatch({changes: echo.changes, selection: view.state.selection,
        effects: placeholders.of(echo.fields), userEvent: 'input.type.compose'});
}

// Echo ordinary edits within the active placeholder in the same transaction.
// Never copy changes that span a field boundary or replace the document.
const mirror = EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged || tr.isUserEvent('input.type.compose') ||
        tr.isUserEvent('undo') || tr.isUserEvent('redo')) return tr;
    const pending = tr.startState.field(session, false), field = pending?.[0];
    if (!field?.mirrors.length) return tr;
    if (tr.effects.some(e => e.is(placeholders))) return tr;
    let inside = true;
    tr.changes.iterChangedRanges((a, b) => {
        if (a < field.anchor || b > field.head) inside = false;
    });
    if (!inside) return tr;
    const echo = mirrorEdits(tr.newDoc, mapQueue(pending, tr.changes));
    if (echo.changes.empty) return tr;
    return [tr, {changes: echo.changes, selection: tr.newSelection,
        effects: placeholders.of(echo.fields), sequential: true}];
});

// Cache lexical scope at line starts, not document strings. Typing in the
// current line reuses every earlier entry, even with live preview turned off.
export class ContextIndex {
    lines = [null];
    through = 0;
    update({docChanged, changes, startState, selectionSet}) {
        if (docChanged || selectionSet) this.separateAt = undefined;
        if (!docChanged || !this.through) return;
        changes.iterChangedRanges(from => {
            if (from >= this.through) return;
            const line = startState.doc.lineAt(from);
            this.lines.length = line.number;
            this.through = line.from;
        });
    }
    before(doc, line, suite) {
        if (line.number > this.lines.length) {
            for (const text of doc.iterLines(this.lines.length, line.number)) {
                this.lines.push(suite.advance(this.lines.at(-1), text));
            }
            this.through = line.from;
        }
        return this.lines[line.number - 1];
    }
}
const contextIndex = ViewPlugin.fromClass(ContextIndex);

// Apply the rewrite after composition so one undo recovers the original input.
export function yenMath(state, suite, index) {
    const {main, ranges} = state.selection, {doc} = state;
    if (state.readOnly || ranges.length > 1 || !main.empty) return null;
    const line = doc.lineAt(main.head);
    const edit = suite.matchYen(line.text.slice(0, main.head - line.from),
        state.sliceDoc(main.head, main.head + 256), index.before(doc, line, suite));
    if (!edit) return null;
    const from = main.head - edit.remove;
    return {
        changes: {from, to: main.head, insert: edit.text}, selection: {anchor: from + edit.caret},
        annotations: isolateHistory.of('full'), scrollIntoView: true, userEvent: 'input.complete'
    };
}

const committedInput = suite => ViewPlugin.fromClass(class {
    constructor(view) {
        this.view = view;
        this.end = () => {
            if (!this.pending && !view.state.field(session, false)?.[0]?.mirrors.length) return;
            view.dom.ownerDocument.defaultView.setTimeout(() => {
                if (!this.view) return;
                finishMirrors(view);
                this.apply();
            }, 0);
        };
        view.contentDOM.addEventListener('compositionend', this.end);
    }
    update({docChanged, state, transactions}) {
        if (!docChanged) {
            if (this.pending !== state.selection.main.head) this.pending = 0;
            return;
        }
        this.pending = 0;
        const tr = transactions.at(-1);
        if (!tr?.isUserEvent('input.type')) return;
        tr.changes.iterChanges((a, b, c, d, text) => {
            if (d === state.selection.main.head && text.length && /[¥￥]/.test(text.sliceString(text.length - 1)))
                this.pending = d;
        });
        if (this.pending) Promise.resolve().then(() => this.apply());
    }
    apply() {
        const {view} = this;
        if (!this.pending || view.compositionStarted || view.composing) return;
        this.pending = 0;
        const spec = yenMath(view.state, suite, view.plugin(contextIndex));
        if (spec) view.dispatch(spec);
    }
    destroy() {
        this.pending = 0;
        this.view.contentDOM.removeEventListener('compositionend', this.end);
        this.view = null;
    }
});

export function completion(suite) {
    if (!suite) return [];
    return [session, mirror, contextIndex, committedInput(suite), Prec.high(keymap.of([
        {key: 'Tab', run: view => complete(view, '', suite)}
    ])), EditorView.inputHandler.of((view, from, to, text, insert) => {
        const {main} = view.state.selection;
        // Handle a single, committed character. Paste, undo, IME pre-edit and
        // changes elsewhere in the DOM must never be treated as shortcuts.
        if (text.length !== 1 || from !== main.from || to !== main.to) return false;
        // Keep a completed inline command tight against its closing dollar,
        // but don't turn a following letter into part of the command name.
        if (/^[A-Za-z]$/.test(text) && main.empty && view.plugin(contextIndex).separateAt === from) {
            if (view.composing || view.compositionStarted || view.state.readOnly ||
                view.state.selection.ranges.length !== 1 || insert?.().isUserEvent('input.type.compose')) return false;
            view.dispatch({changes: {from, insert: ' ' + text}, selection: {anchor: from + 2},
                scrollIntoView: true, userEvent: 'input.type'});
            return true;
        }
        if (!suite.accepts(text)) return false;
        return complete(view, text, suite, insert);
    })];
}

function groupStops(stops, base) {
    const groups = [], ids = new Map();
    for (const stop of stops) {
        const anchor = base + stop.start;
        const point = {anchor, head: anchor + stop.length};
        const existing = ids.get(stop.id);
        if (existing) existing.mirrors.push(point);
        else {
            const field = {...point, mirrors: []};
            groups.push(field);
            if (stop.id !== undefined) ids.set(stop.id, field);
        }
    }
    return groups;
}

function complete(view, key, suite, insert) {
    const {state} = view, selection = state.selection.main;
    if (state.readOnly || view.composing || view.compositionStarted || state.selection.ranges.length !== 1) return false;
    const pending = state.field(session);
    const {from: start, to} = selection;
    if (!key && pending.length > 1 && !(selection.empty && state.sliceDoc(Math.max(0, to - 3), to) === 'par')) {
        const next = pending.slice(1);
        view.dispatch({selection: next[0], effects: placeholders.of(next), scrollIntoView: true});
        return true;
    }
    if (!selection.empty && key !== '/') return false;
    const line = state.doc.lineAt(start);
    if (to > line.to) return false;
    const prior = view.plugin(contextIndex).before(state.doc, line, suite);
    const before = line.text.slice(0, start - line.from);
    const after = state.sliceDoc(to, to + 256);
    const edit = suite.match(before, key, after, state.sliceDoc(start, to), prior);
    if (!edit || insert?.().isUserEvent('input.type.compose')) return false;
    if (edit.jump) {
        view.dispatch({selection: {anchor: to + edit.jump}, scrollIntoView: true});
        return true;
    }
    const from = to - edit.remove;
    const extra = (edit.extra || []).map(c => ({
        from: line.from + c.from + (c.from >= before.length ? to - start : 0), insert: c.insert
    }));
    let changes = state.changes([{from, to, insert: edit.text}, ...extra]);
    const base = extra.reduce((pos, c) => pos + (c.from < from ? c.insert.length : 0), from);
    const points = groupStops(edit.stops || [], base);
    const caret = base + edit.text.length - (edit.back || 0);
    if (points.length && pending.length) {
        let queue = mapQueue(pending, changes);
        const parent = pending[0];
        if (parent.mirrors.length && from >= parent.anchor && to <= parent.head) {
            // A nested template must be mirrored now and its individual
            // fields must keep updating the corresponding copies later.
            if (edit.stops.length * (parent.mirrors.length + 1) > 256) return false;
            const echo = mirrorEdits(changes.apply(state.doc), queue);
            changes = changes.compose(echo.changes);
            queue = echo.fields;
            for (const {anchor} of queue[0].mirrors) {
                const copies = groupStops(edit.stops, base + anchor - queue[0].anchor);
                copies.forEach(({anchor, head, mirrors}, i) =>
                    points[i].mirrors.push({anchor, head}, ...mirrors));
            }
        }
        points.push(...queue.slice(1));
    }
    const spec = {changes, selection: points[0] || {anchor: caret},
        annotations: [Transaction.userEvent.of('input.complete'), isolateHistory.of('full')], scrollIntoView: true};
    if (points.length) spec.effects = placeholders.of(points);
    view.dispatch(spec);
    if (edit.separate) view.plugin(contextIndex).separateAt = caret;
    return true;
}
