import {Compartment} from '@codemirror/state';
import {EditorView, GutterMarker, highlightActiveLineGutter, keymap, lineNumbers, lineNumberWidgetMarker, runScopeHandlers} from '@codemirror/view';
import {insertNewlineAndIndent, defaultKeymap, history, historyKeymap} from '@codemirror/commands';
import {preview, sourceMode, schedulePreview, refresh, forgetFormulas} from './preview.js';
import {continueList, writing} from './commands.js';
import {completion, withCompletionHistory} from './snippets.js';
import {snippetFeedback} from './snippet-feedback.js';
import {trackInput} from './input-method.js';
import {labels} from './labels.js';

// A rendered display equation occupies one block for several source lines.
class BlockNumber extends GutterMarker {
    constructor(number) { super(); this.number = number; }
    eq(other) { return this.number === other.number; }
    toDOM(view) { return view.dom.ownerDocument.createTextNode(String(this.number)); }
}

const numbering = [
    lineNumbers(), highlightActiveLineGutter(),
    lineNumberWidgetMarker.of((view, widget, block) =>
        widget?.block ? new BlockNumber(view.state.doc.lineAt(block.from).number) : null)
];

// CM normally skips block widgets during vertical cursor motion. Reveal the
// adjacent formula at its boundary, without overriding wrapped-line movement.
function enterBlock(view, field, down) {
    const {state} = view, {main, ranges} = state.selection;
    const decorations = state.field(field, false)?.ranges;
    if (!decorations?.size || view.composing || !main.empty || ranges.length !== 1) return false;
    const line = state.doc.lineAt(main.head);
    const target = down ? line.to + 1 : line.from - 1;
    if (target < 0 || target > state.doc.length) return false;
    let found = false;
    decorations.between(target, target, (from, to, deco) => {
        if (deco.spec.widget?.block && target === (down ? from : to)) found = true;
    });
    if (!found) return false;
    const next = view.moveVertically(main, down);
    if (next.head !== main.head && next.head >= line.from && next.head <= line.to) return false;
    view.dispatch({selection: {anchor: target}, effects: refresh.of(null),
        userEvent: 'select', scrollIntoView: true});
    return true;
}

// In Zotero's XHTML windows Gecko can leave the native caret before the
// inserted line break. The next native input then lands on the previous line.
function newline(view, field) {
    if (view.composing || !(field && continueList(view, field)) && !insertNewlineAndIndent(view)) return false;
    const selection = view.state.selection.main;
    if (selection.empty && view.root.activeElement === view.contentDOM) {
        const {node, offset} = view.domAtPos(selection.head);
        view.dom.ownerDocument.getSelection()?.collapse(node, offset);
    }
    return true;
}

export function mount(parent, source, onChange, render, plain = false, probe, showNumbers = false, suite = null, input = null) {
    const enter = list => view => {
        const finish = probe?.begin?.();
        const handled = newline(view, list && !plain && field);
        if (handled) finish?.('lineBreak');
        return handled;
    };
    const field = preview(render);
    const language = new Compartment();
    const gutter = new Compartment();
    const shortcuts = new Compartment();
    const keyboard = new Compartment();
    const inputExtensions = () => suite ? [completion(suite), snippetFeedback] : [];
    const extensions = enabled => [
        ...(enabled ? [field, schedulePreview(field, probe), writing(field),
            shortcuts.of(inputExtensions()), keyboard.of(trackInput(input))] : []),
        EditorView.contentAttributes.of({'aria-label': enabled ? labels.markdown : labels.plain, spellcheck: 'false'})
    ];
    const view = new EditorView({
        parent, doc: source,
        dispatchTransactions: (transactions, view) => view.update(withCompletionHistory(transactions)),
        extensions: [
            history(), keymap.of([
                {key: "Enter", run: enter(true), shift: enter(false)},
                {key: "ArrowDown", run: view => enterBlock(view, field, true)},
                {key: "ArrowUp", run: view => enterBlock(view, field, false)},
                ...historyKeymap, ...defaultKeymap
            ]),
            gutter.of(showNumbers ? numbering : []), EditorView.lineWrapping, language.of(extensions(!plain)),
            EditorView.updateListener.of(update => {
                if (update.docChanged) onChange();
                if (update.selectionSet && !update.docChanged &&
                    !update.startState.selection.eq(update.state.selection)) probe?.cursor?.();
                if (update.geometryChanged) probe?.begin?.()?.('geometry');
            })
        ]
    });
    let snapshot, text, disposed = false, waitingForCommit = false;
    // Another window (or the settings pane) may change input preferences
    // while this editor owns the IME. Install only the newest configuration
    // after CodeMirror has consumed the committed DOM change.
    let updateRules = false, updateKeyboard = false;
    function afterComposition() {
        parent.ownerDocument.defaultView.setTimeout(() => {
            waitingForCommit = false;
            refreshInput();
        }, 0);
    }
    function refreshInput() {
        if (disposed || plain || waitingForCommit) return;
        if (view.compositionStarted) {
            waitingForCommit = true;
            view.contentDOM.addEventListener('compositionend', afterComposition, {once: true});
            return;
        }
        const effects = [];
        if (updateRules) effects.push(shortcuts.reconfigure(inputExtensions()));
        if (updateKeyboard) effects.push(keyboard.reconfigure(trackInput(input)));
        updateRules = updateKeyboard = false;
        if (effects.length) view.dispatch({effects});
    }
    return {
        setInputMethod(next) {
            input = next;
            updateKeyboard = true;
            refreshInput();
        },
        forgetFormulas: () => forgetFormulas(view),
        setCompletion(next) {
            suite = next;
            updateRules = true;
            refreshInput();
        },
        setLineNumbers(enabled) {
            view.dispatch({effects: gutter.reconfigure(enabled ? numbering : [])});
        },
        setMarkdown(enabled) {
            view.dispatch({effects: language.reconfigure(extensions(enabled)), scrollIntoView: true});
            plain = !enabled;
            updateRules = updateKeyboard = false;
        },
        setSource(enabled) {
            // Consume pending DOM input before replacing formula decorations.
            if (!view.composing) view.observer.forceFlush();
            view.dispatch({effects: sourceMode.of(enabled), scrollIntoView: true});
            view.focus();
        },
        deleteKey(event) {
            if (!view.composing) runScopeHandlers(view, event, 'editor');
        },
        tabKey(event) { return !view.compositionStarted && runScopeHandlers(view, event, 'editor'); },
        focus(hint) {
            if (!plain && hint) {
                let position = source.length;
                if (hint.index >= 0) {
                    let index = 0;
                    view.state.field(field).ranges.between(0, source.length, (from, to, deco) => {
                        if (deco.spec.widget?.source && index++ === hint.index) position = from + deco.spec.widget.offset;
                    });
                } else if (hint.text) {
                    let start = source.indexOf(hint.text);
                    for (let i = hint.nth || 0; i > 0 && start >= 0; i--) {
                        const next = source.indexOf(hint.text, start + hint.text.length);
                        if (next < 0) break;
                        start = next;
                    }
                    if (start >= 0) position = start + hint.offset;
                }
                view.dispatch({selection: {anchor: position}, scrollIntoView: true});
            }
            view.focus();
        },
        caret: () => view.state.selection.main.head,
        // The tab can be removed before the DOM observer receives the final edit.
        flushInput() { view.observer.forceFlush(); },
        text() {
            // Save verification may poll the same immutable document several times.
            if (snapshot !== view.state.doc) {
                snapshot = view.state.doc;
                text = snapshot.toString();
            }
            return text;
        },
        destroy() {
            disposed = true;
            view.contentDOM.removeEventListener('compositionend', afterComposition);
            view.destroy();
        }
    };
}
