import {commandTree} from './preview.js';
import {EditorSelection} from '@codemirror/state';
import {EditorView, ViewPlugin, keymap} from '@codemirror/view';
import {indentLess, indentMore, isolateHistory} from '@codemirror/commands';

const item = /^(\s*(?:>\s?)*)(?:([-*+])|(\d{1,9})([.)]))(\s+)(\[[ xX]\]\s+)?/;
const code = new Set(['FencedCode', 'CodeBlock', 'InlineCode']);
const literal = new Set([...code, 'Formula']);

function inside(tree, pos, names = literal) {
    for (let node = tree.resolveInner(pos, -1); node; node = node.parent) {
        if (names.has(node.name) && pos < node.to) return true;
    }
    return false;
}

// An apparent list marker can split a display formula into multiple Markdown blocks.
function inDisplayMath(doc, tree, end) {
    let open = false;
    const prefix = doc.sliceString(0, end);
    for (const match of prefix.matchAll(/^[ \t]*\$\$[ \t]*$/gm)) {
        if (!inside(tree, match.index + match[0].indexOf('$') + 1)) open = !open;
    }
    return open;
}

function listContext(state, field) {
    const {main, ranges} = state.selection;
    if (state.readOnly || ranges.length !== 1) return;
    const line = state.doc.lineAt(main.head), match = item.exec(line.text);
    if (!match) return;
    const tree = commandTree(state, field);
    const marker = line.from + match[1].length;
    if (tree.resolveInner(marker, 1).name !== 'ListMark' ||
        inside(tree, main.head) || inDisplayMath(state.doc, tree, line.from)) return;
    return {line, match, tree};
}

// Start the next list item. An empty item moves out one level, or ends the list.
export function continueList(view, field) {
    const {state} = view, {main, ranges} = state.selection;
    if (view.composing || ranges.length > 1 || !main.empty) return false;
    const context = listContext(state, field);
    if (!context) return false;
    const {line, match} = context;
    if (main.head < line.from + match[0].length) return false;
    const [all, indent, bullet, number, dot, space, task] = match;
    if (!line.text.slice(all.length).trim()) {
        if (/^\s/.test(line.text) && indentLess(view)) return true;
        view.dispatch({changes: {from: line.from + indent.length, to: line.to},
            selection: {anchor: line.from + indent.length}, scrollIntoView: true, userEvent: 'delete'});
        return true;
    }
    const insert = state.lineBreak + indent + (bullet || Number(number) + 1 + dot) + space + (task ? '[ ] ' : '');
    view.dispatch({changes: {from: main.head, insert}, selection: {anchor: main.head + insert.length},
        scrollIntoView: true, userEvent: 'input'});
    return true;
}

// Elsewhere, Tab keeps moving the focus.
const inItem = (field, command) => view => {
    const context = !view.composing && listContext(view.state, field);
    if (!context) return false;
    const {from, to} = view.state.selection.main;
    // Indenting a mixed selection must not rewrite a fenced block.
    if (from !== to) {
        const {doc} = view.state;
        for (let n = doc.lineAt(from).number; n <= doc.lineAt(to - 1).number; n++) {
            const line = doc.line(n), match = item.exec(line.text);
            if (!match || context.tree.resolveInner(line.from + match[1].length, 1).name !== 'ListMark') return false;
        }
    }
    return command(view);
};

function stars(text, end) {
    return (end ? /\**$/ : /^\**/).exec(text)[0].length;
}
function toggle(mark) {
    const size = mark.length;
    // "**" also ends in "*", so an italic mark needs an odd number of stars.
    const marked = (before, after) => {
        const a = stars(before, true), b = stars(after, false);
        return size === 2 ? a >= 2 && b >= 2 : a % 2 === 1 && b % 2 === 1;
    };
    return view => {
        const {state} = view;
        if (view.composing || state.readOnly) return false;
        view.dispatch(state.update(state.changeByRange(({from, to}) => {
            const {doc} = state;
            if (marked(doc.sliceString(Math.max(0, from - 3), from), doc.sliceString(to, to + 3))) {
                return {changes: [{from: from - size, to: from}, {from: to, to: to + size}],
                    range: EditorSelection.range(from - size, to - size)};
            }
            // Marks next to a space are not Markdown.
            const text = doc.sliceString(from, to);
            if (text.trim()) {
                from += text.length - text.trimStart().length;
                to -= text.length - text.trimEnd().length;
            }
            return {changes: [{from, insert: mark}, {from: to, insert: mark}],
                range: EditorSelection.range(from + size, to + size)};
        }), {scrollIntoView: true, userEvent: 'input'}));
        return true;
    };
}

// The formula mark still open at the end of the text, and where its content starts.
function openMath(text) {
    let open = null;
    for (const {0: mark, index} of text.matchAll(/\\.|`[^`]*`|\$\$?/g)) {
        if (mark[0] !== '$') continue;
        if (!open) open = {mark, start: index + mark.length};
        else if (open.mark === mark) open = null;
        else if (mark === '$$') open = {mark: '$', start: index + 2};
    }
    return open;
}

// A Chinese input method types a yen sign for "$". Two of them start a formula, two more
// make it a display formula, and one before the closing mark leaves it.
export function yenMath(state, field) {
    const {main, ranges} = state.selection, {doc} = state;
    if (state.readOnly || ranges.length > 1 || !main.empty) return null;
    const line = doc.lineAt(main.head), head = main.head - line.from;
    const before = line.text.slice(0, head), after = line.text.slice(head);
    const count = /[¥￥]*$/.exec(before)[0].length;
    if (!count) return null;
    const tree = commandTree(state, field);
    if (inside(tree, main.head, code)) return null;
    const from = main.head - count, open = openMath(before.slice(0, -count));
    const change = (insert, caret) => ({
        changes: {from, to: main.head, insert}, selection: {anchor: from + caret},
        // Undo brings the typed signs back.
        annotations: isolateHistory.of('full'), scrollIntoView: true, userEvent: 'input'
    });
    if (open && after.startsWith(open.mark) && count < 3) {
        const {mark, start} = open, empty = start === head - count;
        if (mark === '$$') return change('', empty ? 0 : 2);
        if (!empty) return change('', 1);
        if (after[1] !== '$') return change('$$', 1);
    }
    return count === 2 && !inside(tree, main.head) ? change('$$', 1) : null;
}

// Input methods may insert the sign as a composition. Only edit the text when it has ended.
const yenInput = field => ViewPlugin.fromClass(class {
    constructor(view) {
        this.view = view;
        this.clock = view.dom.ownerDocument.defaultView;
        this.end = () => { this.clock.setTimeout(() => this.apply(), 0); };
        view.contentDOM.addEventListener('compositionend', this.end);
    }
    update(update) {
        if (!update.docChanged) return;
        this.typed = false;
        for (const tr of update.transactions) {
            if (tr.isUserEvent('input.type')) tr.changes.iterChanges((a, b, c, d, text) => {
                this.typed = /[¥￥]$/.test(text.toString());
            });
        }
        if (this.typed) Promise.resolve().then(() => this.apply());
    }
    apply() {
        if (!this.typed || this.view.composing) return;
        this.typed = false;
        const spec = yenMath(this.view.state, field);
        if (spec) this.view.dispatch(spec);
    }
    destroy() {
        this.typed = false;
        this.view.contentDOM.removeEventListener('compositionend', this.end);
    }
});

export const writing = field => [
    yenInput(field),
    keymap.of([
        {key: 'Mod-b', run: toggle('**'), preventDefault: true},
        {key: 'Mod-i', run: toggle('*'), preventDefault: true},
        {key: 'Tab', run: inItem(field, indentMore), shift: inItem(field, indentLess)}
    ]),
    // Typing a mark over selected text puts the text between two marks.
    EditorView.inputHandler.of((view, from, to, text) => {
        const {main, ranges} = view.state.selection;
        if (!['$', '*', '`'].includes(text) || view.composing || ranges.length > 1 ||
            main.empty || from !== main.from || to !== main.to) return false;
        view.dispatch({changes: [{from, insert: text}, {from: to, insert: text}],
            selection: {anchor: from + 1, head: to + 1}, scrollIntoView: true, userEvent: 'input.type'});
        return true;
    })
];
