// Search over the shipped rules, as the lookup panel shows them.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const scope = {};
const root = process.argv[2] || path.join(__dirname, '..');
for (const script of ['latex-suite.js', 'note-window.js'])
    vm.runInNewContext(fs.readFileSync(path.join(root, 'lib', script), 'utf8'), scope);
const {findRules, readableRule, LatexSuite} = scope;
const parse = source => source.split('\n').map(line => {
    const [, trigger, replacement] = /^(\S+)[ \t]+(.+)$/.exec(line);
    return {trigger, replacement};
});
const latex = parse(LatexSuite.builtins.latex), typst = parse(LatexSuite.builtins.typst);
const triggers = (rules, query) => Array.from(findRules(rules, query), rule => rule.trigger);

assert.equal(findRules(latex, ' ').length, latex.length);
assert.equal(triggers(latex, 'hat')[0], 'hat');
assert.equal(triggers(latex, 'in')[0], 'int');
assert.deepEqual(triggers(latex, '\\sqrt'), ['sq', 're:([0-9])rt']);
for (const [name, trigger, other] of [['分式', 'ff', 'ff'], ['fraction', '//', '//'], ['根号', 'sq', 'sq'],
    ['偏导', 'pd', 'pd'], ['partial', 'parn', 'pd'], ['积分', 'int', 'int'], ['箭头', '->', '->']]) {
    assert.ok(triggers(latex, name).includes(trigger), name);
    assert.ok(triggers(typst, name).includes(other), name);
}
for (const rules of [latex, typst]) {
    assert.ok(triggers(rules, '导数').includes('ddt'));
    const greek = triggers(rules, '希腊');
    assert.ok(greek.length > 30 && greek.every(trigger => trigger.startsWith('@')), greek.join());
    assert.deepEqual(triggers(rules, '不存在的'), []);
}
assert.equal(readableRule('\\frac{$0}{$1}$2'), '\\frac{□}{□}');
assert.equal(readableRule('\\frac{\\partial^{${0:n}} ${1:y}}{\\partial ${2:x}^{$0}}$3'), '\\frac{\\partial^{n} y}{\\partial x^{n}}');
assert.equal(readableRule('\\oint_{$0} $1'), '\\oint_{□}');
assert.equal(readableRule('\\check{[[0]]}'), '\\check{[[0]]}');
assert.equal(readableRule('x_{12}'), 'x_{12}');
console.log('Snippet lookup finds rules by trigger, code and everyday name');
