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
    for (const enabled of [false, true]) {
        internal._enableAnnotationDeletionFromComment = true;
        context.toggleMarkdown(node);
        assert.deepEqual(calls.shift(), [node, node === popup, enabled]);
        assert.equal(internal._enableAnnotationDeletionFromComment, false);
        assert.equal(annotation.tags.map(tag => tag.name).join(), enabled ? 'other' : 'other,#md-off');
    }
}
live.set(popup, {flush: () => false});
context.toggleMarkdown(popup);
assert.equal(annotation.tags.length, 1);
live.clear();
manager.updateAnnotations = () => {}; // Rejected tag change
context.toggleMarkdown(popup);
manager.updateAnnotations = () => { popup.id = 'B'; annotation.tags.push({name: '#md-off'}); };
context.toggleMarkdown(popup);
assert.equal(calls.length, 0);
console.log('Synchronous MD toggle targeting, empty comment protection and cancelled changes passed');

// On by default, except for Zotero's own formatting. Tags are only stored for the exception.
const names = tags => Array.from(tags, tag => tag.name).join();
assert.equal(ui.markdownOn([], '**a**'), true);
assert.equal(ui.markdownOn([], 'x<sub>1</sub>'), false);
assert.equal(ui.markdownOn([{name: '#md'}], 'x<sub>1</sub>'), true);
assert.equal(ui.markdownOn([{tag: '#md-off'}], 'a'), false);
assert.equal(ui.markdownOn([], '$a<b$ and $b>c$'), true);
assert.equal(names(ui.markdownTags([{name: '#md'}, {name: 'keep'}], 'a', false)), 'keep,#md-off');
assert.equal(names(ui.markdownTags([{name: 'keep'}, {name: '#md-off'}], 'a', true)), 'keep');
assert.equal(names(ui.markdownTags([], '<b>a</b>', true)), '#md');
assert.equal(names(ui.markdownTags([{name: '#md'}], '<b>a</b>', false)), '');
// Only function declarations are visible outside of the script that defines them.
for (const [, name] of source.matchAll(/\bui\.(\w+)\(/g)) assert.equal(typeof ui[name], 'function', name);
