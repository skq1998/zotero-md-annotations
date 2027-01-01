// Run after npm ci. Exercise the exact CodeMirror state field used in Zotero.
import assert from 'node:assert/strict';
import {EditorState} from '@codemirror/state';
import {preview, sourceMode, refresh} from '../editor/preview.js';
import {continueList, writing} from '../editor/commands.js';
import {ContextIndex, yenMath} from '../editor/snippets.js';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {EditorView, keymap} from '@codemirror/view';

const extension = preview(() => {});
const source = [
    '# Title', 'a **bold** *em* ~~old~~ [test](https://example.org) $x$ and \\$5',
    '', '$$', '\\begin{aligned}', 'a &= b + c \\\\', 'x &= 2', '\\end{aligned}', '$$',
    '', '\x60typst: alpha\x60', '', '\x60\x60\x60typst', '$ beta $', '\x60\x60\x60',
    '', '\x60$x$\x60', '', '\x60\x60\x60text', '$x$', '\x60\x60\x60'
].join('\n');
let state = EditorState.create({doc: source, extensions: [extension]});
const update = spec => { state = state.update(spec).state; };
function view() {
    if (state.field(extension).dirty) update({effects: refresh.of(null)});
    const widgets = [], classes = [];
    state.field(extension).ranges.between(0, state.doc.length, (from, to, decoration) => {
        if (decoration.spec.widget) widgets.push(state.sliceDoc(from, to));
        if (decoration.spec.class) classes.push(decoration.spec.class);
    });
    return {widgets, classes};
}
assert.equal(view().widgets.length, 4);
for (const name of ['bold','italic','strike','link','h1','code']) {
    assert.ok(view().classes.includes('cm-md-' + name), name);
}
update({selection: {anchor: source.indexOf('bold')}});
assert.ok(!view().classes.includes('cm-md-bold'));
update({selection: {anchor: source.indexOf('$x$') + 1}});
assert.equal(view().widgets.length, 3);
assert.ok(view().classes.includes('cm-md-bold'));
update({selection: {anchor: source.indexOf('aligned')}});
assert.equal(view().widgets.length, 3);
assert.ok(!view().widgets.some(text => text.includes('aligned')));
const selection = state.selection;
update({effects: sourceMode.of(true)});
assert.deepEqual(view(), {widgets: [], classes: []});
assert.ok(state.selection.eq(selection));
assert.equal(state.doc.toString(), source);
update({effects: sourceMode.of(false), selection: {anchor: 0}});
assert.equal(view().widgets.length, 4);
update({changes: {from: 0, insert: '$a$ '}});
assert.equal(view().widgets.length, 5);
update({selection: {anchor: 0, head: state.doc.length}});
assert.deepEqual(view(), {widgets: [], classes: []});
console.log('CM6 preview, Markdown, code isolation, LaTeX, Typst, selection and source toggle passed');

state = EditorState.create({extensions: [extension]});
for (const insert of ['#', '#', ' ', '标题']) {
    update(state.replaceSelection(insert));
    assert.ok(view().classes.includes('cm-md-heading-marker'));
    assert.ok(view().classes.includes(state.doc.length === 1 ? 'cm-md-h1' : 'cm-md-h2'));
}
update(state.replaceSelection('\n正文 $\\alpha$ 后文'));
assert.ok(!view().classes.includes('cm-md-heading-marker'));
assert.ok(view().classes.includes('cm-md-h2'));
assert.deepEqual(view().widgets, ['$\\alpha$']);
assert.equal(state.doc.lines, 2);
update({selection: {anchor: 4}});
assert.ok(view().classes.includes('cm-md-heading-marker'));
assert.ok(view().classes.includes('cm-md-h2'));
update({effects: sourceMode.of(true)});
assert.deepEqual(view(), {widgets: [], classes: []});

// No parsing or decoration rebuild between keystrokes, even in a long document.
const longText = '## 标题\n正文 $x$ 和 **重点**。\n\n'.repeat(200);
state = EditorState.create({doc: longText, selection: {anchor: longText.length}, extensions: [extension]});
const previousTree = state.field(extension).tree;
for (let i = 0; i < 100; ++i) {
    update(state.replaceSelection('中'));
    assert.equal(state.field(extension).tree, previousTree);
}
update(state.replaceSelection(' $y$'));
assert.equal(state.field(extension).dirty, true);
assert.equal(view().widgets.length, 201);
assert.notEqual(state.field(extension).tree, previousTree);
update({effects: sourceMode.of(true)});
update(state.replaceSelection(' $z$'));
assert.equal(state.field(extension).tree, undefined);
assert.equal(view().widgets.length, 0);
update({effects: sourceMode.of(false)});
assert.equal(view().widgets.length, 202);
console.log('Typing coalesces preview work and source mode skips parsing');

// An ordinary insertion may move every later formula, but mapping already
// handles that. Only an actual syntax change should replace the range set.
state = EditorState.create({doc: longText, extensions: [extension]});
const middle = longText.indexOf('正文', longText.length / 2);
update({selection: {anchor: middle}});
view();
update(state.replaceSelection('中'));
const mapped = state.field(extension).ranges;
view();
assert.equal(state.field(extension).ranges, mapped);
function firstWidget() {
    const iter = state.field(extension).ranges.iter();
    while (iter.value && !iter.value.spec.widget) iter.next();
    return iter.value.spec.widget;
}
const original = firstWidget();
update(state.replaceSelection('$y$ '));
assert.equal(view().widgets.length, 201);
assert.equal(firstWidget(), original);
update({selection: {anchor: state.doc.length}});
view();
assert.equal(firstWidget(), original);

// Compare against a full parse when fences change the interpretation of
// subsequent paragraphs, or distant edits are coalesced before a refresh.
function snapshot(s) {
    const result = [];
    for (const it = s.field(extension).ranges.iter(); it.value; it.next()) {
        const {widget, class: style} = it.value.spec;
        result.push([it.from, it.to, style, widget?.source, widget?.block]);
    }
    return result;
}
// A new editor hides all markup until it is used.
const fresh = (doc, selection) => EditorState.create({doc, selection, extensions: [extension]})
    .update({effects: refresh.of(null)}).state;
function compareFresh() {
    view();
    assert.deepEqual(snapshot(state), snapshot(fresh(state.doc, state.selection)));
}
update({changes: {from: middle, insert: '\n~~~\n'}});
compareFresh();
update({changes: {from: middle, to: middle + 5}});
compareFresh();
update({changes: {from: 0, insert: '$$\na \\approx b\n'}});
update({changes: {from: state.doc.length, insert: '\n\n## **标题**'}});
update({changes: {from: state.doc.line(3).from, insert: '$$\n\n'}});
compareFresh();
update({selection: {anchor: 4, head: state.doc.length - 1}});
compareFresh();
update({selection: {anchor: 1}});
compareFresh();
console.log('Mapped decoration identity, widget reuse, fences and multi-edit refresh passed');

// No second selection pass to reveal syntax after the caret has moved.
const nav = 'above\n## Title\nA $xyz$ B\n\n$$\nx^2\n$$\n\nafter';
state = EditorState.create({doc: nav, extensions: [extension]});
for (const anchor of [nav.indexOf('Title'), nav.indexOf('xyz'), nav.indexOf('$$'),
    nav.lastIndexOf('$$') + 2, nav.length]) {
    update({selection: {anchor}, userEvent: 'select'});
    assert.ok(!state.field(extension).dirty);
    assert.deepEqual(snapshot(state), snapshot(fresh(nav, {anchor})));
    if (anchor === nav.indexOf('Title')) assert.ok(view().classes.includes('cm-md-heading-marker'));
    if (anchor === nav.indexOf('xyz')) assert.ok(!view().widgets.includes('$xyz$'));
    if (anchor === nav.indexOf('$$') || anchor === nav.lastIndexOf('$$') + 2)
        assert.ok(!view().widgets.some(x => x.includes('x^2')));
}
assert.equal(view().widgets.length, 2);
console.log('Single-transaction navigation and formula edges passed');

// Opening a note shows it formatted, even where the initial selection is.
for (const doc of ['## Title', '$$\nx^2\n$$\n\ntext', '- item']) {
    state = EditorState.create({doc, extensions: [extension]});
    const opened = snapshot(state);
    assert.ok(!view().classes.includes('cm-md-heading-marker'));
    if (doc[0] !== '#') assert.equal(view().widgets.length, 1);
    update({selection: {anchor: 0}});
    assert.notDeepEqual(snapshot(state), opened);
}
// Bullets are drawn except where they are edited. Numbers stay.
state = EditorState.create({doc: '- a\n- b\n\n1. c\n\n~~~\n- d\n~~~', extensions: [extension]});
assert.deepEqual(view().widgets, ['-', '-']);
update({selection: {anchor: 5}});
assert.deepEqual(view().widgets, ['-']);
update({selection: {anchor: 7}});
assert.deepEqual(view().widgets, ['-', '-']);

const press = (doc, run, anchor = doc.length, head = anchor) => {
    const editor = {composing: false, state: EditorState.create({doc, selection: {anchor, head}, extensions: [extension]}),
        dispatch: spec => { editor.state = (spec.state ? spec : editor.state.update(spec)).state; }};
    const handled = run(editor);
    const {from, to} = editor.state.selection.main;
    const text = editor.state.doc.toString();
    return handled && text.slice(0, from) + (from === to ? '|' : '[' + text.slice(from, to) + ']') + text.slice(to);
};
const enter = editor => continueList(editor, extension);
for (const [before, after] of [
    ['- 一', '- 一\n- |'], ['  * a', '  * a\n  * |'], ['9. a', '9. a\n10. |'], ['1) a', '1) a\n2) |'],
    ['- [x] done', '- [x] done\n- [ ] |'], ['> - a', '> - a\n> - |'], ['- a\n- ', '- a\n|'], ['  - ', '- |'],
    ['text', false], ['-no', false], ['~~~\n- a', false]
]) assert.equal(press(before, enter), after, before);
assert.equal(press('- ab', enter, 3), '- a\n- |b');
assert.equal(press('- ab', enter, 0), false);

const keys = EditorState.create({extensions: [writing(extension)]}).facet(keymap).flat();
const key = name => keys.find(k => k.key === name).run;
const bold = key('Mod-b'), italic = key('Mod-i');
for (const [run, doc, from, to, after] of [
    [bold, 'a b c', 2, 3, 'a **[b]** c'], [bold, 'a **b** c', 4, 5, 'a [b] c'], [italic, 'a **b** c', 4, 5, 'a ***[b]*** c'],
    [italic, 'a ***b*** c', 5, 6, 'a **[b]** c'], [italic, '*b*', 1, 2, '[b]'], [bold, 'a b c', 1, 4, 'a **[b]** c'],
    [bold, '', 0, 0, '**|**'], [bold, '****', 2, 2, '|']
]) assert.equal(press(doc, run, from, to), after, doc);
assert.equal(press('text', key('Tab')), false);
assert.equal(press('- a', key('Tab')), '  - a|');

const [wrap] = EditorState.create({extensions: [writing(extension)]}).facet(EditorView.inputHandler);
assert.equal(press('let x^2 be', v => wrap(v, 4, 7, '$'), 4, 7), 'let $[x^2]$ be');
assert.equal(press('let x', v => wrap(v, 5, 5, '$')), false);
assert.equal(press('let x', v => wrap(v, 4, 5, 'y'), 4, 5), false);
console.log('Formatted opening, bullets, lists, emphasis keys and wrapping passed');

// A Chinese input method types yen signs. Two start a formula, four a display formula.
const scope = {};
for (const file of ['default-rules.js', 'latex-suite.js']) runInNewContext(readFileSync('lib/' + file, 'utf8'), scope);
const yen = (text, source = false) => press(text.replace('|', ''), view => {
    if (source) view.dispatch({effects: sourceMode.of(true)});
    const spec = yenMath(view.state, scope.LatexSuite, new ContextIndex());
    if (spec) view.dispatch(spec);
    return Boolean(spec);
}, text.indexOf('|'));
for (const [before, after] of [
    ['由 ¥¥| 得', '由 $|$ 得'], ['￥￥|', '$|$'], ['¥￥|', '$|$'], ['价格 ¥|', false], ['¥|100', false], ['a¥¥¥|', false],
    ['$¥|$', '$$|$$'], ['$$¥|$$', '$$|$$'], ['$x¥|$ 后', '$x$| 后'], ['$$x¥|$$ 后', '$$x$$| 后'],
    ['$x¥|y$', false], ['$x¥¥|y$', false], ['$a$¥|$b$', false], ['$a$ ¥¥|', '$a$ $|$'], ['\\$5 ¥¥|', '\\$5 $|$'],
    ['`¥¥|`', false], ['`$` ¥¥|', '`$` $|$'], ['~~~\n¥¥|\n~~~', false], ['$$\n¥¥|\n$$', false], ['- ¥¥|', '- $|$'],
    ['~~~js\n¥¥|', false], ['    ¥¥|', false], ['\x60code ¥¥|', false], ['\\¥¥|', false],
    ['$$\nx¥|$$', '$$\nx$$|'], ['$$\nx¥|\n$$', '$$\nx\n$$|'], ['¥¥¥¥|', '$$|$$'],
    ['$$\n¥¥|', false], ['$x¥¥|', false], ['$$\n- a\n¥¥|\n$$', false], ['\x60typst: ¥¥|', false]
]) for (const source of [false, true]) assert.equal(yen(before, source), after, before);
scope.LatexSuite.configure(undefined, undefined, {entry: false});
assert.equal(yen('¥¥|'), false);
assert.equal(yen('$x¥|$'), false);
console.log('Yen signs from a Chinese input method start and leave formulas');

const tab = key('Tab'), unindent = keys.find(k => k.key === 'Tab').shift;
for (const source of [false, true]) {
    const run = command => view => {
        if (source) view.dispatch({effects: sourceMode.of(true)});
        return command(view);
    };
    for (const doc of ['~~~typst\n- a\n~~~', '```typst\n  - a\n```', '```js\n- a', '    - a', '$$\n- a\n$$']) {
        const pos = doc.indexOf('- a') + 3;
        for (const command of [enter, tab, unindent]) assert.equal(press(doc, run(command), pos), false, doc);
    }
    assert.equal(press('- a', run(enter)), '- a\n- |');
    assert.equal(press('- a', run(tab)), '  - a|');
    assert.equal(press('  - a', run(unindent)), '- a|');
    assert.equal(press('- $x$', run(enter)), '- $x$\n- |');
    assert.equal(press('~~~\n- a\n~~~\n- b', run(tab), 0, 15), false);
}
for (const command of [enter, tab, unindent]) {
    assert.equal(press('- a', view => {
        view.dispatch({changes: {from: 0, insert: '~~~typst\n'}});
        return command(view);
    }), false);
}
console.log('Live, pending edits and source mode protect code and math from list commands');
