// Run after npm ci. Exercise the exact CodeMirror state field used in Zotero.
import assert from 'node:assert/strict';
import {EditorState} from '@codemirror/state';
import {preview, sourceMode} from '../editor/preview.js';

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

import {bounds} from '../editor/layout.js';
const pane = {width: 1000, height: 418};
const center = {x: 160, y: 30, width: 680, height: 358};
const small = bounds(pane, center, -210, -110, true);
assert.deepEqual(small, {x: 160, y: 30, width: 470, height: 248});
const moved = bounds(pane, small, 168, 75, false);
assert.deepEqual(moved, {x: 328, y: 105, width: 470, height: 248});
assert.deepEqual(bounds(pane, moved, -2000, 1000, false), {x: 12, y: 158, width: 470, height: 248});
assert.deepEqual(bounds(pane, moved, 2000, 1000, true), {x: 328, y: 105, width: 660, height: 301});
assert.deepEqual(bounds({width: 260, height: 150}, moved, 0, 0, false),
    {x: 12, y: 12, width: 236, height: 126});
console.log('Drag, two-axis resize and small-pane bounds passed');
