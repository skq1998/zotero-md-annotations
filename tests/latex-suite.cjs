// node tests/latex-suite.cjs <unpacked XPI>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = {};
for (const file of ['default-rules.js', 'latex-suite.js'])
    vm.runInNewContext(fs.readFileSync(path.join(process.argv[2], 'lib', file), 'utf8'), context);
const { match, configure, compile, builtins } = context.LatexSuite;
assert.equal(match('$$\nx', 'a'), undefined);
assert.equal(match('$$\nx@', 'a').text, '\\alpha ');
assert.equal(match('$xs', 'r').text, '^{2}');
assert.equal(match('$s', 'q').text, '\\sqrt{}');
assert.equal(match('$/', '/').text, '\\frac{}{}');
assert.deepEqual(Array.from(match('$/', '/').stops, p => p.start), [6,8,9]);
for (const prefix of ['text', '$x$', '\\$5', '$\\text{', '\x60$', '$$ a $$', '$x\n', '\x60\x60\x60typst\n']) {
    assert.equal(match(prefix + '@', 'a'), undefined);
}
assert.equal(match('$\\su', 'm'), undefined);
assert.equal(match('$x', '', '}{').jump, 2);
assert.equal(match('$@', 'a', '$').text, '\\alpha');
assert.equal(match('价格 $10，正文 @', 'a'), undefined);
assert.equal(match('价格 $10，公式 $@', 'a', '$').text, '\\alpha');
assert.equal(match('价格 $10，公式 m', 'k').text, '$$');
assert.equal(match('价格 $10，公式 $1', '/', '$').text, '\\frac{1}{}');
assert.equal(match('$1', '/').text, '\\frac{1}{}');
assert.equal(context.LatexSuite.matchYen('价格 $10，公式 ￥￥', '').text, '$$');
assert.equal(match('$\\alpha ', '$').remove, 1);
assert.equal(match('$ke', 't').text, '\\lvert \\rangle');
assert.equal(match('\x60typst: @', 'a').text, 'alpha ');
assert.equal(match('\x60\x60\x60typst\n$ /', '/').text, 'frac(, )');
assert.equal(match('\x60\x60\x60js\n$ /', '/'), undefined);
assert.throws(() => compile('ff bad\nff again'), /第 2 行/);
assert.throws(() => compile('missing'), /第 1 行/);
configure('zz \\beta ', 'ff frac($0, $1)$2');
assert.equal(match('$z','z').text, '\\beta ');
assert.equal(match('$/','/'), undefined);
configure();
assert.equal(match('$f','f').text, '\\frac{}{}');
console.log('Built-in and edited rules passed', compile(builtins.latex).rules.size, compile(builtins.typst).rules.size);

// Simulate the individual key events, including cursor placement in templates.
function type(keys) {
    let before = '$', after = '';
    for (const key of keys) {
        const edit = match(before, key, after);
        if (!edit) { before += key; continue; }
        const caret = edit.stops?.[0]?.start ?? edit.text.length;
        before = before.slice(0, before.length - edit.remove) + edit.text.slice(0, caret);
        after = edit.text.slice(caret) + after;
    }
    return before.slice(1) + '|' + after;
}
for (const [input, expected] of [
    ['x12','x_{12}|'], ['@a23','\\alpha_{23}|'], ['\\Omega12','\\Omega_{12}|'],
    ['\\leq1','\\leq 1|'], ['x^2','x^2|'], ['xhat','\\hat{x}|'],
    ['xddot','\\ddot{x}|'], ['xvecdot3','\\dot{\\vec{x}}_{3}|'],
    ['xbar12','\\bar{x}_{12}|'], ['@ghat2','\\hat{\\gamma}_{2}|'],
    ['xtilde','\\tilde{x}|'], ['3rt','\\sqrt[3]{|}'],
    ['a+b/c','a+\\frac{b}{c|}'], ['(a+b(c+d))/2','\\frac{a+b(c+d)}{2|}'],
    ['x12/y','\\frac{x_{12}}{y|}'], ['@a/','\\frac{\\alpha}{|}'],
    ['//','\\frac{|}{}'], ['x_i/','\\frac{x_i}{|}'],
    ['(a)(b)/','\\frac{(a)(b)}{|}'], ['x^{1/2}','x^{1/2}|'],
    ['\\text{a1/}','\\text{a1/}|'], ['\\ce{H2O}','\\ce{H2O}|'],
    ['x)/','x)/|'], ['a=b/','a=\\frac{b}{|}']
]) assert.equal(type(input), expected, input);
assert.equal(match('$x+', '/', '$', 'a+b').text, '\\frac{a+b}{}');
assert.equal(match('prose', '/', '', 'a+b'), undefined);
for (const before of ['text x','`typst: x','```js\n$x','$$\\text{a {x} b']) {
    assert.equal(match(before, '2'), undefined);
    assert.equal(match(before, '/'), undefined);
}
configure('re:([a-z])zz \\check{[[0]]}{$0}$1\nre:([a-z])([0-9]+) [[1]][[0]]');
assert.equal(type('xzz'), '\\check{x}{|}');
assert.equal(type('x1'), '1x|');
for (const invalid of ['re:(a+)+ x','re:[ x','re:(a) [[1]]','re:(.*) x','re:(a|b) x',
    're:\\b x','re:\\B x','xx [[0]]','zz ${0:missing','zz ${x:y}',
    'zz ${1:n}${1:m}', 'zz $12345678901234567890123']) {
    assert.throws(() => compile(invalid), /第 1 行/);
}
assert.equal(compile('zz ${0:n}${0:n}$0').rules.get('zz').text, 'nnn');
assert.throws(() => compile('zz good\n\nxy [[0]]'), err => err.line === 3 && err.reason === '捕获组不存在');
configure();
console.log('Subscripts, fraction boundaries, selection, accents and regex captures passed');

// Protect prose and comments, including scopes that continue across lines.
for (const prefix of [
    '$$ \n\\text{first\n @', '$$ x % @', '$\\text {nested {a} @',
    '$\\text{a \\} @', '$\\operatorname*{f@', '$\\url{https://e.test/@',
    '\x60typst: "fixed @', '~~~typst\n$ /* @', '~~~typst\n$ /*\nx @',
    '~~~typst\n$ /* /* a */ @', '~~~typst\n$ "x\n @', '~~~typst\n$ // @',
    '~~~typst\n$ \x60alpha @', '~~~typst\n#import "@preview/foo:0.1.0": @',
    '~~~typst\n#let foo = "$" \n@', '~~~js\n$ @', '    $ @',
    '~~~typst\n$ \\$ "a \\"b @'
]) assert.equal(match(prefix, 'a'), undefined, prefix);
for (const prefix of ['$$\nx^{1 + \ny', '$$ x ^ {1 + y', '$\\mbox{a y']) {
    assert.equal(match(prefix, '/'), undefined, prefix);
}
for (const prefix of [
    '$$\\text{first\n{a} done} @', '$$a % comment @\n@', '$x\\% @', '$x$ $y@'
]) assert.equal(match(prefix, 'a').text, '\\alpha ', prefix);
for (const prefix of [
    '~~~typst\n$ /* $ */ @', '~~~typst\n$ /* $ /* $ */\n */ @',
    '~~~typst\n$ // $\n @', '~~~typst\n$ "x\n$" @', '\x60typst: "x" @',
    '~~~typst\n$ \x60$x\x60 @'
]) assert.equal(match(prefix, 'a').text, 'alpha ', prefix);
for (const prefix of ['~~~~js\n~~~\nfoo m', '    m', '> ~~~md\n$ x $\nm', '\x60\x60x \x60 m'])
    assert.equal(match(prefix, 'k'), undefined, prefix);
assert.equal(match('~~~~js\n~~~~\nfoo m', 'k').text, '$$');
console.log('Multiline TeX groups, escaped braces, Markdown fences, Typst comments, strings and raw text passed');

const {reference} = context.LatexSuite;
const saved = reference();
assert.equal(saved.typst.find(r => r.trigger === 'pd').replacement, 'partial ');
assert.ok(saved.latex.some(r => r.trigger === 'mk'));
saved.latex.pop();
assert.equal(reference().latex.length, saved.latex.length + 1);
configure('zz z\nre:([a-z])check \\check{[[0]]}', 'zz #test ', {entry: false, subscript: false, accents: false});
const list = reference();
assert.ok(!list.latex.some(r => ['mk','x12','xhat','ff'].includes(r.trigger)));
assert.equal(list.latex.at(-1).replacement, '\\check{[[0]]}');
assert.equal(list.typst.at(-1).replacement, '#test ');
assert.throws(() => configure('invalid'));
assert.equal(match('$z','z').text, 'z');
configure();
console.log('On-demand reference reflects active options and custom rules without changing them');

const {readSettings, matchYen} = context.LatexSuite;
for (const raw of ['null', '[]', 'broken', '{"latex":3}', '{"typst":false}', '{"options":null}',
    '{"options":{"subscript":"false"}}']) assert.throws(() => readSettings(raw));
assert.equal(readSettings('{"version":2,"latex":"","options":{"entry":false}}').latex, '');
const disabled = {entry:false, subscript:false, accents:false, sizing:false, fraction:false, tabout:false};
configure(undefined, undefined, disabled);
for (const [prefix, key, after] of [['m','k'], ['d','m'], ['$x','1'], ['$xha','t'], ['$a','/'],
    ['$x','','$'], ['$(\\frac{x}{y}',')']]) assert.equal(match(prefix,key,after), undefined, prefix+key);
assert.equal(matchYen('￥￥',''), undefined);
assert.equal(match('$f','f').text, '\\frac{}{}');
assert.equal(match('$(s','q',')').extra, undefined);
assert.equal(match('$par','').text, '\\frac{\\partial y}{\\partial x}');
configure();
console.log('Malformed settings rejected and optional input features independently gated');
