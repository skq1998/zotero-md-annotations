// Check individual keystrokes as well as the final source. A valid template
// isn't useful if an earlier trigger fires halfway through the shortcut.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(process.argv[2] || path.join(__dirname, '../..'), file), 'utf8');
const scope = {};
vm.runInNewContext(read('lib/latex-suite.js'), scope);
const {LatexSuite} = scope;
const prefSource = read('lib/snippets/preferences.js');
const examples = vm.runInNewContext('(' + /const examples = (\{[\s\S]*?\n    \});/.exec(prefSource)[1] + ')');

// Examples end in " + Tab" when Tab expands them.
const keys = expansion => expansion.split(' → ')[0].replace(/ \+ Tab$/, '\t');
const withExamples = type => [LatexSuite.defaultRules[type], ...examples[type].map(pair => pair[0])].join('\n');

function samples(type) {
    const source = withExamples(type);
    LatexSuite.configure(type === 'latex' ? source : undefined, type === 'typst' ? source : undefined);
    const start = type === 'latex' ? '$' : '\x60typst: ';
    const items = new Map(LatexSuite.compile(source).rules);
    for (const {trigger, regex, block, auto} of LatexSuite.compile(source).items)
        if (block && !regex) items.set(trigger + (auto ? '' : '\t'), null);
    for (const [, expansion] of examples[type]) items.set(keys(expansion), items.get(keys(expansion)) || null);
    for (const trigger of ['3rt', 'par2', 'par\t', 'asts']) items.set(trigger, null);
    const output = new Map();
    for (const [trigger, template] of items) {
        if (trigger === 'asts' && type === 'typst') continue;
        let text = start, edit;
        for (const char of trigger) {
            edit = LatexSuite.match(text, char === '\t' ? '' : char);
            text = edit ? text.slice(0, text.length - edit.remove) + edit.text : text + char;
        }
        assert.ok(edit, type + ' trigger not reached: ' + trigger);
        if (template) assert.equal(text, start + template.text, type + ' ' + trigger);
        let sample = text.slice(start.length);
        const offset = sample.length - edit.text.length;
        for (const stop of [...edit.stops || []].sort((a,b) => b.start - a.start)) {
            if (!stop.length && stop.start !== edit.text.length)
                sample = sample.slice(0, offset + stop.start) + 'x' + sample.slice(offset + stop.start);
        }
        if (/^[_^]/.test(sample)) sample = 'x' + sample;
        output.set(trigger, sample);
    }
    return output;
}
module.exports = {read, LatexSuite, examples, keys, withExamples, samples};
