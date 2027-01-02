import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {EditorState, Transaction} from '@codemirror/state';
import {history, redo, undo} from '@codemirror/commands';
import {EditorView, keymap} from '@codemirror/view';
import {completion, ContextIndex, finishMirrors, snippetFields, withCompletionHistory} from '../editor/snippets.js';

const scope = {};
for (const file of ['default-rules.js', 'latex-suite.js']) runInNewContext(readFileSync('lib/' + file, 'utf8'), scope);
const suite = scope.LatexSuite;
const view = {
    plugin() { return view.index; },
    dispatch(spec) {
        const transactions = Array.isArray(spec) ? spec : [spec instanceof Transaction ? spec : view.state.update(spec)];
        for (const tr of withCompletionHistory(transactions)) {
            assert.equal(tr.startState, view.state);
            view.index.update(tr);
            view.state = tr.state;
        }
    }
};
function init(doc = '', anchor = doc.length) {
    view.index = new ContextIndex();
    view.state = EditorState.create({doc, selection: {anchor}, extensions: [history(), completion(suite)]});
}
function insert(text, userEvent = 'input.type') {
    const {state} = view, {from, to} = state.selection.main;
    const def = () => state.update(state.replaceSelection(text), {userEvent});
    return state.facet(EditorView.inputHandler).some(f => f(view, from, to, text, def));
}
function tab() {
    return view.state.facet(keymap).flat().some(b => b.key === 'Tab' && b.run(view));
}
function type(...keys) {
    for (const part of keys) for (const key of part === 'Tab' ? [part] : part) {
        if (key === 'Tab') assert.ok(tab(), 'Tab ignored at ' + cursor());
        else if (!insert(key)) view.dispatch(view.state.replaceSelection(key));
    }
}
function cursor() {
    const {from, to} = view.state.selection.main;
    return view.state.sliceDoc(0,from) + (from === to ? '|' : '['+view.state.sliceDoc(from,to)+']') + view.state.sliceDoc(to);
}
init();
assert.deepEqual(snippetFields(EditorState.create()), []);
assert.deepEqual(snippetFields(view.state), []);
type('mk');
assert.equal(cursor(), '$|$');
type('parn');
const fields = () => snippetFields(view.state).map(({from, to, active, mirror}) =>
    [view.state.sliceDoc(from, to), active, mirror]);
assert.deepEqual(fields(), [['n',true,false], ['y',false,false], ['x',false,false], ['n',true,true], ['',false,false]]);
snippetFields(view.state)[0].from = 0;
assert.deepEqual(fields()[0], ['n',true,false]);
assert.equal(cursor(), '$\\frac{\\partial^{[n]} y}{\\partial x^{n}}$');
type('12');
assert.deepEqual(fields().filter(p => p[1]), [['12',true,false], ['12',true,true]]);
assert.equal(cursor(), '$\\frac{\\partial^{12|} y}{\\partial x^{12}}$');
type('Tab','f','Tab','z','Tab','Tab','!');
assert.deepEqual(snippetFields(view.state), []);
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
type('mkff', 'a', 'Tab', 'b', 'Tab');
assert.equal(cursor(), '$\\frac{a}{b}|$');
assert.deepEqual(snippetFields(view.state), []);
type('+1');
assert.deepEqual(snippetFields(view.state), []);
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
for (const [input, formula] of [
    ['@ax','\\alpha x'], ['sinxy','\\sin xy'], ['@asr','\\alpha^{2}'],
    ['@ghat','\\hat{\\gamma}'], ['@a@b','\\alpha\\beta'], ['x1hat','\\hat{x}_{1}'],
    ['x_ihat','\\hat{x}_i'], ['xhatbar2vec','\\vec{\\bar{\\hat{x}}}_{2}']
]) {
    init();
    type('mk',input,'Tab');
    assert.equal(cursor(), '$' + formula + '$|', input);
}
init('前文\n$(a+b)$',5);
view.dispatch({selection: {anchor: 5, head: 8}});
type('/','2','Tab','Tab','Tab');
assert.equal(cursor(), '前文\n$\\left(\\frac{a+b}{2}\\right)$|');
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
init('\x60typst: \x60', 8);
type('parn', '12', 'Tab', 'g', 'Tab', 't', 'Tab', 'Tab');
assert.equal(cursor(), '\x60typst: frac(partial^(12) g, partial t^(12))\x60|');
init('~~~typst\n$  $\n~~~', 11);
type('dint', '0', 'Tab', '1', 'Tab', 'f', 'Tab', 'z', 'Tab');
assert.equal(cursor(), '~~~typst\n$ integral_(0)^(1) f dif z| $\n~~~');
type('Tab');
assert.equal(cursor(), '~~~typst\n$ integral_(0)^(1) f dif z $|\n~~~');
init('\x60typst: \x60', 8);
type('par', 'Tab', 'f', 'Tab', 't', 'Tab', 'Tab');
assert.equal(cursor(), '\x60typst: frac(partial f, partial t)\x60|');
// Simulate Gecko's successive pre-edit transactions. The copy must retain
// the original default until commit, and one undo must restore both sides.
init();
type('mkparn');
const initial = view.state.doc.toString();
const first = view.state.selection.main.from;
view.compositionStarted = true;
for (const word of ['j', 'ji', 'jie', '阶']) {
    view.dispatch({changes: {from: first, to: view.state.selection.main.to, insert: word},
        selection: {anchor: first + word.length},
        userEvent: word === 'j' ? 'input.type.compose.start' : 'input.type.compose'});
    finishMirrors(view);
    assert.deepEqual(fields().filter(p => p[1]), [[word,true,false], ['n',true,true]]);
}
view.compositionStarted = false;
finishMirrors(view);
assert.deepEqual(fields().filter(p => p[1]), [['阶',true,false], ['阶',true,true]]);
const committed = view.state.doc.toString();
assert.ok(undo(view));
assert.equal(view.state.doc.toString(), initial);
assert.ok(redo(view));
assert.equal(view.state.doc.toString(), committed);
for (const [prefix, trigger] of [['', 'mk'], ['中文 ', 'dm'], ['$', 'x/'], ['$', '@a'],
    ['$', 'x1'], ['$', 'xhat'], ['$', 'ff'], ['$', 'parn'], ['\x60typst: ', 'sq']]) {
    init(prefix);
    type(trigger);
    const result = view.state.doc.toString();
    const position = cursor(), markers = fields();
    assert.notEqual(result, prefix + trigger);
    for (let i = 0; i < 3; i++) {
        assert.ok(undo(view));
        assert.equal(cursor(), prefix + trigger + '|');
        assert.ok(redo(view));
        assert.equal(cursor(), position);
        assert.deepEqual(fields(), markers);
    }
}
init();
type('mk@a');
assert.ok(undo(view));
assert.ok(redo(view));
type('x');
assert.equal(cursor(), '$\\alpha x|$');
init();
type('mkparn');
assert.ok(undo(view));
assert.ok(redo(view));
type('3', 'Tab', 'g', 'Tab', 'z', 'Tab', 'Tab');
assert.equal(cursor(), '$\\frac{\\partial^{3} g}{\\partial z^{3}}$|');
init();
type('mkff', 'spar', 'Tab','b','Tab','Tab');
assert.equal(cursor(), '$\\frac{spar}{b}$|');
init('$');
type('x12');
assert.ok(undo(view));
assert.equal(cursor(), '$x_{1}|');
assert.ok(undo(view));
assert.equal(cursor(), '$x1|');
for (const [template, keys, result] of [
    ['$0$1$2', ['AB','Tab','CD','Tab'], 'ABCD|'],
    ['$0$0$0=$1', ['ab','Tab','z'], 'ababab=z|'],
    ['$0+$0=$1', ['ff','x','Tab','y','Tab','Tab','z'], '\\frac{x}{y}+\\frac{x}{y}=z|'],
    ['$0+$0=$1', ['ff','sq','a','Tab','Tab','b','Tab','Tab','c'],
        '\\frac{\\sqrt{a}}{b}+\\frac{\\sqrt{a}}{b}=c|'],
    ['$0+$0=$1', ['zz','f','Tab','g','Tab','A'], 'f+f=g+f+f=g=A|']
]) {
    suite.configure(['zz ' + template, 'ff \\frac{$0}{$1}$2', 'sq \\sqrt{$0}$1'].join('\n'));
    init('$');
    type('zz', ...keys);
    assert.equal(cursor(), '$' + result, template);
}
suite.configure();
console.log('CM6 formula entry, linked placeholders, IME history, derivatives, nested sizing and Tabout passed');

// Neither paste nor an IME update is a shortcut, even for one character.
assert.deepEqual(completion(null), []);
init('m');
for (const event of ['input.paste','input.drop','input.type.compose.start','input.type.compose']) {
    assert.equal(insert('k', event), false);
}
assert.equal(insert('mk'), false);
view.composing = true;
assert.equal(insert('k'), false);
view.composing = false;
assert.equal(cursor(), 'm|');
init();
type('mk@a');
assert.equal(insert('x', 'input.paste'), false);
assert.equal(cursor(), '$\\alpha|$');
view.state = EditorState.create({doc: 'm', selection: {anchor: 1},
    extensions: [EditorState.readOnly.of(true), completion(suite)]});
assert.equal(insert('k'), false);
console.log('Plain, read-only, paste, drop and composition guards passed');

// Count scans instead of imposing a fragile wall-clock threshold in CI.
// Typing on the last line must never rescan the document prefix. An edit
// in an earlier line invalidates only the dependent tail, including fences.
const advance = suite.advance;
let scanned = 0;
suite.advance = (...args) => { scanned++; return advance(...args); };
const notes = '批注 $\\Omega$ and $t$.\n'.repeat(10000);
init(notes + '正文\n$$\n');
type('@a');
assert.equal(scanned, 10002);
assert.ok(cursor().endsWith('$$\n\\alpha |'));
type('+a'.repeat(100));
assert.equal(scanned, 10002);
view.dispatch({changes: {from: notes.length, to: notes.length + 2, insert: '~~~js'}});
type('+@a');
assert.ok(cursor().endsWith('+@a|'));
assert.equal(scanned, 10004);
view.dispatch({changes: {from: notes.length, to: notes.length + 5, insert: '正文'}});
type('+@a');
assert.ok(cursor().endsWith('+\\alpha |'));
assert.equal(scanned, 10006);
suite.advance = advance;
console.log('10,000-line document reuses lexical scope and invalidates only edited suffixes');

// Everyday sequences: what is typed, and the formula that results.
for (const [expected, ...keys] of [
    // Closing delimiters are commands too. A letter must not run into them.
    ['\\lvert 0\\rangle x|', 'ket', '0', 'Tab', 'x'],
    ['\\lvert 0\\rangle \\langle 0\\rvert|', 'ket', '0', 'Tab', 'bra', '0', 'Tab'],
    ['\\langle a\\mid b\\rangle x|', 'brk', 'a', 'Tab', 'b', 'Tab', 'x'],
    ['\\left\\lVert x\\right\\rVert y|', 'norm', 'x', 'Tab', 'y'],
    ['\\left\\lceil x\\right\\rceil \\alpha|', 'ceil', 'x', 'Tab', 'alpha'],
    ['\\lvert 0\\rangle+x|', 'ket', '0', 'Tab', '+x'],
    ['\\left|x\\right|y|', 'abs', 'x', 'Tab', 'y'],
    // A fraction does not take the sum before it.
    ['\\sum_{n}^{N}\\frac{1}{n}|', 'sum', 'n', 'Tab', 'N', 'Tab', '1/', 'n', 'Tab'],
    ['\\sum_{n=1}^{\\infty}\\frac{1|}{}', 'sum', 'n=1', 'Tab', 'oo', 'Tab', '//', '1'],
    ['\\int_{0}^{1}\\frac{f(x)}{x}|', 'int', '0', 'Tab', '1', 'Tab', 'f(x)/', 'x', 'Tab'],
    ['\\sum_{n}^{N}\\frac{a+b}{n|}', 'sum', 'n', 'Tab', 'N', 'Tab', '(a+b)/', 'n'],
    ['\\int_\\alpha^{b^{2}}\\frac{x}{2|}', '\\int_\\alpha^{b^{2}}x/2'],
    ['\\sum\\limits_i\\frac{x_i}{2|}', '\\sum\\limits_i', 'x_i/2'],
    ['\\frac{\\left(\\sum_i x\\right)}{2|}', '\\left(\\sum_i x\\right)/2'],
    ['\\frac{\\sin(x)}{x|}', '\\sin(x)/x'],
    // A second slash starts an empty fraction instead.
    ['a\\frac{b}{c}d|', 'a//', 'b', 'Tab', 'c', 'Tab', 'd'],
    ['(a+b)\\frac{1}{2}|', '(a+b)//', '1', 'Tab', '2', 'Tab'],
    ['\\frac{1}{a\\frac{b}{c}}x|', '1/a//', 'b', 'Tab', 'c', 'Tab', 'Tab', 'x'],
    ['\\frac{a}{b}|', 'a/', 'b', 'Tab'],
    // Names in scripts stay names.
    ['H_{int}|', 'H__', 'int', 'Tab'],
    ['N_{set}|', 'N__', 'set', 'Tab'],
    ['P_{case}|', 'P__', 'case', 'Tab'],
    ['x^{opt}|', 'x', 'rd', 'opt', 'Tab'],
    ['x_{\\max}|', 'x__', 'max', 'Tab'],
    ['e^{\\int_{|}^{}}', 'e', 'rd', 'int'],
    // Physics
    ['i\\hbar \\omega|', 'i', 'hbar', '@w'],
    ['\\hat{a}^\\dagger\\hat{a}|', 'ahat', 'dag', 'ahat'],
    ['\\lvert 0\\rangle\\otimes\\lvert 1\\rangle|', 'ket', '0', 'Tab', ' otimes', 'ket', '1', 'Tab'],
    ['a \\cdot b|', 'a cdot', 'b'],
    ['\\infty|', 'infty']
]) {
    init();
    type('mk', ...keys);
    // Spaces between commands have no meaning, except before a letter.
    const plain = text => text.replace(/ +(?![A-Za-z])/g, '').replace(/([^A-Za-z]) +/g, '$1');
    assert.equal(plain(cursor()), plain('$' + expected + '$'), keys.join(' '));
}
// Undo steps back to the fraction of the first slash, redo returns.
init();
type('mk', '(a+b)//');
assert.equal(cursor(), '$(a+b)\\frac{|}{}$');
undo(view);
assert.equal(cursor(), '$\\frac{a+b}{|}$');
redo(view);
assert.equal(cursor(), '$(a+b)\\frac{|}{}$');
// Only right after the first slash, and only in math.
init();
type('mk', 'a/b');
view.dispatch({changes: {from: view.state.selection.main.head - 1, to: view.state.selection.main.head}});
type('/');
assert.equal(cursor(), '$\\frac{a}{/|}$');
for (const text of ['\\rangle', '`\\rangle']) {
    init(text);
    type('x');
    assert.equal(cursor(), text + 'x|');
}
init('$\\rangle$', 8);
type('x');
assert.equal(cursor(), '$\\rangle x|$');
console.log('Everyday formulas: delimiters, fractions after operators and names in scripts passed');
