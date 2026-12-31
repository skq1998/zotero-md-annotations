const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');

async function run() {
    const annotation = {id: 'A', type: 'note', comment: 'hello', position: {pageIndex: 2},
        tags: [{name: '#md'}, {name: 'keep'}]};
    const calls = [], errors = [], controls = {};
    let text, edit, close, closed = false, preference, numberPref;
    const listeners = {}, timers = new Map(), observers = [];
    let completionPref;
    let erased = false, trashed = false;
    let persisted = annotation.comment, writes = 0, raised = 0;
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
        Services: {prefs: {
            getBoolPref: (name, fallback) => (name.endsWith('completion.enabled') ? completionPref : numberPref) ?? fallback,
            setBoolPref(name, value) {
                if (!name.endsWith('completion.enabled')) return numberPref = value;
                completionPref = value;
                for (const observer of observers) observer();
            },
            addObserver: (_, observer) => observers.push(observer),
            removeObserver: (_, observer) => observers.splice(observers.indexOf(observer) >>> 0, 1),
            getStringPref: () => preference, setStringPref: (_, value) => preference = value}},
        Zotero: {
            locale: 'zh-CN',
            Reader: {_readers: [reader], getByTabID: () => active, open: (id, loc) => calls.push([id, loc])},
            Items: {getByLibraryAndKey: () => !erased && ({deleted: trashed, annotationComment: persisted, hasTag: name => annotation.tags.some(t => t.name === name),
                getTags: () => annotation.tags.map(t => ({tag: t.name})), hasChanged: () => false})},
            Promise: {delay: async () => {}}, logError: error => errors.push(error)
        }
    };
    const child = {
        ResizeObserver: class { observe() {} },
        focus() { raised++; },
        document: {createElementNS: () => ({}), getElementById: id => controls[id] ||= {style: {}, querySelector() {}, replaceChildren(child) { this.child = child; }, addEventListener() {}, setAttribute(name, value) { this[name] = value; }, classList: {toggle() {}}}},
        addEventListener(name, listener) {
            listeners[name] = listener;
            if (name === 'close') close = listener;
        },
        clearTimeout(id) { timers.delete(id); },
        setTimeout(fn, delay) { const call = () => fn(); timers.set(call, delay); return call; },
        close: () => closed = true,
        windowState: 0, STATE_NORMAL: 0, innerWidth: 550, innerHeight: 470, screenX: 10, screenY: 40
    };
    const quotes = [];
    const hooks = {ready(refresh, _, check) { controls.refreshQuote = refresh; controls.checkItem = check; }, renderQuote(element, source) { quotes.push(source); }, mount(doc, host, initial, changed, plain, probe, showNumbers) {
        controls.numbered = showNumbers;
        assert.equal(plain, !annotation.tags.some(tag => tag.name === '#md'));
        text = initial;
        edit = value => { text = value; changed(); };
        return {focus() {}, text: () => text, setSource(enabled) { controls.sourceOnly = enabled; },
            setLineNumbers(enabled) { controls.numbered = enabled; },
            setMarkdown(enabled) { plain = !enabled; controls.plain = plain; }};
    }};
    for (const script of ['strings.js', 'annotation-ui.js', 'note-window.js']) {
        vm.runInNewContext(fs.readFileSync(path.join(root, 'lib', script), 'utf8'), context);
    }
    Object.assign(context.win, {outerWidth: 1000, outerHeight: 600, screenX: 100, screenY: 50});
    assert.match(context.windowFeatures(), /width=640,height=510,left=280,top=95/);
    delete context.win.outerWidth;
    delete context.win.outerHeight;
    delete context.win.screenX;
    delete context.win.screenY;
    context.remember(child);
    assert.match(context.windowFeatures(), /width=550,height=470,left=425,top=240/);
    context.setup(child, reader, 'A', hooks);
    assert.equal(controls.numbered, true);
    controls.lineNumbers.onclick();
    assert.equal(controls.numbered, false);
    assert.equal(controls.lineNumbers['aria-pressed'], 'false');
    listeners.unload();
    context.setup(child, reader, 'A', hooks);
    assert.equal(controls.numbered, false);
    assert.equal(controls.lineNumbers.title, '显示行号');
    // The completion button and the settings page share one preference.
    assert.equal(controls.completion['aria-pressed'], 'false');
    assert.equal(controls.completion.hidden, false);
    controls.completion.onclick();
    assert.equal(completionPref, true);
    assert.equal(controls.completion['aria-pressed'], 'true');
    assert.match(controls.completion.title, /关闭公式补全.*\n.*所有/);
    assert.match(controls.hint.textContent, /已开启/);
    context.Services.prefs.setBoolPref('completion.enabled', false);
    assert.equal(controls.completion['aria-pressed'], 'false');
    // An input method finishes first. A second click while it runs takes the first back.
    const run = ms => {
        const callback = [...timers.keys()].find(fn => timers.get(fn) === ms);
        timers.delete(callback);
        callback?.();
    };
    listeners.compositionstart();
    controls.completion.onclick();
    assert.equal(completionPref, false);
    listeners.compositionend();
    run(60);
    assert.equal(completionPref, true);
    listeners.compositionstart();
    controls.completion.onclick();
    controls.completion.onclick();
    listeners.compositionend();
    run(60);
    assert.equal(completionPref, true);
    run(4000);
    assert.equal(controls.hint.textContent, '');
    context.Services.prefs.setBoolPref('completion.enabled', false);
    assert.equal(writes, 0);
    // Opening a note writes nothing. Editing it adds the tag for filtering.
    assert.deepEqual(annotation.tags.map(t => t.name), ['#md', 'keep']);
    assert.equal(writes, 0);
    assert.ok(!controls.back.disabled);
    await controls.back.onclick();
    assert.equal(controls.back.disabled, true);
    assert.equal(controls.forward.disabled, false);
    await controls.back.onclick(); // Ignore repeated back while at the annotation.
    await controls.forward.onclick();
    assert.deepEqual(structuredClone(calls), [[10, {position: annotation.position}], [20, {dest}]]);
    assert.equal(raised, 2);
    assert.equal(controls.back.disabled, false);
    assert.equal(controls.forward.disabled, true);
    active.itemID = 10;
    const jumps = [];
    active.navigate = loc => jumps.push(loc);
    await controls.back.onclick();
    await controls.forward.onclick();
    assert.deepEqual(structuredClone(jumps), [{position: annotation.position}, {dest}]);
    assert.equal(calls.length, 2);
    assert.equal(raised, 4);
    // Zotero normally schedules reader.focus() after selecting another tab.
    const selected = [];
    context.win.Zotero_Tabs.select = (id, _, options) => selected.push([id, options.skipFocus]);
    const other = {...active, itemID: 20, tabID: 'other', _window: context.win};
    context.Zotero.Reader._readers.push(other);
    context.Zotero.Reader.getByTabID = () => other;
    Object.assign(reader, {itemID: 10, tabID: 'note', _window: context.win, navigate: active.navigate});
    await controls.back.onclick();
    context.Zotero.Reader.getByTabID = () => active;
    await controls.forward.onclick();
    assert.deepEqual(selected, [['note', true], ['other', true]]);
    assert.equal(raised, 6);
    assert.equal(calls.length, 2);
    const fire = ms => {
        const callback = [...timers.keys()].find(fn => timers.get(fn) === ms);
        assert.ok(callback);
        timers.delete(callback);
        callback();
    };
    edit('idle');
    const saveTimers = [...timers.keys()];
    controls.lineNumbers.onclick();
    assert.equal(controls.numbered, true);
    assert.equal(controls.lineNumbers['aria-pressed'], 'true');
    assert.deepEqual([...timers.keys()], saveTimers);
    assert.equal(text, 'idle');
    assert.equal(annotation.comment, 'hello');
    assert.equal(manager._unsavedAnnotations.size, 0);
    assert.equal(writes, 0);
    fire(2000);
    assert.equal(persisted, 'idle');
    assert.deepEqual(annotation.tags.map(t => t.name), ['#md', 'keep', '#md-note']);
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
    assert.equal(controls.closeWarning.hidden, false);
    controls.keepEditing.onclick();
    assert.equal(controls.closeWarning.hidden, true);
    assert.equal(text, 'local draft');
    annotation.comment = persisted;
    edit('unload draft');
    listeners.unload();
    assert.equal(persisted, 'unload draft');
    assert.equal(timers.size, 0);
    let removed = false, switched = false;
    const panel = {dispose() { removed = true; }};
    context.setup(child, reader, 'A', {...hooks, panel, mount(...args) {
        return {...hooks.mount(...args), flushInput() {}};
    }});
    edit('split draft');
    annotation.comment = 'remote';
    await panel.requestClose(() => { switched = true; });
    assert.ok(!removed && !switched && !controls.closeWarning.hidden);
    controls.keepEditing.onclick();
    assert.equal(text, 'split draft');
    assert.ok(errors.pop().message.includes('changed elsewhere'));
    annotation.comment = persisted;
    await panel.requestClose(() => { switched = true; });
    assert.ok(removed && switched);
    assert.equal(persisted, 'split draft');
    listeners.unload();
    for (const tags of [[], [{name: '#md-off'}], [{name: '#md-note'}, {name: '#md-off'}]]) {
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
    annotation.tags = [{name: 'keep'}, {name: '#md-off'}];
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
    controls.source.onclick();
    assert.equal(controls.source['aria-pressed'], 'true');
    assert.equal(controls.sourceOnly, true);
    controls.source.onclick();
    assert.equal(controls.sourceOnly, false);
    assert.equal(controls.source['aria-pressed'], 'false');
    controls.source.onclick();
    controls.markdown.onclick();
    assert.equal(controls.mode.hidden, true);
    assert.equal(controls.plain, true);
    assert.deepEqual(annotation.tags.map(t => t.name), ['keep', 'later', '#md-note', '#md-off']);
    controls.markdown.onclick();
    assert.equal(controls.source['aria-pressed'], 'false');
    assert.equal(timers.size, 0);
    listeners.unload();
    annotation.type = 'highlight';
    annotation.text = 'original quote';
    annotation.tags = [{name: '#md'}];
    assert.equal(controls.quote.hidden, true);
    annotation.text = 'original <i>quote</i>';
    annotation.color = '#5fb236';
    context.setup(child, reader, 'A', hooks);
    assert.equal(controls.quote.child.textContent, 'original quote');
    assert.equal(quotes.length, 0);
    annotation.text = 'energy $E=mc^2$';
    controls.refreshQuote();
    assert.deepEqual(quotes, ['energy $E=mc^2$']);
    listeners.focus();
    assert.deepEqual(quotes, ['energy $E=mc^2$']);
    // Turning Markdown off and on again renders the unchanged text once more.
    controls.markdown.onclick();
    assert.equal(controls.quote.child.textContent, 'energy $E=mc^2$');
    assert.equal(quotes.length, 1);
    controls.markdown.onclick();
    assert.equal(quotes.length, 2);
    assert.equal(controls.quote.hidden, false);
    assert.equal(controls.accent.style.backgroundColor, '#5fb236');
    annotation.text = 'original quote';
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
    assert.deepEqual(annotation.tags.map(t => t.name), ['#md']);
    controls.markdown.onclick();
    assert.deepEqual(annotation.tags.map(t => t.name), ['#md-off']);
    controls.markdown.onclick();
    assert.deepEqual(annotation.tags.map(t => t.name), ['#md']);
    annotation.comment = 'external';
    controls.markdown.onclick();
    assert.equal(controls.markdown['aria-pressed'], 'true');
    assert.equal(annotation.comment, 'external');
    assert.equal(errors.length, 2);
    edit('cannot save');
    await close({preventDefault() {}});
    assert.equal(controls.closeWarning.hidden, false);
    const beforeDiscard = writes;
    controls.discard.onclick();
    assert.ok(closed);
    listeners.blur();
    listeners.unload();
    assert.equal(writes, beforeDiscard);
    assert.equal(annotation.comment, 'external');
    assert.equal(timers.size, 0);

    // A second close while persistence is pending must allow an immediate exit.
    closed = false;
    context.setup(child, reader, 'A', hooks);
    manager._triggerSaving = () => new Promise(() => {});
    edit('waiting');
    const pending = close({preventDefault() {}});
    await close({preventDefault() {}});
    assert.equal(controls.closeWarning.hidden, false);
    controls.keepEditing.onclick();
    await pending;
    assert.ok(!closed);
    assert.equal(controls.closeWarning.hidden, true);
    await close({preventDefault() {}});
    assert.equal(controls.closeWarning.hidden, false);
    controls.discard.onclick();
    assert.ok(closed);
    assert.equal(timers.size, 0);

    // A note dragged to another page shows its new page at once.
    {
        const {pageLabel, position} = annotation;
        context.setup(child, reader, 'A', hooks);
        Object.assign(annotation, {pageLabel: 'xii', position: {...position, pageIndex: 11}});
        controls.checkItem();
        assert.match(controls.page.textContent, /xii/);
        assert.match(controls.back.title, /xii/);
        assert.match(child.document.title, /xii/);
        Object.assign(annotation, {pageLabel, position});
    }

    // Deleting the annotation closes its editor, but never drops a draft.
    manager._triggerSaving = () => {};
    annotation.comment = persisted = 'saved';
    for (const remove of [() => { erased = true; }, () => { trashed = true; }]) {
        closed = false;
        context.setup(child, reader, 'A', hooks);
        controls.checkItem();
        assert.ok(!closed);
        edit('draft');
        remove();
        controls.checkItem();
        assert.ok(!closed);
        assert.equal(controls.status.textContent, '原批注已删除，请复制未保存的内容');
        assert.equal(text, 'draft');
        assert.equal(timers.size, 0);
        edit('saved');
        controls.checkItem();
        assert.ok(closed);
        assert.equal(timers.size, 0);
        erased = trashed = false;
    }
    // A new annotation reaches the library a little later than its editor.
    closed = false;
    erased = true;
    context.setup(child, reader, 'A', hooks);
    controls.checkItem();
    assert.ok(!closed);
    erased = false;
    annotation.readOnly = true;
    assert.throws(() => context.setup(child, reader, 'A', hooks), /Annotation unavailable/);
    console.log('Note tags, return destination, geometry, autosave, shortcuts, close, deletion, conflict and type checks passed');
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
