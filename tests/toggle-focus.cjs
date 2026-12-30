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
const live = new Map(), calls = [];
const context = {
    live, markdownTag: '#md', popups: new Set([popup]),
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
        assert.equal(annotation.tags[0].name, 'other');
    }
}
live.set(popup, {flush: () => false});
context.toggleMarkdown(popup);
assert.equal(annotation.tags.length, 1);
live.clear();
manager.updateAnnotations = () => {}; // Rejected tag change
context.toggleMarkdown(popup);
manager.updateAnnotations = () => { popup.id = 'B'; annotation.tags.push({name: '#md'}); };
context.toggleMarkdown(popup);
assert.equal(calls.length, 0);
console.log('Synchronous MD toggle targeting, empty comment protection and cancelled changes passed');
