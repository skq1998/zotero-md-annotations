const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');
const run = (file, scope) => vm.runInContext(fs.readFileSync(path.join(root, 'lib', file), 'utf8'), scope, {filename: file});

const scope = vm.createContext({importScripts: (...files) => files.forEach(file => run(file, scope))});
scope.self = scope.window = scope;
['markdown-worker.js', 'tex2typst.min.js', 'note-html.js'].forEach(file => run(file, scope));
const convert = text => scope.noteHTML(text).trim();
for (const [source, expected] of [
    ['**a** $x<y$', '<p><strong>a</strong> <span class="math">$x&lt;y$</span></p>'],
    ['$$\na\\\\\nb\n$$', '<pre class="math">$$a\\\\\nb$$</pre>'],
    ['$5 and $10', '<p>$5 and $10</p>'],
    ['`$x$`', '<p><code>$x$</code></p>'],
    ['`typst: frac(a, b)`', '<p><span class="math">$\\frac{a}{b}$</span></p>'],
    ['```typst\n$ sum_(i=1)^n i $\n```', '<pre class="math">$$\\sum_{i = 1}^n i$$</pre>'],
    // Formulas without an equivalent and whole documents stay as they are.
    ['`typst: dv(f, x)`', '<p><code>typst: dv(f, x)</code></p>'],
    ['`typst: #sym.alpha`', '<p><code>typst: #sym.alpha</code></p>'],
    ['```typst\n#import "@preview/physica:0.9.5": *\n$ dv(f, x) $\n```', '<pre>#import &quot;@preview/physica:0.9.5&quot;: *\n$ dv(f, x) $</pre>'],
    ['```typst\n#set text(red)\n$ x $\n```', '<pre>#set text(red)\n$ x $</pre>'],
    ['```\n<a>\n```', '<pre>&lt;a&gt;</pre>'],
    ['![a](https://example.org/a.png)', '<p>![a](https://example.org/a.png)</p>'],
    ['<img src=x>', '<p>&lt;img src=x&gt;</p>']
]) assert.equal(convert(source), expected);

// Typst that LaTeX cannot express is drawn, and only that.
const wick = '#import "@preview/wicked:0.2.0": wick\n$ wick(A) wick(B) $\n';
const mixed = '`typst: x^2` `typst: dv(f, x)`\n\n```typst\n' + wick + '```';
assert.deepEqual(JSON.parse(scope.noteTypst(mixed)), ['$dv(f, x)$', wick]);
const drawn = scope.noteHTML(mixed, JSON.stringify({[wick]: {key: 'KEY', width: 30, height: 20}}));
assert.match(drawn, /<code>typst: dv\(f, x\)<\/code>/);
assert.match(drawn, /<p><img data-attachment-key="KEY" width="30" height="20" alt="typst:\n#import &quot;@preview/);
assert.doesNotMatch(convert(mixed), /<img/);

// Annotations without the tag, failures and a stopped plugin leave Zotero's own result.
const plugin = vm.createContext({});
run('note-math.js', plugin);
class Utilities { serializeAnnotations(list) { return {html: list.map(a => a.comment).join(), list}; } }
const utilities = new Utilities();
const errors = [];
class Editor { async importImages() {} async _importImage(url) { stored.push(url); return 'KEY'; } }
const stored = [], editor = new Editor();
const {importImages} = Editor.prototype;
const restore = plugin.installNoteMath(utilities, Editor.prototype, {
    markdownOn: tags => tags.some(tag => tag.name === '#md'),
    typstIn: text => [text, 'bad'],
    async draw(code) { if (code === 'bad') throw new Error('cannot draw'); return {url: 'data:' + code, width: 1, height: 1}; },
    convert() { throw new Error('broken'); }, quoteMarkdown: () => '', parseHTML: assert.fail, onError: e => errors.push(e.message)
});
const plain = [{comment: '$x$', tags: []}], tagged = [{comment: '$x$', tags: [{name: '#md'}]}];
assert.equal(utilities.serializeAnnotations(plain).list, plain);
assert.equal(errors.length, 0);
assert.equal(utilities.serializeAnnotations(tagged).list, tagged);
assert.deepEqual(errors, ['broken']);
const kept = utilities.serializeAnnotations;
restore();
assert.equal(utilities.serializeAnnotations, Utilities.prototype.serializeAnnotations);
assert.equal(kept(tagged).list, tagged);
assert.equal(errors.length, 1);

async function pictures() {
    const again = plugin.installNoteMath(utilities, Editor.prototype, {
        markdownOn: tags => tags.some(tag => tag.name === '#md'),
        typstIn: text => [text, 'bad'],
        async draw(code) { if (code === 'bad') throw new Error('cannot draw'); return {url: 'data:' + code, width: 1, height: 1}; },
        quoteMarkdown: () => '', onError: e => errors.push(e.message), convert(text, images) { throw new Error(JSON.stringify(images)); }
    });
    errors.length = 0;
    // One picture per formula, none without the tag or where files are read-only.
    await editor.importImages([...tagged, {...tagged[0]}, ...plain]);
    assert.deepEqual(stored, ['data:$x$']);
    assert.deepEqual(errors, ['cannot draw']);
    utilities.serializeAnnotations(tagged);
    assert.equal(errors.at(-1), '{"$x$":{"key":"KEY","width":1,"height":1}}');
    await Object.assign(new Editor(), {_filesReadOnly: true}).importImages(tagged);
    assert.equal(stored.length, 1);
    again();

    // A formula in the quoted text converts without the tag, the comment does not.
    const seen = [], drawn = [];
    const quotesOnly = plugin.installNoteMath(utilities, Editor.prototype, {
        markdownOn: tags => tags.some(tag => tag.name === '#md'), typstIn: text => [text],
        async draw(code) { drawn.push(code); return {url: 'data:', width: 1, height: 1}; },
        quoteMarkdown: text => text.includes('$') ? text : '', onError() {},
        convert(text) { seen.push(text); throw new Error('stop'); }
    });
    const typed = [{comment: '$c$', text: 'so $q$', tags: []}, {comment: '$c$', text: 'plain', tags: []}];
    await editor.importImages(typed);
    utilities.serializeAnnotations(typed);
    assert.deepEqual(drawn, ['so $q$']);
    assert.deepEqual(seen, ['so $q$']);
    quotesOnly();
    assert.equal(Editor.prototype.importImages, importImages);
}
pictures().then(() => console.log('Notes receive native formulas'));
