import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {EditorState} from '@codemirror/state';
import {history, undo} from '@codemirror/commands';
import {snippetExtensions, snippetKey} from '../editor/snippets.js';

const scope = {};
runInNewContext(readFileSync('lib/latex-suite.js','utf8'), scope);
const suite = scope.LatexSuite;
const view = {dispatch(spec) { view.state = view.state.update(spec).state; }};
function init(doc = '', anchor = doc.length) {
    view.state = EditorState.create({doc, selection: {anchor}, extensions: [history(), snippetExtensions]});
}
function type(...keys) {
    for (const part of keys) for (const key of part === 'Tab' ? [part] : part) {
        if (!snippetKey(view, {key}, suite)) {
            assert.notEqual(key, 'Tab', 'Tab ignored at ' + cursor());
            view.dispatch(view.state.replaceSelection(key));
        }
    }
}
function cursor() {
    const {from, to} = view.state.selection.main;
    return view.state.sliceDoc(0,from) + (from === to ? '|' : '['+view.state.sliceDoc(from,to)+']') + view.state.sliceDoc(to);
}
init();
type('mk');
assert.equal(cursor(), '$|$');
type('parn');
assert.equal(cursor(), '$\\frac{\\partial^{[n]} y}{\\partial x^{n}}$');
type('12');
assert.equal(cursor(), '$\\frac{\\partial^{12|} y}{\\partial x^{12}}$');
type('Tab','f','Tab','z','Tab','Tab','!');
assert.equal(cursor(), '$\\frac{\\partial^{12} f}{\\partial z^{12}}$!|');
type('dm(x/y','Tab',')','Tab','z');
assert.ok(cursor().endsWith('!\n$$\n\\left(\\frac{x}{y}\\right)\n$$\nz|'),cursor());
init();
type('mkpar','Tab','f','Tab','x','Tab','Tab');
assert.equal(cursor(),'$\\frac{\\partial f}{\\partial x}$|');
init();
type('mkpar2','f','Tab','t','Tab','Tab');
assert.equal(cursor(),'$\\frac{\\partial^{2} f}{\\partial t^{2}}$|');
init('$([x])$',4);
type('/','y','Tab');
assert.equal(cursor(),'$\\left(\\left[\\frac{x}{y}|\\right]\\right)$');
type('Tab','Tab','Tab');
assert.ok(cursor().endsWith('\\right)$|'));
init('$\\left(x\\right)$',8);
type('/','y','Tab','Tab','Tab');
assert.equal(cursor(),'$\\left(\\frac{x}{y}\\right)$|');
init();
type('mkddt','Tab');
assert.equal(cursor(),'$\\frac{d}{dt}$|');
init();
type('mk//','x','Tab','sq','y','Tab','Tab','Tab');
assert.equal(cursor(),'$\\frac{x}{\\sqrt{y}}$|');
init();
type('bookmark adm `mk dm`');
assert.equal(cursor(),'bookmark adm `mk dm`|');
suite.configure('zz ${0:x}+$0=$1');
init('$');
type('zz','q','Tab','r');
assert.equal(cursor(),'$q+q=r|');
init('$');
type('zz');
view.dispatch({changes: {from: 1, to: 2, insert: 'ab'}, selection: {anchor: 3}});
assert.equal(cursor(), '$ab|+ab=');
assert.ok(undo(view));
assert.equal(view.state.doc.toString(),'$x+x=');
suite.configure();
init('普通文本');
type('mk@a','Tab','。');
assert.equal(cursor(),'普通文本$\\alpha$。|');
init('首句\n结尾',2);
type('dmx','Tab');
assert.equal(cursor(),'首句\n$$\nx\n$$\n|结尾');
init('$x\\rangle$',2);
type('Tab','Tab');
assert.equal(cursor(),'$x\\rangle$|');
init();
type('mk(sum','i','Tab','n','Tab',')','Tab');
assert.equal(cursor(),'$\\left(\\sum_{i}^{n}\\right)$|');
init();
type('mkdint','0','Tab','1','Tab','f','Tab','t','Tab','Tab');
assert.equal(cursor(),'$\\int_{0}^{1} f\\,dt$|');
console.log('CM6 formula entry, linked placeholders, derivatives, nested sizing and Tabout passed');
