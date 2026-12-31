// Examples on the settings page must be valid, new, and produce the text shown next to them.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const scope = {};
vm.runInNewContext(read('lib/latex-suite.js'), scope);
const {LatexSuite} = scope;
const source = /const examples = (\{[\s\S]*?\n    \});/.exec(read('lib/snippets/preferences.js'))[1];
const examples = vm.runInNewContext('(' + source + ')');
const rules = {};
for (const type of ['latex', 'typst']) {
    rules[type] = [LatexSuite.builtins[type], ...examples[type].map(([rule]) => rule)].join('\n');
    LatexSuite.compile(rules[type]);
}
LatexSuite.configure(rules.latex, rules.typst);
for (const [type, start] of [['latex', '$'], ['typst', '`typst: ']]) {
    assert.ok(examples[type].length);
    for (const [, result] of examples[type]) {
        const [typed, expected] = result.split(' → ');
        let text = start;
        for (const key of typed) {
            const edit = LatexSuite.match(text, key, '');
            text = edit ? text.slice(0, text.length - edit.remove) + edit.text : text + key;
        }
        assert.equal(text.slice(start.length).trim(), expected);
    }
}
console.log('Rule examples match their descriptions');
