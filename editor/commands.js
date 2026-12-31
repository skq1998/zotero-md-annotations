import {commandTree} from './preview.js';
import {EditorSelection} from '@codemirror/state';
import {EditorView, keymap} from '@codemirror/view';
import {indentLess, indentMore} from '@codemirror/commands';

const item = /^(\s*(?:>\s?)*)(?:([-*+])|(\d{1,9})([.)]))(\s+)(\[[ xX]\]\s+)?/;
const literal = new Set(['FencedCode', 'CodeBlock', 'Formula', 'InlineCode']);

function inside(tree, pos) {
    for (let node = tree.resolveInner(pos, -1); node; node = node.parent) {
        if (literal.has(node.name) && pos < node.to) return true;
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

export const writing = field => [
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
