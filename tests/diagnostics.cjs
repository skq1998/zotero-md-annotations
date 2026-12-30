const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function run() {
    const controls = {}, host = new EventTarget(), child = new EventTarget();
    const doc = child.document = new EventTarget();
    doc.getElementById = id => controls[id] ||= {setAttribute() {}};
    let now = 0, frame, output, choice = 1;
    child.performance = {now: () => now};
    child.requestAnimationFrame = fn => { frame = fn; return 1; };
    child.cancelAnimationFrame = () => { frame = null; };
    const picker = {init() {}, appendFilter() {}, open(cb) { cb(choice); }, file: {path: 'local.json'}};
    const context = {
        Cc: {'@mozilla.org/filepicker;1': {createInstance: () => picker}},
        Ci: {nsIFilePicker: {modeSave: 2, returnOK: 0, returnReplace: 2}},
        Services: {uuid: {generateUUID: () => 'tmp'}},
        IOUtils: {async writeUTF8(file, text) { assert.equal(file, 'local.json'); output = text; }}
    };
    const root = process.argv[2] || path.join(__dirname, '..');
    context.Zotero = {locale: 'zh-CN'};
    vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/strings.js'), 'utf8'), context);
    vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/diagnostics.js'), 'utf8'), context);
    const probe = context.createDiagnostics(child, host, () => 'live', {plugin: 'test'});
    assert.equal(frame, undefined);
    const start = controls.diagnose.onclick, save = controls.exportDiagnostics.onclick;
    start();
    frame();
    const late = probe.begin();
    probe.cursor();
    host.dispatchEvent(new Event('compositionstart'));
    host.dispatchEvent(Object.assign(new Event('input'), {data: 'SECRET'}));
    now = 90;
    frame();
    now = 112;
    child.dispatchEvent(new Event('MozAfterPaint'));
    child.dispatchEvent(new Event('blur'));
    assert.equal(frame, null);
    now = 10000;
    child.dispatchEvent(new Event('focus'));
    frame();
    await save();
    assert.equal(output, undefined);
    assert.equal(frame, null);
    choice = 2;
    await save();
    assert.ok(!output.includes('SECRET'));
    const {events, summary} = JSON.parse(output);
    assert.equal(summary['live.imePaint'].p95, 112);
    assert.equal(summary['live.cursorPaint'].p95, 112);
    assert.equal(probe.cursor, null);
    assert.equal(summary['live.longFrame'].count, 1);
    assert.equal(events.filter(x => x.type === 'longFrame').length, 1);
    assert.equal(events.find(x => x.type === 'imeFrame').ms, 90);
    assert.equal(events.find(x => x.type === 'imePaint').ms, 112);
    start();
    late('oldSession');
    await save();
    assert.equal(JSON.parse(output).events.length, 1);
    start();
    for (let i = 0; i < 20010; i++) probe.begin()('preview');
    await save();
    assert.equal(JSON.parse(output).dropped, 11);
    assert.equal(JSON.parse(output).events.length, 20000);
    start();
    child.dispatchEvent(new Event('unload'));
    assert.equal(frame, null);
    assert.equal(probe.begin, null);
    console.log('Diagnostics timing, privacy, restart, export cancellation, limit and cleanup passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
