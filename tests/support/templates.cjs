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

function samples(type) {
    const source = [LatexSuite.builtins[type], ...examples[type].map(pair => pair[0])].join('\n');
    LatexSuite.configure(type === 'latex' ? source : undefined, type === 'typst' ? source : undefined);
    const start = type === 'latex' ? '$' : '\x60typst: ';
    const items = new Map(LatexSuite.compile(source).rules);
    for (const [trigger, expansion] of examples[type]) {
        if (trigger.startsWith('re:')) items.set(expansion.split(' → ')[0], null);
    }
    for (const trigger of ['3rt', 'par2', 'par\t']) items.set(trigger, null);
    const output = new Map();
    for (const [trigger, template] of items) {
        let text = start, edit;
        for (const char of trigger) {
            edit = LatexSuite.match(text, char === '\t' ? '' : char);
            text = edit ? text.slice(0, text.length - edit.remove) + edit.text : text + char;
        }
        assert.ok(edit, type + ' trigger not reached: ' + trigger);
        if (template) assert.equal(text, start + template.text, type + ' ' + trigger);
        let sample = text.slice(start.length);
        for (const stop of [...edit.stops].sort((a,b) => b.start - a.start)) {
            if (!stop.length && stop.start !== edit.text.length)
                sample = sample.slice(0, stop.start) + 'x' + sample.slice(stop.start);
        }
        if (['sr', 'cb', 'rd', '__'].includes(trigger)) sample = 'x' + sample;
        output.set(trigger, sample);
    }
    return output;
}
module.exports = {read, LatexSuite, examples, samples};

