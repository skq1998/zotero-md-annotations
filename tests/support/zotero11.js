// Installed by tests/zotero11.py only in its temporary Zotero profile.
const wait = ms => Zotero.Promise.delay(ms);
const report = {passed: []};
function check(test, name) {
    if (!test) throw new Error(name);
    report.passed.push(name);
}
async function until(get, name) {
    for (let i = 0; i < 160; i++) {
        const found = await get();
        if (found) return found;
        await wait(75);
    }
    throw new Error('Timed out waiting for ' + name);
}

async function type(cm, keys) {
    const doc = cm.ownerDocument, frame = doc.defaultView;
    for (const key of keys) {
        if (doc.activeElement !== cm)
            throw new Error('Lost editor focus before ' + key + ', connected=' + cm.isConnected +
                ', active=' + doc.activeElement?.className);
        const event = new frame.KeyboardEvent('keydown', Cu.cloneInto({
            key, code: key === 'Tab' ? 'Tab' : 'Key' + key.toUpperCase(), bubbles: true, cancelable: true
        }, frame));
        if (cm.dispatchEvent(event)) {
            if (key === 'Tab') throw new Error('Tab escaped the editor');
            doc.execCommand('insertText', false, key);
        }
        await wait(60);
    }
}

async function test() {
    await Zotero.uiReadyPromise;
    const inputPref = 'extensions.zotero.mdAnnotations.mathInput';
    const expectInput = async (engine, name) => {
        await until(async () => await IOUtils.readUTF8(fixture.engine) === engine, name);
        report.passed.push(name);
    };
    check(Zotero.DataDirectory.dir === fixture.data, 'Using isolated data directory');
    // On first launch the UI can be ready while the item cache is still
    // loading. Importing during that load can block Reader.open indefinitely.
    await Zotero.Libraries.get(Zotero.Libraries.userLibraryID).waitForDataLoad('item');
    const item = await Zotero.Attachments.importFromFile({file: fixture.file, contentType: 'application/pdf'});
    const a = new Zotero.Item('annotation');
    a.libraryID = item.libraryID;
    a.parentID = item.id;
    a.annotationType = 'highlight';
    a.annotationText = 'Mathdown';
    a.annotationColor = '#ffd400';
    a.annotationPageLabel = '1';
    a.annotationSortIndex = '00000|000000|00000';
    a.annotationPosition = JSON.stringify({pageIndex: 0, rects: [[50, 600, 128, 622]]});
    a.annotationComment = 'seed';
    a.addTag('#md');
    await a.saveTx();
    const stored = () => Zotero.DB.valueQueryAsync('SELECT comment FROM itemAnnotations WHERE itemID=?', [a.id]);
    const reader = await Zotero.Reader.open(item.id, {annotationID: a.key});
    await reader._initPromise;
    const doc = reader._iframeWindow.document, internal = reader._internalReader;
    internal.toggleSidebar(false);
    const view = await until(() => internal._primaryView, 'PDF view');
    await until(() => view._iframeWindow?.document.querySelector('.page[data-loaded]'), 'PDF page');
    // Let the reader finish its initial scroll before opening a popup. Any
    // subsequent PDF scroll intentionally dismisses it.
    await wait(1200);
    view.setSelectedAnnotationIDs(Cu.cloneInto([a.key], reader._iframeWindow));
    view._openAnnotationPopup();
    const mode = await until(() => doc.querySelector('.annotation-popup .md-mode'), 'popup toolbar');
    mode.click();
    await wait(250);
    const popup = await until(() => doc.querySelector('.annotation-popup .cm-content'), 'Markdown popup');
    popup.focus();
    doc.getSelection().collapse(popup.querySelector('.cm-line').firstChild, 4);
    await wait(150);
    await type(popup, ' mk');
    await until(async () => await stored() === 'seed mk', 'literal shortcut autosave');
    check(popup.textContent === 'seed mk', 'Completion is off by default');
    await type(popup, ' $x');
    await expectInput(fixture.english, 'Popup enters math with completion disabled');
    Services.prefs.setBoolPref(inputPref, false);
    await expectInput(fixture.previous, 'Disabling the setting restores the input method');
    Services.prefs.setBoolPref(inputPref, true);
    await expectInput(fixture.english, 'Enabling the setting rechecks a focused editor');
    await type(popup, '$');
    await expectInput(fixture.previous, 'Closing a formula restores the previous input method');
    const seed = 'seed mk $x$';
    await until(async () => await stored() === seed, 'popup math saved');

    doc.querySelector('.annotation-popup .md-open-split').click();
    const split = await until(() => reader._iframe.parentElement.querySelector('.md-split-editor')
        ?.contentDocument?.querySelector('.cm-content'), 'split editor');
    const pane = split.ownerDocument, frame = pane.defaultView;
    const toggle = pane.getElementById('completion');
    toggle.click();
    check(toggle.getAttribute('aria-pressed') === 'true', 'Enabled from split editor');
    const source = pane.getElementById('source');
    if (source.getAttribute('aria-pressed') !== 'true') source.click();
    await wait(250);
    split.focus();
    pane.getSelection().collapse(split.querySelector('.cm-line').firstChild, 0);
    await wait(150);
    await type(split, 'mkparn');
    await expectInput(fixture.english, 'Split source mode keeps Latin input for a selected template field');
    await until(() => pane.querySelectorAll('.cm-field').length === 5, 'five linked and pending positions');
    check(pane.getSelection().toString() === 'n', 'Selected derivative order');
    const ime = Cc['@mozilla.org/text-input-processor;1'].createInstance(Ci.nsITextInputProcessor);
    check(ime.beginInputTransactionForTests(frame), 'Gecko composition available');
    ime.startComposition();
    for (const word of ['j', 'ji', 'jie']) {
        ime.setPendingCompositionString(word);
        ime.flushPendingComposition();
        await wait(100);
    }
    await wait(2200);
    check(await stored() === seed, 'Pre-edit was not written during the idle interval');
    ime.commitCompositionWith('阶');
    await until(() => split.textContent.split('阶').length === 3, 'committed order in both positions');
    await type(split, ['Tab', 'f', 'Tab', 'x', 'Tab', 'Tab', '!']);
    await expectInput(fixture.previous, 'Tab out of math restores input after composition');
    const expected = '$\\frac{\\partial^{阶} f}{\\partial x^{阶}}$!' + seed;
    await until(async () => await stored() === expected, 'Markdown source in Zotero database');
    check(split.textContent === expected && pane.activeElement === split, 'Source, tab order and focus after save');
    source.click();
    await until(() => split.querySelector('.katex'), 'rendered preview');
    check(await stored() === expected, 'Live preview keeps original Markdown');
    split.querySelector('.cm-md-formula').dispatchEvent(new frame.MouseEvent('mousedown',
        Cu.cloneInto({button: 0, bubbles: true, cancelable: true}, frame)));
    await expectInput(fixture.english, 'Clicking a rendered formula switches input');
    split.blur();
    await expectInput(fixture.previous, 'Leaving the editor restores input');
    check(await stored() === expected, 'Focus and input-method changes do not edit the annotation');

    // Replace the temporary annotation with mixed literal and math scopes.
    // Move the real Gecko caret, not just a synthetic CodeMirror selection.
    source.click();
    await wait(150);
    split.focus();
    const mixed = '价格 $10，公式 $x+\\text{中文}$，代码 \x60a$1\x60，行内 \x60typst: alpha + "说明"\x60\n' +
        '$$\nE=mc^2\n$$\n~~~typst\n$ beta + "文字" $\n~~~';
    const first = split.querySelector('.cm-line');
    pane.getSelection().selectAllChildren(first);
    pane.execCommand('insertText', false, mixed);
    await until(() => split.querySelectorAll('.cm-line').length === 7, 'mixed source');
    const caret = async (n, marker, engine, name) => {
        const line = split.querySelectorAll('.cm-line')[n];
        const pos = line.textContent.indexOf(marker);
        if (pos < 0) throw new Error('Missing ' + marker);
        pane.getSelection().collapse(line.firstChild, pos + 1);
        await wait(100);
        await expectInput(engine, name);
    };
    await caret(0, '$x', fixture.english, 'Navigation enters math after an amount of money');
    await caret(0, '中文', fixture.previous, 'LaTeX text returns to prose input');
    await caret(0, 'alpha', fixture.english, 'Inline Typst accepts Latin input');
    await caret(0, '说明', fixture.previous, 'Typst strings restore prose input');
    await caret(2, 'E=', fixture.english, 'Multiline LaTeX enters Latin input');
    await caret(0, 'a$1', fixture.previous, 'Inline code keeps prose input');
    await caret(5, 'beta', fixture.english, 'Fenced Typst math enters Latin input');
    await caret(5, '文字', fixture.previous, 'Fenced Typst strings restore prose input');
    await until(async () => await stored() === mixed, 'mixed source saved verbatim');
    check(pane.activeElement === split, 'Navigation leaves the editor focused');

    // Disabling the extension can tear the editor down without a final
    // caret move. Its pending keyboard change must still be released.
    await caret(2, 'E=', fixture.english, 'Focus is inside a formula before shutdown');
    const addon = await ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs')
        .AddonManager.getAddonByID('zotero-md-annotations@zhoas.com');
    await addon.disable();
    await expectInput(fixture.previous, 'Disabling Mathdown restores the original input method');
    check(await stored() === mixed, 'Disabling Mathdown leaves the annotation source unchanged');
}

function startup() {
    report.version = Zotero.version;
    test().catch(error => { report.error = error + '\n' + error.stack; }).finally(async () => {
        await IOUtils.writeUTF8(fixture.result, JSON.stringify(report));
        Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
    });
}
