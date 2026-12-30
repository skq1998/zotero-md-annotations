const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');

async function run() {
    const annotation = {id: 'A', type: 'note', comment: 'hello', position: {pageIndex: 2},
        tags: [{name: '#md'}, {name: 'keep'}]};
    const calls = [], errors = [], controls = {};
    let text, save, close, closed = false, preference;
    const manager = {
        _getAnnotationByID: key => key === annotation.id && annotation,
        updateAnnotations([change]) {
            assert.equal(change.id, 'A');
            Object.assign(annotation, change);
        }
    };
    const reader = {_item: {id: 10, libraryID: 1, getDisplayTitle: () => 'Document'},
        _internalReader: {_annotationManager: manager}};
    const dest = [8, {name: 'XYZ'}, 10, 145, null];
    const active = {type: 'pdf', itemID: 20, _internalReader: {_lastView: {_getHistoryLocation: () => ({dest})}}};
    const context = {
        win: {Zotero_Tabs: {}, screen: {availLeft: 0, availTop: 0, availWidth: 1400, availHeight: 950}, focus() {}},
        Cu: {cloneInto: structuredClone, isDeadWrapper: () => false},
        Services: {prefs: {getStringPref: () => preference, setStringPref: (_, value) => preference = value}},
        Zotero: {
            Reader: {_readers: [reader], getByTabID: () => active, open: (id, loc) => calls.push([id, loc])},
            Items: {getByLibraryAndKey: () => ({annotationComment: annotation.comment, hasTag: () => true, hasChanged: () => false})},
            Promise: {delay: async () => {}}, logError: error => errors.push(error)
        }
    };
    const child = {
        document: {getElementById: id => controls[id] ||= {classList: {toggle() {}}}},
        addEventListener(name, listener) { if (name === 'close') close = listener; },
        clearTimeout() {}, setTimeout() {}, confirm: () => false, close: () => closed = true,
        windowState: 0, STATE_NORMAL: 0, innerWidth: 550, innerHeight: 470, screenX: 10, screenY: 40
    };
    const hooks = {ready() {}, mount(doc, host, initial, changed) {
        text = initial;
        save = changed;
        return {focus() {}, text: () => text};
    }};
    vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/note-window.js'), 'utf8'), context);
    context.remember(child);
    assert.match(context.windowFeatures(), /width=550,height=470,left=10,top=40/);
    context.setup(child, reader, 'A', hooks);
    context.setup(child, reader, 'A', hooks);
    assert.deepEqual(annotation.tags.map(t => t.name), ['#md', 'keep', '#md-note']);
    await controls.locate.onclick();
    await controls.back.onclick();
    assert.deepEqual(structuredClone(calls), [[10, {position: annotation.position}], [20, {dest}]]);
    save(text = 'changed');
    await close({preventDefault() {}});
    assert.equal(annotation.comment, 'changed');
    assert.ok(closed);
    closed = false;
    annotation.comment = 'external edit';
    save(text = 'local draft');
    await close({preventDefault() {}});
    assert.equal(annotation.comment, 'external edit');
    assert.equal(errors.length, 1);
    assert.ok(!closed);
    annotation.type = 'highlight';
    assert.throws(() => context.setup(child, reader, 'A', hooks), /Note unavailable/);
    console.log('Note tags, return destination, geometry, close, conflict and type checks passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
