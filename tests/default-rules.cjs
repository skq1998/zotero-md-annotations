// node tests/default-rules.cjs <unpacked XPI>
// Replay the cases that come with the shared rules, as every editor using them must.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const scope = {};
for (const file of ['default-rules.js', 'latex-suite.js'])
    vm.runInNewContext(fs.readFileSync(path.join(root, 'lib', file), 'utf8'), scope);
const {DefaultRules, LatexSuite} = scope;
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'rule-cases.json'), 'utf8'));
const start = {latex: '$', typst: '\x60typst: '};

assert.match(DefaultRules.commit, /^[0-9a-f]{40}$/);
LatexSuite.customize();
for (const type of ['latex', 'typst']) {
    assert.equal(LatexSuite.compile(DefaultRules[type]).skipped.length, 0);
    for (const [typed, expected] of cases[type]) {
        let text = start[type];
        for (const key of typed) {
            const edit = LatexSuite.match(text, key === '\t' ? '' : key, '');
            if (edit) text = text.slice(0, text.length - edit.remove) + edit.text;
            else if (key !== '\t') text += key;
        }
        assert.equal(text.slice(start[type].length), expected, type + ' ' + JSON.stringify(typed));
    }
}

// Every old default still expands to the same formula.
const before = type => LatexSuite.compile(LatexSuite.builtins[type]).rules;
for (const type of ['latex', 'typst']) {
    const now = LatexSuite.compile(DefaultRules[type]).rules;
    for (const [trigger, rule] of before(type)) assert.equal(now.get(trigger)?.text, rule.text, type + ' ' + trigger);
}

// Callers that only need math scopes load the engine alone.
const alone = {};
vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/latex-suite.js'), 'utf8'), alone);
assert.ok(alone.LatexSuite.mathAt);
console.log('Shared rules from skq-snippet ' + DefaultRules.commit.slice(0, 7) + ' match their cases');
