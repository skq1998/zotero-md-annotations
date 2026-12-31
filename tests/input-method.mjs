import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {EditorState, EditorSelection} from '@codemirror/state';
import {ContextIndex} from '../editor/snippets.js';
import {InputTracker, mathSelection} from '../editor/input-method.js';

const scope = {};
runInNewContext(readFileSync('lib/latex-suite.js', 'utf8'), scope);
const syntax = scope.LatexSuite;
function at(text, options = {}) {
    const anchor = text.indexOf('|');
    assert.notEqual(anchor, -1, text);
    return EditorState.create({doc: text.replace('|', ''), selection: {anchor}, ...options});
}

for (const [expected, examples] of [
    [true, [
        '$|$', '$x|$', '正文$|a+b$后', '$x|', '$|', '$1|$', '$$|$$', '$$\\frac{|x}{y}$$',
        '费用 $10，公式 $x|$', '$2 + |3$', '$$|\nx\n$$',
        '价格 $10，公式 $x+\\text{中文}$，代码 \x60a$1\x60，行内 \x60typst: alpha + "说明"\x60\n$$\nE=|mc^2\n$$',
        '正文\n$$\n|\n$$', '$$\nx+y\nz|\n$$', '$$x % ignored\n|z$$', '$\\%|$', '$\\begin{ali|gned}$',
        '$\\text{汉字}|x$', '$$\\text{a\nb}|x$$', '$x^{n|}$', '$\\mathrm{m|}$',
        '\x60typst: |alpha\x60', '\x60typst:alpha| \x60', '~~~typst\n$ |a+b $\n~~~',
        '\x60\x60\x60typst\n$ a +\nb |$\n\x60\x60\x60', '~~~typst\n$ "汉字" |x $\n~~~',
        '~~~typst\n$ /* literal */ |x $\n~~~', '~~~js\n$y$\n~~~\n$|x$'
    ]],
    [false, [
        '|$a$', '$a$|', '$a$ |$b$', '你好|', '\\$|x', '$ |y', '费用 $12.5| USD', '$|20',
        '销量 $20 及 $30|', '费用 $10，公|式 $x$', '费用 $10，公式 $x$|', '$$|', '    $|x$',
        '\x60$x|$\x60', '\x60\x60\x60tex\n$x|$\n\x60\x60\x60',
        '$$\nx\n$$|', '$$x$$|', '$x % |comment', '$\\text{中文|}$', '$\\textbf{a{b|}c}$',
        '$$\\text{a\nb|c}$$', '~~~typst\n正文|', '~~~typst\n$ a $ |', '~~~typst\n$ // x|',
        '~~~typst\n$ /* nested /* a */x|', '~~~typst\n$ \x60raw|\x60', '\x60typst: "ab|c"\x60',
        '\x60typst: a\x60|', '\x60typ|st: a\x60', '~~~typst\n$ x $\n~~~\n中|文'
    ]]
]) {
    for (const example of examples) {
        assert.equal(mathSelection(at(example), new ContextIndex(), syntax), expected, example);
    }
}
const state = at('$x|+y$');
for (const [a,b,result] of [[1,2,true],[3,1,true],[0,5,false],[1,5,false]]) {
    assert.equal(mathSelection(state.update({selection:{anchor:a,head:b}}).state, new ContextIndex(), syntax), result);
}
assert.equal(mathSelection(at('$x|$', {extensions: EditorState.readOnly.of(true)}), new ContextIndex(), syntax), false);
assert.equal(mathSelection(at('$x|$', {extensions: EditorState.allowMultipleSelections.of(true),
    selection: EditorSelection.create([EditorSelection.cursor(1),EditorSelection.cursor(2)])}), new ContextIndex(), syntax), false);
console.log('LaTeX, Typst, commentary, technical arguments, prices and literal scopes passed');

const actions = [];
const win = Object.assign(new EventTarget(), {setTimeout, clearTimeout});
const index = new ContextIndex();
const view = {state: at('|$xy$'), dom: {ownerDocument: {defaultView: win}},
    contentDOM: new EventTarget(), hasFocus: false, plugin: () => index};
const service = {...syntax, set: (token, value) => actions.push(value)};
const tracker = new InputTracker(view, service);
function dispatch(spec) {
    const tr = view.state.update(spec);
    index.update(tr);
    view.state = tr.state;
    tracker.update({selectionSet: !!tr.selection, ...tr, state: tr.state, docChanged: tr.docChanged});
}
const move = anchor => dispatch({selection: {anchor}});
const emit = type => view.contentDOM.dispatchEvent(new Event(type));
move(1);
assert.deepEqual(actions, []);
view.hasFocus = true;
emit('focus');
move(2);
move(3);
dispatch({changes:{from:3, insert:'z'}});
assert.deepEqual(actions, [true], 'Only one enter, no per-key switches');
emit('compositionstart');
move(5);
move(2);
move(5);
assert.deepEqual(actions, [true, null], 'No exit during pre-edit');
emit('compositionend');
await new Promise(resolve => setTimeout(resolve, 5));
assert.deepEqual(actions, [true, null, false]);
emit('compositionstart');
move(2);
assert.equal(actions.length, 3, 'No entry during pre-edit');
emit('compositionend');
await new Promise(resolve => setTimeout(resolve, 5));
assert.equal(actions.at(-1), true);
view.hasFocus = false;
emit('blur');
view.hasFocus = true;
emit('focus');
emit('compositionstart');
emit('compositionend');
tracker.destroy();
emit('focus');
await new Promise(resolve => setTimeout(resolve, 5));
assert.deepEqual(actions, [true,null,false,true,false,true,null,false]);
console.log('Focus, composition deferral, cancellation and one transition per boundary passed');

let scanned = 0;
const cached = new ContextIndex();
const parser = {...syntax, advance(...args) { scanned++; return syntax.advance(...args); }};
let large = at('正文\n'.repeat(10000) + '$$\nx|\n$$');
assert.ok(mathSelection(large, cached, parser));
assert.equal(scanned, 10001);
for (let i=0; i<100; i++) {
    const tr = large.update(large.replaceSelection('x'));
    cached.update(tr);
    large = tr.state;
    assert.ok(mathSelection(large, cached, parser));
}
assert.equal(scanned, 10001);
const changed = large.update({changes:{from:large.doc.line(10001).from, to:large.doc.line(10001).to, insert:'~~~js'}});
cached.update(changed);
assert.equal(mathSelection(changed.state, cached, parser), false);
assert.equal(scanned, 10002);
console.log('Caret tracking reuses the 10,000-line prefix and invalidates changed fences');
