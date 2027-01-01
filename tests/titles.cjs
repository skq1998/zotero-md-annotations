const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');
const ui = {logToFile: assert.fail};
vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/annotation-ui.js'), 'utf8'), ui);
const {noteTitle, installNoteTitles} = ui;
assert.equal(noteTitle('## **量子光学** 与光场\n正文'), '量子光学 与光场');
const {quoteMarkdown} = ui;
for (const raw of ['\\$x\\$', '`$x$`', '``$x$``', '~~~js\n$x$\n~~~',
    '$$x$', '$$  $$', '$x\\$', '$5 – $10', '`typst:   `']) assert.equal(quoteMarkdown(raw), '', raw);
for (const raw of ['$x$', '$$a\n+b$$', '$x+\\$5$', '`$x$` and $y$', '价格 $5 and $10，公式 $x$'])
    assert.equal(quoteMarkdown(raw), raw);
for (const raw of ['', undefined, 'a*b*c # x_1 cost $5', 'costs $5 and $10, a*b*c', '$5/$10', '<i>e</i> = mc<sup>2</sup>']) assert.equal(quoteMarkdown(raw), '');
assert.equal(quoteMarkdown('<i>Let </i>$a<b$ and x<sub>2</sub> <b>so</b>'), '*Let* $a<b$ and x$_{2}$ **so**');
assert.equal(quoteMarkdown('`typst: a<sub>1</sub>`'), '`typst: a<sub>1</sub>`');
assert.equal(noteTitle('intro\n~~~typst\n# ignore\n~~~\n### [Title](url) ###'), 'Title');
assert.equal(noteTitle('$$\n# ignored\n$$\n\nText\nMore'), 'Text');
assert.equal(noteTitle('  \nC# and #tags\nBody'), 'C# and #tags');
assert.equal(noteTitle('$$ x $$'), '');
const source = '## One\nTwo';
const item = {annotationType: 'note', annotationPageLabel: 'iv', annotationComment: source,
    isAnnotation: () => true, getTags: () => [{tag: '#md-off'}], hasTag: name => name === '#md-note'};
const tree = {
    getRow: () => ({ref: item}),
    _renderCell() {
        const label = {textContent: source, appendChild(el) { this.textContent += el.textContent; }};
        return {querySelector: () => label, ownerDocument: {createElementNS: () => ({style: {}})}};
    }
};
const title = () => tree._renderCell(0, source, {dataKey: 'title'}, true).querySelector().textContent;
const restore = installNoteTitles(tree, s => s);
assert.equal(title().replace(/ +/g, ' '), 'One · p. iv');
assert.equal(item.annotationComment, source);
item.annotationType = 'highlight';
assert.equal(title(), source);
item.annotationType = 'note';
item.hasTag = () => false;
assert.equal(title(), source);
item.getTags = () => [];
assert.equal(title(), source);
item.getTags = () => [{tag: '#md'}];
assert.equal(title().replace(/ +/g, ' '), 'One · p. iv');
restore();
item.hasTag = () => true;
assert.equal(title(), source);
console.log('Library titles, tags, native rows and cleanup passed');
