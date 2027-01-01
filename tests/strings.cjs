const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const repo = path.join(__dirname, '..');
const root = process.argv[2] || repo;
const read = file => fs.readFileSync(path.join(file.startsWith('editor/') ? repo : root, file), 'utf8');

const scope = {Zotero: {locale: 'en-US'}};
vm.runInNewContext(read('lib/strings.js'), scope);
assert.equal(scope.tr('第 %s 页', '$&'), 'Page $&');
for (const locale of ['zh-CN', 'zh-TW']) {
    scope.Zotero.locale = locale;
    assert.equal(scope.tr('第 %s 页', 3), '第 3 页');
}
scope.Zotero.locale = 'de';

// Every Chinese literal in the interface needs an English entry.
const chinese = /[\u4e00-\u9fff]/;
const missing = new Set();
const check = text => { if (chinese.test(text) && chinese.test(scope.tr(text))) missing.add(text); };
for (const file of ['bootstrap.js', 'lib/annotation-ui.js', 'lib/diagnostics.js', 'lib/note-window.js', 'lib/split-pane.js', 'lib/snippets/preferences.js', 'editor/labels.js']) {
    for (const [, literal] of read(file).matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) {
        check(literal);
        if (chinese.test(literal) && file !== 'editor/labels.js') {
            const line = read(file).split('\n').find(l => l.includes("'" + literal + "'"));
            assert.ok(line.includes('tr('), file + ' shows untranslated text: ' + literal);
        }
    }
}
for (const file of ['lib/note.xhtml', 'lib/snippets/preferences.xhtml']) {
    const page = read(file).replace(/<style>[\s\S]*?<\/style>/, '');
    for (const [, text] of page.matchAll(/>([^<>]+)</g)) check(text.trim());
    for (const [, text] of page.matchAll(/(?:title|aria-label|placeholder)="([^"]+)"/g)) check(text);
}
for (const [, text] of read('lib/physics.js').matchAll(/fail\('((?:[^'\\]|\\.)*)'\)/g)) check(text.replaceAll('\\\\', '\\'));
assert.deepEqual([...missing], []);
console.log('English interface text is complete');
