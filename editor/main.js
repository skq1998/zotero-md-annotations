import {EditorState, StateEffect, StateField, Transaction} from '@codemirror/state';
import {EditorView, keymap, runScopeHandlers} from '@codemirror/view';
import {defaultKeymap, history, historyKeymap} from '@codemirror/commands';
import {layout} from './layout.js';
import {preview, sourceMode} from './preview.js';

const placeholders = StateEffect.define();
const stops = StateField.define({
    create: () => [],
    update(queue, tr) {
        const change = tr.effects.find(e => e.is(placeholders));
        if (change) return change.value;
        if (tr.isUserEvent('undo') || tr.isUserEvent('redo') || tr.isUserEvent('select.pointer')) return [];
        if (!tr.docChanged) return queue;
        return queue.map(({anchor, head}) => ({
            anchor: tr.changes.mapPos(anchor, 1),
            head: tr.changes.mapPos(head, 1)
        }));
    }
});

function snippetKey(view, event, suite) {
    if (!suite || view.composing || event.isComposing || event.keyCode === 229 ||
        event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return false;
    const {state} = view, selection = state.selection.main;
    const tab = event.key === 'Tab' && !event.shiftKey;
    if (!tab && event.key.length !== 1) return false;
    const pending = state.field(stops);
    if (tab && pending.length) {
        view.dispatch({selection: pending[0], effects: placeholders.of(pending.slice(1)), scrollIntoView: true});
        return true;
    }
    if (!selection.empty) return false;
    const to = selection.head;
    const edit = suite.match(state.sliceDoc(0, to), tab ? '' : event.key, state.sliceDoc(to, to + 4));
    if (!edit) return false;
    if (edit.jump) {
        view.dispatch({selection: {anchor: to + edit.jump}, scrollIntoView: true});
        return true;
    }
    const from = to - edit.remove;
    const points = (edit.stops || []).map(stop => ({
        anchor: from + stop.start, head: from + stop.start + stop.length
    }));
    const selectionAfter = points.shift() || {anchor: from + edit.text.length - (edit.back || 0)};
    const changes = state.changes({from, to, insert: edit.text});
    for (const point of pending) points.push({
        anchor: changes.mapPos(point.anchor, 1), head: changes.mapPos(point.head, 1)
    });
    view.dispatch({changes, selection: selectionAfter, effects: placeholders.of(points),
        annotations: Transaction.userEvent.of('input.complete'), scrollIntoView: true});
    return true;
}

export function mount(parent, source, save, render) {
    const field = preview(render);
    const view = new EditorView({
        parent, doc: source,
        extensions: [
            history(), keymap.of([...historyKeymap, ...defaultKeymap]),
            EditorView.lineWrapping, stops, field,
            EditorView.contentAttributes.of({'aria-label': 'Markdown 批注', spellcheck: 'false'}),
            EditorView.updateListener.of(update => {
                if (update.docChanged) save(update.state.doc.toString());
            })
        ]
    });
    const popup = parent.closest('.annotation-popup');
    const controls = popup ? layout(parent, popup) : {fit() {}, destroy() {}};
    return {
        fit: controls.fit,
        setSource(enabled) {
            view.dispatch({effects: sourceMode.of(enabled), scrollIntoView: true});
            view.focus();
        },
        handle: (event, suite) => snippetKey(view, event, suite),
        deleteKey(event) {
            if (!view.composing) runScopeHandlers(view, event, 'editor');
        },
        focus(hint) {
            if (hint) {
                let position = source.length;
                if (hint.index >= 0) {
                    let index = 0;
                    view.state.field(field).ranges.between(0, source.length, (from, to, deco) => {
                        if (deco.spec.widget && index++ === hint.index) position = from + deco.spec.widget.offset;
                    });
                } else if (hint.text) {
                    const start = source.indexOf(hint.text);
                    if (start >= 0) position = start + hint.offset;
                }
                view.dispatch({selection: {anchor: position}, scrollIntoView: true});
            }
            view.focus();
            view.requestMeasure();
        },
        text: () => view.state.doc.toString(),
        destroy() { controls.destroy(); view.destroy(); }
    };
}
