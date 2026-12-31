import {EditorSelection} from '@codemirror/state';
import {EditorView, keymap} from '@codemirror/view';
import {indentLess, indentMore} from '@codemirror/commands';

const item = /^(\s*(?:>\s?)*)(?:([-*+])|(\d{1,9})([.)]))(\s+)(\[[ xX]\]\s+)?/;
const literal = new Set(['FencedCode', 'CodeBlock', 'Formula', 'InlineCode']);

function inside(state, field, pos) {
    for (let node = state.field(field, false)?.tree?.resolveInner(pos, -1); node; node = node.parent) {
        if (literal.has(node.name)) return true;
    }
    return false;
}

// Start the next list item. An empty item moves out one level, or ends the list.
export function continueList(view, field) {
    const {state} = view, {main, ranges} = state.selection;
    if (view.composing || ranges.length > 1 || !main.empty) return false;
    const line = state.doc.lineAt(main.head), match = item.exec(line.text);
    if (!match || main.head < line.from + match[0].length || inside(state, field, main.head)) return false;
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
const inItem = command => view => item.test(view.state.doc.lineAt(view.state.selection.main.head).text) && command(view);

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

export const writing = [
    keymap.of([
        {key: 'Mod-b', run: toggle('**'), preventDefault: true},
        {key: 'Mod-i', run: toggle('*'), preventDefault: true},
        {key: 'Tab', run: inItem(indentMore), shift: inItem(indentLess)}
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
