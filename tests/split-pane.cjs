const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
let percent;
const order = [];
const tab = {onClose: () => order.push('native')};
const original = tab.onClose;
function element() {
    return {style: {}, setAttribute(k,v) {this[k]=v;}, setPointerCapture() {},
        getBoundingClientRect: () => ({width: 400}), remove() { this.removed = true; }};
}
const parent = {clientWidth: 1000, ownerDocument: {createXULElement: element, createElementNS: element},
    append(grip, browser) { Object.assign(this, {grip, browser}); }};
const reader = {_iframe: {parentElement: parent}};
const api = {tr: s => s, win: {Zotero_Tabs: {_getTab: () => ({tab})}},
    Services: {prefs: {getIntPref: (_, d) => percent ?? d, setIntPref: (_, n) => percent = n}}};
vm.runInNewContext(fs.readFileSync(path.join(root,'lib/split-pane.js'),'utf8'), api);
const pane = api.createSplit(reader);
const grip = parent.grip;
assert.equal(grip['aria-valuenow'], 40);
grip.onpointerdown({button: 0, clientX: 600, preventDefault() {}});
grip.onpointermove({clientX: 490});
assert.equal(percent, undefined);
grip.onlostpointercapture();
assert.equal(percent, 51);
pane.onTabClose(reader);
pane.dispose = () => { order.push('save'); pane.remove(); };
tab.onClose();
assert.deepEqual(order, ['save','native']);
assert.equal(tab.onClose, original);
assert.ok(grip.removed && pane.frame.removed);
api.createSplit(reader);
assert.equal(parent.grip['aria-valuenow'], 51);
parent.grip.ondblclick();
assert.equal(percent, 40);
console.log('Split layout, width persistence, reset and save before tab teardown passed');
