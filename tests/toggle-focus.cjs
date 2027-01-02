const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(process.argv[2] || path.join(__dirname, '..'), 'bootstrap.js'), 'utf8');
const doc = {};
const popup = {id: 'A', ownerDocument: doc, isConnected: true};
const sidebar = {...popup};
const annotation = {id: 'A', tags: [{name: 'other'}]};
const manager = {
    _getAnnotationByID: id => id === annotation.id && annotation,
    updateAnnotations: ([change]) => Object.assign(annotation, change)
};
const internal = {_annotationManager: manager, _state: {selectedAnnotationIDs: ['A']}};
const reader = {_iframe: {contentDocument: doc}, _internalReader: internal};
const ui = {};
vm.runInNewContext(fs.readFileSync(path.join(process.argv[2] || path.join(__dirname, '..'), 'lib/annotation-ui.js'), 'utf8'), ui);
const live = new Map(), calls = [];
const context = {
    live, ui, popups: new Set([popup]),
    Zotero: {Reader: {_readers: [reader]}}, Components: {utils: {cloneInto: structuredClone}},
    processEditor: (...args) => calls.push(args)
};
vm.runInNewContext(source.slice(source.indexOf('function toggleMarkdown('),
    source.indexOf('function toolbarFor(')), context);
for (const node of [popup, sidebar]) {
    for (const enabled of [true, false]) {
        internal._enableAnnotationDeletionFromComment = true;
        context.toggleMarkdown(node);
        assert.deepEqual(calls.shift(), [node, node === popup, enabled]);
        assert.equal(internal._enableAnnotationDeletionFromComment, false);
        assert.equal(annotation.tags.map(tag => tag.name).join(), enabled ? 'other,#md' : 'other,#md-off');
    }
}
live.set(popup, {flush: () => false});
context.toggleMarkdown(popup);
assert.equal(annotation.tags.length, 2);
live.clear();
manager.updateAnnotations = () => {}; // Rejected tag change
context.toggleMarkdown(popup);
manager.updateAnnotations = () => { popup.id = 'B'; annotation.tags.push({name: '#md-off'}); };
context.toggleMarkdown(popup);
assert.equal(calls.length, 0);
console.log('Synchronous MD toggle targeting, empty comment protection and cancelled changes passed');

// Only explicit Markdown annotations render.
const names = tags => Array.from(tags, tag => tag.name).join();
assert.equal(ui.markdownOn([], '**a**'), false);
assert.equal(ui.markdownOn([], 'x<sub>1</sub>'), false);
assert.equal(ui.markdownOn([{name: '#md'}], 'x<sub>1</sub>'), true);
assert.equal(ui.markdownOn([{tag: '#md-off'}], 'a'), false);
assert.equal(ui.markdownOn([], '$a<b$ and $b>c$'), false);
assert.equal(names(ui.markdownTags([{name: '#md'}, {name: 'keep'}], 'a', false)), 'keep,#md-off');
assert.equal(names(ui.markdownTags([{name: 'keep'}, {name: '#md-off'}], 'a', true)), 'keep,#md');
assert.equal(names(ui.markdownTags([], '<b>a</b>', true)), '#md');
assert.equal(names(ui.markdownTags([{name: '#md'}], '<b>a</b>', false)), '#md-off');
// Only function declarations are visible outside of the script that defines them.
for (const [, name] of source.matchAll(/\bui\.(\w+)\(/g)) assert.equal(typeof ui[name], 'function', name);

// Ctrl+M presses the button of the comment that has the focus.
let pressed = 0, stopped = 0;
const choice = {disabled: false, click: () => pressed++};
const card = {querySelector: () => choice};
const field = {closest: () => card};
const keys = {};
vm.runInNewContext(source.slice(source.indexOf('function markdownKey('), source.indexOf('// Enter on a selected card')), keys);
const press = (change = {}, target = {closest: () => field}) => keys.markdownKey({
    key: 'm', ctrlKey: true, target, preventDefault: () => stopped++, stopImmediatePropagation() {}, ...change});
press();
assert.deepEqual([pressed, stopped], [1, 1]);
for (const change of [{ctrlKey: false}, {metaKey: true}, {shiftKey: true}, {altKey: true}, {repeat: true},
    {isComposing: true}, {keyCode: 229}, {key: 'n'}]) press(change);
press({}, {closest: () => null}); // The PDF itself
assert.deepEqual([pressed, stopped], [1, 1]);
choice.disabled = true;
press();
assert.deepEqual([pressed, stopped], [1, 2]);

// The caret keeps its position in the stored text, where a line break is one character.
const source2 = 'a b\n\nc', kids = [];
const text = data => ({nodeType: 3, data, length: data.length});
const br = () => ({nodeType: 1, localName: 'br', parentNode: node});
const node = {childNodes: kids, contains: () => true};
kids.push(text('a b'), br(), br(), text('c'));
const selection = {rangeCount: 1, selectAllChildren() { this.at = 'end'; }, collapseToEnd() {},
    collapse(part, offset) { this.at = [kids.indexOf(part), offset]; }};
const fragment = (shown, lines = [...shown].filter(c => c === '\n').length) => ({
    get textContent() { assert.equal(lines, 0); return shown; },
    querySelectorAll: () => Array.from({length: lines}, () => ({replaceWith() { lines--; }}))});
let shown = source2, redrawn;
node.ownerDocument = {getSelection: () => selection, activeElement: node,
    createRange: () => ({selectNodeContents() {}, setEnd() {}, cloneContents: () => fragment(shown)}),
    createTreeWalker: () => { let i = 0; return {nextNode: () => kids[i++]}; },
    defaultView: {MutationObserver: class { constructor(run) { redrawn = run; } observe() {} disconnect() {} }, setTimeout() {}}};
keys.disposed = false;
const placed = offset => { keys.placeCaret(node, source2, offset); return selection.at; };
assert.deepEqual(placed(0), [0, 0]);
assert.deepEqual(placed(3), [0, 3]);
assert.deepEqual(Array.from(placed(4)), [-1, 2]); // Before the second break, in the field itself
assert.deepEqual(placed(5), [3, 0]);
assert.equal(placed(undefined), 'end');
shown = 'a bold'; // Formatting hides tags
assert.equal(placed(2), 'end');
shown = source2;
redrawn();
assert.deepEqual(selection.at, [0, 2]);
shown = 'a b\n';
assert.equal(keys.caretIn(node, source2).offset, 4);
shown = '';
assert.equal(keys.caretIn(node, source2)?.offset, 0);
shown = 'other';
assert.equal(keys.caretIn(node, source2), undefined);
console.log('Ctrl+M and the caret position across both editors passed');
