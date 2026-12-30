// Run after npm ci. Exercise the exact CodeMirror state field used in Zotero.
import assert from 'node:assert/strict';
import {EditorState} from '@codemirror/state';
import {preview, sourceMode, refresh} from '../editor/preview.js';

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
function compareFresh() {
    view();
    const fresh = EditorState.create({doc: state.doc, selection: state.selection, extensions: [extension]});
    assert.deepEqual(snapshot(state), snapshot(fresh));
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
    assert.deepEqual(snapshot(state), snapshot(EditorState.create({
        doc: nav, selection: {anchor}, extensions: [extension]
    })));
    if (anchor === nav.indexOf('Title')) assert.ok(view().classes.includes('cm-md-heading-marker'));
    if (anchor === nav.indexOf('xyz')) assert.ok(!view().widgets.includes('$xyz$'));
    if (anchor === nav.indexOf('$$') || anchor === nav.lastIndexOf('$$') + 2)
        assert.ok(!view().widgets.some(x => x.includes('x^2')));
}
assert.equal(view().widgets.length, 2);
console.log('Single-transaction navigation and formula edges passed');
