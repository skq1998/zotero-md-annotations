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
    check(Zotero.DataDirectory.dir === fixture.data, 'Using isolated data directory');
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
    check(await stored() === 'seed mk', 'Pre-edit was not written during the idle interval');
    ime.commitCompositionWith('阶');
    await until(() => split.textContent.split('阶').length === 3, 'committed order in both positions');
    await type(split, ['Tab', 'f', 'Tab', 'x', 'Tab', 'Tab', '!']);
    const expected = '$\\frac{\\partial^{阶} f}{\\partial x^{阶}}$!seed mk';
    await until(async () => await stored() === expected, 'Markdown source in Zotero database');
    check(split.textContent === expected && pane.activeElement === split, 'Source, tab order and focus after save');
    source.click();
    await until(() => split.querySelector('.katex'), 'rendered preview');
    check(await stored() === expected, 'Live preview keeps original Markdown');
}

function startup() {
    report.version = Zotero.version;
    test().catch(error => { report.error = error + '\n' + error.stack; }).finally(async () => {
        await IOUtils.writeUTF8(fixture.result, JSON.stringify(report));
        Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
    });
}
