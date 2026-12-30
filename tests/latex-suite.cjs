// node tests/latex-suite.cjs <unpacked XPI>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = {};
vm.runInNewContext(fs.readFileSync(path.join(process.argv[2], 'lib/latex-suite.js'), 'utf8'), context);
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
