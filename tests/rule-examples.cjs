// Examples on the settings page must be valid, new, and produce the text shown next to them.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {read, LatexSuite, examples, keys, withExamples, samples} = require('./support/templates.cjs');
const rules = {};
for (const type of ['latex', 'typst']) {
    rules[type] = withExamples(type);
    assert.equal(LatexSuite.compile(rules[type]).skipped.length, 0);
}
LatexSuite.configure(rules.latex, rules.typst);
for (const [type, start] of [['latex', '$'], ['typst', '`typst: ']]) {
    assert.ok(examples[type].length);
    for (const [, result] of examples[type]) {
        const typed = keys(result), expected = result.split(' → ')[1];
        let text = start;
        for (const key of typed) {
            const edit = LatexSuite.match(text, key === '\t' ? '' : key, '');
            text = edit ? text.slice(0, text.length - edit.remove) + edit.text : text + key;
        }
        assert.equal(text.slice(start.length).trim(), expected);
    }
}
console.log('Rule examples match their descriptions');

const context = {};
vm.runInNewContext(read('lib/katex.min.js'), context);
const latex = samples('latex');
for (const [name, source] of latex) {
    assert.doesNotThrow(() => context.katex.renderToString(source, {throwOnError: true, strict: 'error'}),
        name + ' produced ' + source);
}
console.log(latex.size + ' LaTeX shortcuts expanded and rendered with packaged KaTeX');
