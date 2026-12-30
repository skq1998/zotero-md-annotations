const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');

async function run() {
    const annotation = {id: 'A', type: 'note', comment: 'hello', position: {pageIndex: 2},
        tags: [{name: '#md'}, {name: 'keep'}]};
    const calls = [], errors = [], controls = {};
    let text, edit, close, closed = false, preference;
    const listeners = {}, timers = new Map();
    let persisted = annotation.comment, writes = 0;
    const manager = {
        _unsavedAnnotations: new Map(),
        _triggerSaving() {
            assert.equal(this._skipAnnotationSavingDebounce, true);
            persisted = annotation.comment.trim().normalize();
            this._unsavedAnnotations.clear();
            writes++;
        },
        _getAnnotationByID: key => key === annotation.id && annotation,
        updateAnnotations([change]) {
            assert.equal(change.id, 'A');
            Object.assign(annotation, change);
            this._unsavedAnnotations.set(change.id, annotation);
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
            Items: {getByLibraryAndKey: () => ({annotationComment: persisted, hasTag: name => annotation.tags.some(t => t.name === name), hasChanged: () => false})},
            Promise: {delay: async () => {}}, logError: error => errors.push(error)
        }
    };
    const child = {
        document: {getElementById: id => controls[id] ||= {addEventListener() {}, setAttribute(name, value) { this[name] = value; }, classList: {toggle() {}}}},
        addEventListener(name, listener) {
            listeners[name] = listener;
            if (name === 'close') close = listener;
        },
        clearTimeout(id) { timers.delete(id); },
        setTimeout(fn, delay) { const call = () => fn(); timers.set(call, delay); return call; },
        confirm: () => false, close: () => closed = true,
        windowState: 0, STATE_NORMAL: 0, innerWidth: 550, innerHeight: 470, screenX: 10, screenY: 40
    };
    const hooks = {ready() {}, mount(doc, host, initial, changed, plain) {
        assert.equal(plain, !annotation.tags.some(tag => tag.name === '#md'));
        text = initial;
        edit = value => { text = value; changed(); };
        return {focus() {}, text: () => text, setSource() {},
            setMarkdown(enabled) { plain = !enabled; controls.plain = plain; }};
    }};
    for (const script of ['annotation-ui.js', 'note-window.js']) {
        vm.runInNewContext(fs.readFileSync(path.join(root, 'lib', script), 'utf8'), context);
    }
    context.remember(child);
    assert.match(context.windowFeatures(), /width=550,height=470,left=10,top=40/);
    context.setup(child, reader, 'A', hooks);
    listeners.unload();
    context.setup(child, reader, 'A', hooks);
    assert.deepEqual(annotation.tags.map(t => t.name), ['#md', 'keep', '#md-note']);
    await controls.locate.onclick();
    await controls.back.onclick();
    assert.deepEqual(structuredClone(calls), [[10, {position: annotation.position}], [20, {dest}]]);
    const fire = ms => {
        const callback = [...timers.keys()].find(fn => timers.get(fn) === ms);
        assert.ok(callback);
        timers.delete(callback);
        callback();
    };
    assert.equal(writes, 1); // First open adds the tag, independent of text edits.
    writes = 0;
    edit('idle');
    assert.equal(annotation.comment, 'hello');
    assert.equal(manager._unsavedAnnotations.size, 0);
    assert.equal(writes, 0);
    fire(2000);
    assert.equal(persisted, 'idle');
    assert.equal(controls.status.textContent, '已保存');
    assert.equal(manager._skipAnnotationSavingDebounce, undefined);
    edit('continuous 1');
    const deadline = [...timers.keys()].find(fn => timers.get(fn) === 10000);
    const idle = [...timers.keys()].find(fn => timers.get(fn) === 2000);
    for (let i = 0; i < 100; i++) edit('draft ' + i);
    edit('continuous 2');
    assert.ok(!timers.has(idle));
    assert.equal(timers.size, 2);
    assert.equal(annotation.comment, 'idle');
    assert.equal(writes, 1);
    assert.ok(timers.has(deadline));
    fire(10000);
    assert.equal(timers.size, 0);
    assert.equal(persisted, 'continuous 2');
    edit('blur');
    listeners.blur();
    assert.equal(persisted, 'blur');
    for (const modifier of ['ctrlKey', 'metaKey']) {
        edit(modifier);
        listeners.keydown({key: 's', [modifier]: true, preventDefault() {}, stopImmediatePropagation() {}});
        assert.equal(persisted, modifier);
    }
    edit('button');
    controls.save.onclick();
    assert.equal(persisted, 'button');
    assert.equal(writes, 6);
    listeners.blur();
    assert.equal(writes, 6);
    edit('temporary');
    edit('button'); // Undo before a save should not send any change.
    fire(2000);
    assert.equal(writes, 6);
    edit('changed');
    await close({preventDefault() {}});
    assert.equal(persisted, 'changed');
    assert.ok(closed);
    closed = false;
    edit('local draft');
    annotation.comment = 'external edit';
    await close({preventDefault() {}});
    assert.equal(annotation.comment, 'external edit');
    assert.equal(errors.length, 1);
    assert.ok(!closed);
    annotation.comment = persisted;
    edit('unload draft');
    listeners.unload();
    assert.equal(persisted, 'unload draft');
    assert.equal(timers.size, 0);
    for (const tags of [[], [{name: '#md-note'}]]) {
        annotation.tags = tags;
        persisted = annotation.comment = '';
        const before = writes;
        context.setup(child, reader, 'A', hooks);
        assert.equal(writes, before);
        assert.equal(controls.mode.hidden, true);
        edit('普通文本 $x$');
        fire(2000);
        assert.equal(persisted, '普通文本 $x$');
        edit('手动保存');
        controls.save.onclick();
        assert.equal(persisted, '手动保存');
        assert.equal(annotation.tags, tags);
        listeners.unload();
        context.setup(child, reader, 'A', hooks);
        assert.equal(text, '手动保存');
        listeners.unload();
    }
    annotation.tags = [{name: 'keep'}];
    context.setup(child, reader, 'A', hooks);
    assert.equal(controls.markdown['aria-pressed'], 'false');
    edit('草稿 $x$');
    annotation.tags.push({name: 'later'});
    const beforeToggle = writes;
    controls.markdown.onclick();
    assert.equal(writes, beforeToggle + 1);
    assert.equal(persisted, '草稿 $x$');
    assert.equal(controls.plain, false);
    assert.equal(controls.mode.hidden, false);
    assert.equal(controls.markdown['aria-pressed'], 'true');
    assert.deepEqual(annotation.tags.map(t => t.name), ['keep', 'later', '#md', '#md-note']);
    controls.mode.onclick();
    controls.markdown.onclick();
    assert.equal(controls.mode.hidden, true);
    assert.equal(controls.plain, true);
    assert.deepEqual(annotation.tags.map(t => t.name), ['keep', 'later', '#md-note']);
    controls.markdown.onclick();
    assert.equal(controls.mode.textContent, '仅源码');
    assert.equal(timers.size, 0);
    listeners.unload();
    annotation.type = 'highlight';
    annotation.text = 'original quote';
    annotation.tags = [{name: '#md'}];
    context.setup(child, reader, 'A', hooks);
    assert.equal(controls.mode.hidden, false);
    edit('## 标题\n');
    fire(2000);
    assert.equal(persisted, '## 标题');
    assert.equal(controls.status.textContent, '已保存');
    assert.equal(text, '## 标题\n');
    annotation.comment = persisted;
    edit('## 标题\n正文');
    fire(2000);
    assert.equal(persisted, '## 标题\n正文');
    assert.equal(context.sameComment('a\nb', 'ab'), false);
    edit('**comment**');
    controls.save.onclick();
    assert.equal(persisted, '**comment**');
    assert.equal(annotation.text, 'original quote');
    assert.deepEqual(annotation.tags, [{name: '#md'}]);
    controls.markdown.onclick();
    controls.markdown.onclick();
    assert.deepEqual(annotation.tags.map(t => t.name), ['#md']);
    annotation.comment = 'external';
    controls.markdown.onclick();
    assert.equal(controls.markdown['aria-pressed'], 'true');
    assert.equal(annotation.comment, 'external');
    assert.equal(errors.length, 2);
    annotation.readOnly = true;
    assert.throws(() => context.setup(child, reader, 'A', hooks), /Annotation unavailable/);
    console.log('Note tags, return destination, geometry, autosave, shortcuts, close, conflict and type checks passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });

{
    const context = {}, listeners = {}, timers = new Map();
    vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/annotation-ui.js'), 'utf8'), context);
    const clock = {
        setTimeout(fn, delay) { const id = {fn}; timers.set(id, delay); return id; },
        clearTimeout(id) { timers.delete(id); }
    };
    const fire = ms => {
        const id = Array.from(timers.keys()).find(id => timers.get(id) === ms);
        assert.ok(id);
        timers.delete(id);
        id.fn();
    };
    let writes = 0;
    const schedule = context.draftSchedule(clock, () => writes++, () => {});
    schedule.watch({addEventListener(name, fn) { listeners[name] = fn; }});
    schedule.changed();
    listeners.compositionstart();
    schedule.changed();
    assert.deepEqual([...timers.values()], [10000]);
    listeners.compositionend();
    assert.equal(writes, 0);
    fire(2000);
    assert.equal(writes, 1);
    listeners.compositionstart();
    schedule.changed();
    fire(10000);
    schedule.auto();
    assert.equal(writes, 1);
    listeners.compositionend();
    fire(50);
    assert.equal(writes, 2);
    assert.equal(timers.size, 0);
    console.log('IME idle, deadline and blur save deferral passed');
}
