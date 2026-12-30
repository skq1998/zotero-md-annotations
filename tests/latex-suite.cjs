// node tests/latex-suite.cjs <unpacked XPI>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = {};
vm.runInNewContext(fs.readFileSync(path.join(process.argv[2], 'lib/latex-suite.js'), 'utf8'), context);
const { expand, handle } = context.LatexSuite;
assert.equal(expand('$$\nx', 'a'), undefined);
assert.equal(expand('$$\nx@', 'a').text, '\\alpha ');
assert.equal(expand('$xs', 'r').text, '^{2}');
assert.equal(expand('$s', 'q').text, '\\sqrt{}');
assert.equal(expand('$/', '/').back, 3);
assert.equal(expand('$/', '/').text, '\\frac{}{}');
for (const prefix of ['text', '$x$', '\\$5', '$\\text{', '\x60$',
    '\x60\x60\x60typst\n$ ', '$$ a $$', '$x\n']) {
    assert.equal(expand(prefix + '@', 'a'), undefined);
}
assert.equal(expand('$\\su', 'm'), undefined);
for (const guard of ['isComposing', 'ctrlKey', 'metaKey', 'altKey', 'defaultPrevented']) {
    handle({ [guard]: true, key: 'a' }, null);
}
console.log('LaTeX snippets, math boundaries, code, prose and IME guards passed');

for (const script of ['acorn', 'import']) {
    vm.runInNewContext(fs.readFileSync(path.join(process.argv[2], 'lib/snippets', script + '.js'), 'utf8'), context);
}
const { read } = context.SnippetImport;
const { custom, configure } = context.LatexSuite;
const library = read(JSON.stringify({
    snippetVariables: 'export default { LETTER: "[a-z]" }',
    snippets: [
        'globalThis.untrusted = true;',
        'export default [ // comment',
        '{ trigger: "ab", replacement: "first", options: "mA" },',
        '{ trigger: "ab", replacement: "second", options: "nA", priority: 1 },',
        '{ trigger: "(${LETTER})hat", replacement: "\\\\hat{[[0]]}$0", options: "rmA" },',
        '{ trigger: /par(\\d)/, replacement: "[[0]] ${0:y}/${1:x}$2", options: "M" },',
        '{ trigger: "mk", replacement: "$$0$", options: "tAw" },',
        '{ trigger: "go", replacement: () => globalThis.untrusted = 1, options: "mA" },',
        '{ trigger: "x", replacement: "foo", options: "mv" },',
        '{ trigger: /(a+)+/, replacement: "bad", options: "mA" },',
        ']'
    ].join('\n')
}));
assert.equal(context.untrusted, undefined);
assert.equal(library.rules.length, 5);
assert.equal(library.skipped.length, 3);
const mate = read(JSON.stringify({ snippets: [
    { name: 'sq', content: 'sqrt(#CURSOR)#CURSOR', kind: 'inline', script: false },
    { name: 'sq', content: 'block', kind: 'display', script: false },
    { name: 'sq', content: 'code', kind: 'codeblock', script: false },
    { name: 'js', content: 'return "no"', kind: 'inline', script: true }
]}));
assert.equal(mate.type, 'typst');
assert.equal(mate.skipped.length, 1);
configure(library.rules, mate.rules);
assert.equal(custom('$a', 'b').text, 'second');
assert.equal(custom('$$a', 'b').text, 'first');
assert.equal(custom('$xha', 't').text, '\\hat{x}');
assert.equal(custom('$$par', '2'), undefined);
const manual = custom('$$par2', '');
assert.equal(manual.text, '2 y/x');
assert.equal(JSON.stringify(manual.stops.map(x => [x.start, x.length])), '[[2,1],[4,1],[5,0]]');
assert.equal(custom(' m', 'k').text, '$$');
assert.equal(custom('am', 'k'), undefined);
assert.equal(custom(' m', 'k', 'z'), undefined);
assert.equal(custom('\x60typst: sq', '@').text, 'sqrt()');
assert.equal(custom('\x60\x60\x60typst\n$ sq', '@').text, 'block');
assert.equal(custom('\x60\x60\x60typst\nsq', '@').text, 'code');
assert.equal(custom('\x60\x60\x60typst\n$ a', 'b'), undefined);
assert.equal(custom('sq', '@'), undefined);
assert.equal(custom('$sq', '@'), undefined);
assert.equal(custom('\x60\x60\x60js\n$ a', 'b'), undefined);
assert.throws(() => read('not a snippet'));
assert.throws(() => read('[]'));
assert.equal(read("[{trigger:'zz',replacement:'ok',options:'mA'},]").rules.length, 1);
console.log('Static import, variable substitution, priorities, captures, tabstops and Typst isolation passed');
