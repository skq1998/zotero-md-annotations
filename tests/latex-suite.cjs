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
