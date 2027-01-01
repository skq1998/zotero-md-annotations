// Run after npm ci. Snippet blocks in the format of Castel's lecture notes:
// parsing, flags, priorities, layering over the defaults, and editing in CodeMirror.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {EditorState, Transaction} from '@codemirror/state';
import {history, undo} from '@codemirror/commands';
import {EditorView, keymap} from '@codemirror/view';
import {completion, ContextIndex, snippetFields, withCompletionHistory} from '../editor/snippets.js';

const scope = {};
for (const file of ['default-rules.js', 'latex-suite.js']) runInNewContext(readFileSync('lib/' + file, 'utf8'), scope);
const suite = scope.LatexSuite;
const {compile, customize, match, readSettings, reference, defaultRules, builtins} = suite;
const plain = value => JSON.parse(JSON.stringify(value));
const use = (latex, typst) => customize({latex, typst});
const expand = (before, key, after) => match(before, key, after)?.text;

const view = {
    plugin: () => view.index,
    dispatch(spec) {
        const list = Array.isArray(spec) ? spec : [spec instanceof Transaction ? spec : view.state.update(spec)];
        for (const tr of withCompletionHistory(list)) { view.index.update(tr); view.state = tr.state; }
    }
};
function init(doc = '', anchor = doc.length, head = anchor) {
    view.index = new ContextIndex();
    view.state = EditorState.create({doc, selection: {anchor, head}, extensions: [history(), completion(suite)]});
}
function type(...parts) {
    for (const part of parts) for (const key of part === 'Tab' ? [part] : part) {
        const {state} = view, {from, to} = state.selection.main;
        if (key === 'Tab') { assert.ok(state.facet(keymap).flat().some(b => b.key === 'Tab' && b.run(view)), 'Tab ignored at ' + cursor()); continue; }
        const insert = () => state.update(state.replaceSelection(key), {userEvent: 'input.type'});
        if (!state.facet(EditorView.inputHandler).some(f => f(view, from, to, key, insert))) view.dispatch(insert());
    }
}
function cursor() {
    const {from, to} = view.state.selection.main, text = view.state.doc.toString();
    return text.slice(0, from) + (from === to ? '|' : '[' + text.slice(from, to) + ']') + text.slice(to);
}

// Comments, directives, line numbers and defaults.
use('# mine\nRR \\Reals\n\nclearsnippets sum\npriority 5\ncontext "math()"\nsnippet qq "two q" iA\n\\quad\nendsnippet');
assert.equal(expand('$R', 'R'), '\\Reals');
assert.equal(expand('$su', 'm'), undefined);
assert.equal(expand('$aq', 'q'), '\\quad');
assert.equal(expand('q', 'q'), undefined);
assert.equal(expand('$f', 'f'), '\\frac{}{}');
assert.equal(expand('$E', 'E'), '\\exists ');
use('clearsnippets\nzz z');
assert.equal(expand('$f', 'f'), undefined);
assert.equal(expand('$z', 'z'), 'z');
for (const [source, line] of [['a b\nsnippet x "" A\nbody', 2], ['snippet x ""\n${1:a\nendsnippet', 1], ['\nglobal !p\nx', 2],
    ['snippet x "" A\n1\nendsnippet\nsnippet x "" A\n2\nendsnippet', 4], ['snippet a b c\nx\nendsnippet', 1]]) {
    assert.throws(() => compile(source), error => error.line === line, source);
}

// Code is never run. Only the form that copies a capture is understood.
const code = compile('global !p\nimport os\nendglobal\nsnippet a "" A\n`!p snip.rv = 1`\nendsnippet\nsnippet b "" A\n`date`\nendsnippet\n' +
    'context "env(\'x\')"\nsnippet c "" A\nx\nendsnippet\nsnippet d "" A\n${1/a/b/}\nendsnippet\nsnippet "(a+)+" "" rA\nx\nendsnippet\nsnippet ok "" A\ny\nendsnippet');
assert.deepEqual(plain(code.skipped), [4, 7, 11, 14, 17]);
assert.deepEqual(plain(code.items.map(item => item.trigger)), ['ok']);
use("context \"math()\"\nsnippet '([A-Za-z])(\\d)' \"sub\" wrA\n`!p snip.rv = match.group(1)`_`!p snip.rv = match.group(2)`\nendsnippet\n" +
    "priority 100\ncontext \"math()\"\nsnippet '(?<!\\\\)(sec|sech)' \"\" rwA\n\\\\`!p snip.rv = match.group(1)`\nendsnippet");
assert.equal(expand('$x', '1'), 'x_1');
assert.equal(expand('$se', 'c'), '\\sec');
assert.equal(expand('$\\se', 'c'), undefined);

// Where a trigger may start, and what typing or Tab does.
use('snippet aa "" A\n1\nendsnippet\nsnippet bb "" wA\n2\nendsnippet\nsnippet dd "" iA\n3\nendsnippet\nsnippet ee "" bA\n4\nendsnippet\nsnippet gg ""\n5\nendsnippet\nsnippet hh w\n6\nendsnippet');
for (const [before, key, text] of [['a', 'a', '1'], ['x a', 'a', '1'], ['(a', 'a'], ['$a', 'a', '1'], ['(b', 'b', '2'], ['xb', 'b'], ['xd', 'd', '3'],
    ['\\d', 'd'], ['  e', 'e', '4'], ['> e', 'e', '4'], ['x e', 'e'], ['g', 'g'], ['gg', '', '5'], ['(gg', ''], ['(hh', '', '6'], ['`d', 'd'], ['```js\nd', 'd']])
    assert.equal(expand(before, key), text, before + key);
// Priority first, then the longer trigger.
use('snippet xy "" iA\nshort\nendsnippet\nsnippet axy "" iA\nlong\nendsnippet');
assert.equal(expand('$ax', 'y'), 'long');
use('priority 1\nsnippet xy "" iA\nshort\nendsnippet\npriority 0\nsnippet axy "" iA\nlong\nendsnippet');
assert.equal(expand('$ax', 'y'), 'short');
use();
for (const [keys, text] of [['<-|>', '\\leftrightarrow '], ['x-|>', '\\to '], ['p|i', '\\pi '], ['\\p|i'], ['xp|1', 'x_{n+1}'], ['arcsi|n', '\\arcsin '], ['xve|c', '\\vec{x}'], ['no|tin']]) {
    const [before, key] = keys.split('|');
    assert.equal(expand('$' + before, key[0]), text, keys);
}
assert.equal(match('$\\alpha inv', 's').remove, 4);
assert.equal(expand('$p', 'i', '$'), '\\pi');
assert.equal(expand('`typst: in', 'n'), 'in ');

// The published collection loads, apart from snippets that need code.
const sample = 'snippet beg "begin{} / end{}" bA\n\\\\begin{$1}\n\t$0\n\\\\end{$1}\nendsnippet\n' +
    'snippet uu "" iA\n\\bigcup_{${1:i \\in ${2: I}}} $0\nendsnippet\ncontext "math()"\nsnippet lr( "" i\n\\left( ${1:${VISUAL}} \\right) $0\nendsnippet\n' +
    'snippet set "set" wA\n\\\\{$1\\\\} $0\nendsnippet';
use(sample);
init(); type('beg');
assert.equal(cursor(), '\\begin{|}\n  \n\\end{}');
type('abc', 'Tab', 'x');
assert.equal(cursor(), '\\begin{abc}\n  x|\n\\end{abc}');
init('> '); type('beg');
assert.equal(cursor(), '> \\begin{|}\n>   \n> \\end{}');
// Nested fields: fill the inner one, or replace the outer text as a whole.
init(); type('mkuu');
assert.equal(cursor(), '$\\bigcup_{[i \\in  I]} $');
type('Tab', 'J', 'Tab');
assert.equal(cursor(), '$\\bigcup_{i \\in J} |$');
init(); type('mkuu', 'n', 'Tab');
assert.equal(cursor(), '$\\bigcup_{n} |$');
assert.deepEqual(snippetFields(view.state), []);
init(); type('mkset');
assert.equal(cursor(), '$\\{|\\} $');
// Typing a trigger over a selection wraps it. Undo brings everything back.
init('$a+b$', 1, 4); type('lr(', 'Tab');
assert.equal(cursor(), '$\\left( [a+b] \\right) $');
type('Tab', 'c');
assert.equal(cursor(), '$\\left( a+b \\right) c|$');
init('$a+b$', 1, 4); type('lr(', 'Tab');
while (undo(view));
assert.equal(view.state.doc.toString(), '$a+b$');
// Tab expands inside a field before it visits the next one.
init(); type('mkff', 'lr(', 'Tab', 'x', 'Tab', 'Tab', 'y');
assert.equal(cursor(), '$\\frac{\\left( x \\right) }{y|}$');
init(); type('mkparn', 'lr(', 'Tab');
assert.ok(cursor().includes('\\left( | \\right)'), cursor());
// A formula in single dollars stays on one line.
use();
init(); type('mkcase');
assert.equal(cursor(), '$\\begin{cases} | \\end{cases}$');
init('$$\n\n$$', 3); type('case');
assert.equal(cursor(), '$$\n\\begin{cases}\n|\n\\end{cases}\n$$');
init(); type('mktaylor', 'Tab', 'n');
assert.ok(view.state.doc.toString().includes('\\sum_{n=0}^{\\infty} c_n (x-a)^n'), cursor());

// Saved copies of the old defaults turn into the user's own changes.
const old = builtins.latex.split('\n');
const migrate = latex => readSettings(JSON.stringify({latex, options: {entry: false}}));
assert.deepEqual(plain(migrate(old.join('\n'))), {latex: '', options: {entry: false}, version: 2});
const changed = migrate(['qz \\zeta ', ...old.filter(line => !line.startsWith('sum ')).map(line => line.startsWith('ff ') ? 'ff \\dfrac{$0}{$1}$2' : line), '# \\{${0:n}'].join('\n'));
assert.equal(changed.latex.split('\n')[0], 'clearsnippets sum');
assert.equal(changed.latex.split('\n').length, 7);
customize(changed);
assert.equal(expand('$q', 'z'), '\\zeta ');
assert.equal(expand('$f', 'f'), '\\dfrac{}{}');
assert.equal(expand('$su', 'm'), undefined);
assert.equal(expand('$s', 'q'), '\\sqrt{}');
assert.equal(expand('$', '#'), '\\{n');
assert.equal(migrate('').latex, 'clearsnippets');
assert.equal(readSettings(JSON.stringify({...changed})).latex, changed.latex);

customize();
const rows = reference().latex;
assert.equal(rows.find(row => row.trigger === 'pmat').replacement, '\\begin{pmatrix} □ \\end{pmatrix}');
assert.ok(rows.some(row => row.trigger === 'taylor + Tab'));
compile(defaultRules.typst);
console.log('UltiSnips blocks: flags, priorities, captures, nested fields, wrapping and migration passed');

// A global Tab override must disarm the automatic default inside math.
use('snippet ff "" i\nfoo\nendsnippet');
init(); type('mkff');
assert.equal(cursor(), '$ff|$');
type('Tab');
assert.equal(cursor(), '$foo|$');
use('context "math()"\nsnippet qz "" i\n\\zeta \nendsnippet');
init(); type('mkqz', 'Tab');
assert.equal(cursor(), '$\\zeta|$');
// Regex rules with no fixed ending and literals still tie in source order.
const any = 'snippet "(qz|zz)" "" irA\nregex\nendsnippet';
const fixed = 'snippet qz "" iA\nliteral\nendsnippet';
for (const [source, expected] of [[any+'\n'+fixed,'literal'],[fixed+'\n'+any,'regex']]) {
    use(source);
    assert.equal(expand('$q', 'z'), expected);
    assert.equal(expand('$z', 'z'), 'regex');
}
use();
for (const prefix of ['正文 ', '价格 $10，正文 ', '\x60code ', '~~~js\n', '$\\text{', '~~~typst\n$ "', '$\\']) {
    assert.equal(expand(prefix+'alph', 'a'), undefined, prefix);
}
for (const lang of ['latex','typst']) {
    const saved = readSettings(JSON.stringify({[lang]:builtins[lang],options:{tabout:false}}));
    assert.equal(saved[lang], '');
    assert.equal(saved.options.tabout, false);
    assert.deepEqual(plain(readSettings(JSON.stringify(saved))), plain(saved));
}
console.log('Tab overrides, wildcard precedence, mixed text and both legacy languages passed');
