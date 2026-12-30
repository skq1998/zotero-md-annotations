import {Compartment} from '@codemirror/state';
import {EditorView, keymap, runScopeHandlers} from '@codemirror/view';
import {insertNewlineAndIndent, defaultKeymap, history, historyKeymap} from '@codemirror/commands';
import {preview, sourceMode, schedulePreview} from './preview.js';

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
        ...(enabled ? [field, schedulePreview(field)] : []),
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
    let snapshot, text;
    return {
        setMarkdown(enabled) {
            view.dispatch({effects: language.reconfigure(extensions(enabled)), scrollIntoView: true});
            plain = !enabled;
        },
        setSource(enabled) {
            view.dispatch({effects: sourceMode.of(enabled), scrollIntoView: true});
            view.focus();
        },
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
        text() {
            // Save verification may poll the same immutable document several times.
            if (snapshot !== view.state.doc) {
                snapshot = view.state.doc;
                text = snapshot.toString();
            }
            return text;
        },
        destroy() { view.destroy(); }
    };
}
