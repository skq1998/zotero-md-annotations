const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const library = {};
const root = process.argv[2] || path.join(__dirname, '..');
vm.runInNewContext(fs.readFileSync(path.resolve(root, 'lib/katex.min.js'), 'utf8'), {self: library});
const {katex} = library;
const source = fs.readFileSync(path.resolve(root, 'lib/title-math.js'), 'utf8');
const context = vm.createContext({Map, Boolean});
vm.runInContext(source + '\nthis.titleFormula = titleFormula;', context);

const formulas = title => [...title.split(context.titleFormula)].filter((_, i) => i % 2);
assert.deepEqual(formulas('MgB$_2$ and $^{3}$He'), ['$_2$', '$^{3}$']);
assert.deepEqual(formulas('A \\(x+y\\) and $$z$$'), ['\\(x+y\\)', '$$z$$']);
assert.deepEqual(formulas('熵 $S_A$ 的面积律'), ['$S_A$']);
for (const plain of ['From $5 to $10', 'Costs of $5-$10 and US$3', 'Only $5', 'Escaped \\$x\\$ here', 'f(x) (y)']) {
    assert.deepEqual(formulas(plain), [], plain);
}

// Just enough of a document for text nodes and formulas.
class Text { constructor(data, doc) { this.nodeType = 3; this.data = data; this.ownerDocument = doc; }
    get textContent() { return this.data; }
    replaceWith(...nodes) { const p = this.parent; p.childNodes.splice(p.childNodes.indexOf(this), 1, ...nodes.map(n => p.adopt(n))); } }
class Element { constructor(doc, html) { this.nodeType = 1; this.ownerDocument = doc; this.childNodes = []; this.html = html; this.classList = {contains: () => Boolean(html)}; }
    adopt(node) { if (typeof node === 'string') node = new Text(node, this.ownerDocument); node.parent = this; return node; }
    append(...nodes) { this.childNodes.push(...nodes.map(n => this.adopt(n))); }
    get textContent() { return this.html ? '' : this.childNodes.map(n => n.textContent).join(''); } }
const doc = {importNode: node => new Element(doc, node.html)};
let calls = 0, ready = true;
const errors = [];
const internal = {renderItemTitle(title, target) { assert.equal(this, internal); target?.append(title); return title; }};
const original = internal.renderItemTitle;
const {release} = context.installTitleMath(internal, {
    toHTML(tex) { calls++; try { return katex.renderToString(tex, {throwOnError: true, output: 'html'}); } catch (e) { return ''; } },
    parseHTML: html => ({body: {firstElementChild: {html}}}),
    ready: () => ready,
    onError: e => errors.push(e)
});
const draw = title => { const target = new Element(doc); assert.equal(internal.renderItemTitle(title, target), title); return target.childNodes.map(n => n.html ? '[formula]' : n.data); };
assert.deepEqual(draw('On $x^2$ and $y$.'), ['On ', '[formula]', ' and ', '[formula]', '.']);
assert.equal(calls, 2);
draw('On $x^2$ again');
assert.equal(calls, 2); // Rows are drawn again whenever they scroll into view.
assert.deepEqual(draw('Broken $\\frac{a$ stays'), ['Broken $\\frac{a$ stays']);
assert.deepEqual(draw('Broken $\\frac{a$ but $x$'), ['Broken ', '$\\frac{a$', ' but ', '[formula]']);
assert.equal(internal.renderItemTitle('Only text $x$'), 'Only text $x$');
ready = false;
assert.deepEqual(draw('Unstyled $x$'), ['Unstyled $x$']);
assert.deepEqual(errors, []);
release();
assert.equal(internal.renderItemTitle, original);
console.log('Formulas in titles, prices, broken code, cache and cleanup passed');
