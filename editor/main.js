import {Compartment, EditorState, StateEffect, StateField, Transaction} from '@codemirror/state';
import {EditorView, keymap, runScopeHandlers} from '@codemirror/view';
import {insertNewlineAndIndent, defaultKeymap, history, historyKeymap} from '@codemirror/commands';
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
    if (!tab && (event.key.length !== 1 || !suite.accepts(event.key))) return false;
    const pending = state.field(stops);
    if (tab && pending.length) {
        view.dispatch({selection: pending[0], effects: placeholders.of(pending.slice(1)), scrollIntoView: true});
        return true;
    }
    if (state.selection.ranges.length !== 1 || (!selection.empty && event.key !== '/')) return false;
    const to = selection.to;
    const edit = suite.match(state.sliceDoc(0, selection.from), tab ? '' : event.key,
        state.sliceDoc(to, to + 4), state.sliceDoc(selection.from, to));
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

// In Zotero's XHTML windows Gecko can leave the native caret before the
// inserted line break. The next native input then lands on the previous line.
function newline(view) {
    if (view.composing || !insertNewlineAndIndent(view)) return false;
    const selection = view.state.selection.main;
    if (selection.empty && view.root.activeElement === view.contentDOM) {
        const {node, offset} = view.domAtPos(selection.head);
        view.dom.ownerDocument.getSelection()?.collapse(node, offset);
    }
    return true;
}

export function mount(parent, source, onChange, render, plain = false) {
    const field = preview(render);
    const language = new Compartment();
    const extensions = enabled => [
        ...(enabled ? [stops, field] : []),
        EditorView.contentAttributes.of({'aria-label': enabled ? 'Markdown 批注' : '批注', spellcheck: 'false'})
    ];
    const view = new EditorView({
        parent, doc: source,
        extensions: [
            history(), keymap.of([{key: "Enter", run: newline, shift: newline}, ...historyKeymap, ...defaultKeymap]),
            EditorView.lineWrapping, language.of(extensions(!plain)),
            EditorView.updateListener.of(update => {
                if (update.docChanged) onChange();
            })
        ]
    });
    return {
        setMarkdown(enabled) {
            view.dispatch({effects: language.reconfigure(extensions(enabled)), scrollIntoView: true});
            plain = !enabled;
        },
        setSource(enabled) {
            view.dispatch({effects: sourceMode.of(enabled), scrollIntoView: true});
            view.focus();
        },
        handle: (event, suite) => !plain && snippetKey(view, event, suite),
        deleteKey(event) {
            if (!view.composing) runScopeHandlers(view, event, 'editor');
        },
        focus(hint) {
            if (!plain && hint) {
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
        destroy() { view.destroy(); }
    };
}
