// Loaded into an isolated scope for each native Note window.
const geometryKey = 'extensions.zotero.mdAnnotations.noteWindow';
const noteTag = '#md-note';

function windowFeatures() {
    let saved = {};
    try { saved = JSON.parse(Services.prefs.getStringPref(geometryKey, '{}')) || {}; } catch {}
    let screen = win.screen;
    if (Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
        try {
            const manager = Cc['@mozilla.org/gfx/screenmanager;1'].getService(Ci.nsIScreenManager);
            const target = manager.screenForRect(saved.left, saved.top, 100, 60);
            const x = {}, y = {}, w = {}, h = {};
            target.GetAvailRectDisplayPix(x, y, w, h);
            screen = {availLeft: x.value, availTop: y.value, availWidth: w.value, availHeight: h.value};
        } catch { /* Fall back to the main Zotero screen. */ }
    }
    const width = Math.min(screen.availWidth, Math.max(360, Number(saved.width) || 640));
    const height = Math.min(screen.availHeight, Math.max(260, Number(saved.height) || 700));
    const right = screen.availLeft + screen.availWidth - width;
    const bottom = screen.availTop + screen.availHeight - height;
    const left = Number.isFinite(saved.left) ? Math.min(right, Math.max(screen.availLeft, saved.left)) : right;
    const top = Number.isFinite(saved.top) ? Math.min(bottom, Math.max(screen.availTop, saved.top)) :
        screen.availTop + Math.floor((screen.availHeight - height) / 2);
    return 'chrome,dialog=no,resizable,centerscreen=no,width=' + width + ',height=' + height +
        ',left=' + left + ',top=' + top;
}

function remember(child) {
    if (child.windowState !== child.STATE_NORMAL || child.innerWidth < 100) return;
    Services.prefs.setStringPref(geometryKey, JSON.stringify({
        left: child.screenX, top: child.screenY, width: child.innerWidth, height: child.innerHeight
    }));
}

function openNote(reader, annotation, hooks) {
    const child = win.openDialog(hooks.url, '_blank', windowFeatures());
    // openDialog can replace an initial about:blank global on the first navigation.
    function attach(attempt = 0) {
        if (Cu.isDeadWrapper(child) || child.closed) return hooks.release();
        if (child.document.URL !== hooks.url || child.document.readyState !== 'complete') {
            if (attempt < 200) return win.setTimeout(() => attach(attempt + 1), 25);
            hooks.release();
            child.close();
            return;
        }
        child.addEventListener('unload', () => {
            hooks.release();
            remember(child);
        }, {once: true});
        try {
            setup(child, reader, annotation.id, hooks);
        } catch (error) {
            logToFile('Note window: ' + error + ' ' + error.stack);
            child.close();
        }
    }
    win.setTimeout(attach, 0);
    return child;
}

function setup(child, reader, key, hooks) {
    const doc = child.document;
    const byId = id => doc.getElementById(id);
    const attachment = reader._item;
    const itemID = attachment.id;
    const lookup = () => Zotero.Items.getByLibraryAndKey(attachment.libraryID, key);
    function current() {
        if (reader._isTabClosed || !Zotero.Reader._readers.includes(reader)) {
            const replacement = Zotero.Reader._readers.find(r => !r._isTabClosed && r.itemID === itemID);
            if (!replacement) return null;
            reader = replacement;
        }
        return reader._internalReader?._annotationManager?._getAnnotationByID(key);
    }
    const annotation = current();
    if (annotation?.type !== 'note' || annotation.readOnly) throw new Error('Note unavailable');
    const page = annotation.pageLabel || annotation.position.pageIndex + 1;
    const title = (attachment.parentItem || attachment).getDisplayTitle() || attachment.attachmentFilename || 'Markdown 笔记';
    doc.title = title + ' · Page ' + page;
    const locate = byId('locate'), back = byId('back'), mode = byId('mode');
    locate.textContent = '⌖ Page ' + page;
    function status(text, error = false) {
        byId('status').textContent = text;
        byId('status').classList.toggle('error', error);
    }
    function change(fields) {
        const update = Cu.cloneInto([{id: key, ...fields}], reader._iframeWindow);
        reader._internalReader._annotationManager.updateAnnotations(update);
    }
    let previous, source = false;
    async function jump(returning) {
        const active = Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID);
        const view = active?._internalReader?._lastView;
        if (!returning && active?.type === 'pdf') {
            const location = view?._getHistoryLocation?.() || view?.getCurrentPosition();
            if (location) previous = {id: active.itemID, location: JSON.parse(JSON.stringify(location))};
        }
        const target = returning ? previous : {
            id: itemID,
            location: {position: current()?.position || JSON.parse(lookup().annotationPosition)}
        };
        if (!target) return;
        await Zotero.Reader.open(target.id, target.location, {window: win});
        if (!returning && dirty) flush();
        win.focus();
        if (returning) previous = null;
        back.disabled = !previous;
    }
    for (const button of [locate, back]) {
        button.onclick = () => jump(button === back).catch(error => {
            status('定位失败，请检查文献是否可用', true);
            Zotero.logError(error);
        });
    }

    // CodeMirror owns the draft. Only read the full text and notify Zotero at a
    // save boundary. 'last' is the last value accepted by the reader, not the draft.
    const idleMs = 2000, maxWaitMs = 10000;
    const saveButton = byId('save');
    let last = annotation.comment || '', dirty = false, closing = false, addingTag = false;
    let idle, deadline, confirmation;
    function cancelTimers() {
        child.clearTimeout(idle);
        child.clearTimeout(deadline);
        child.clearTimeout(confirmation);
        deadline = null;
    }
    function checkSaved() {
        const item = lookup();
        if (editor.text() !== last || !item || item.deleted || (item.annotationComment || '') !== last ||
            item.hasChanged() || (addingTag && !item.hasTag(noteTag))) return false;
        cancelTimers();
        addingTag = dirty = false;
        saveButton.disabled = true;
        status('已保存');
        return true;
    }
    function verify(attempt = 0) {
        if (!dirty || checkSaved()) return;
        if (attempt >= 8) {
            status('尚未确认保存，请点击保存重试', true);
            return;
        }
        confirmation = child.setTimeout(() => verify(attempt + 1), Math.min(100 * (attempt + 1), 800));
    }
    function flush() {
        if (!dirty) return;
        cancelTimers();
        try {
            const original = current();
            if (!original || original.readOnly || (original.comment || '') !== last) {
                throw new Error('Reader closed or comment changed elsewhere');
            }
            const text = editor.text();
            if (text !== last) {
                change({comment: text});
                last = text;
            }
        } catch (error) {
            status('未保存，请定位到原批注重试或复制内容', true);
            Zotero.logError(error);
            return;
        }
        status('保存中…');
        const manager = reader._internalReader._annotationManager;
        // Zotero 11 uses this flag for immediate operations. Restore it synchronously,
        // even if the native save is asynchronous. Never mutate the pending records.
        if (manager._unsavedAnnotations?.has(key) && manager._triggerSaving) {
            const previousFlag = manager._skipAnnotationSavingDebounce;
            try {
                manager._skipAnnotationSavingDebounce = true;
                manager._triggerSaving()?.catch(error => Zotero.logError(error));
            } catch (error) {
                Zotero.logError(error);
            } finally {
                manager._skipAnnotationSavingDebounce = previousFlag;
            }
        }
        verify();
    }
    function pending() {
        if (deadline == null) {
            dirty = true;
            saveButton.disabled = false;
            status('待保存');
            child.clearTimeout(confirmation);
            deadline = child.setTimeout(flush, maxWaitMs);
        }
        child.clearTimeout(idle);
        idle = child.setTimeout(flush, idleMs);
    }
    const editor = hooks.mount(doc, byId('editor'), last, pending);
    saveButton.onclick = () => {
        flush();
        editor.focus();
    };
    child.addEventListener('keydown', event => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey ||
            event.isComposing || event.key.toLowerCase() !== 's') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        saveButton.onclick();
    }, true);
    child.addEventListener('blur', flush);
    // Programmatic window.close() can bypass the cancellable close event.
    child.addEventListener('unload', () => {
        if (dirty && deadline != null) flush();
        cancelTimers();
    }, {capture: true, once: true});
    mode.onclick = () => {
        source = !source;
        editor.setSource(source);
        mode.textContent = source ? '即时渲染' : '仅源码';
    };
    saveButton.disabled = true;
    const tags = Array.from(annotation.tags || [], tag => ({...tag}));
    if (!tags.some(tag => tag.name === noteTag)) {
        addingTag = true;
        tags.push({name: noteTag});
        change({tags});
        dirty = true;
        saveButton.disabled = false;
        flush();
    }
    byId('tags').textContent = tags.filter(t => ['#md', noteTag].includes(t.name)).map(t => t.name).join('  ');
    child.addEventListener('close', async event => {
        if (!dirty) return;
        event.preventDefault();
        if (closing) return;
        closing = true;
        flush();
        for (let i = 0; dirty && i < 24 && editor.text() === last; i++) {
            await Zotero.Promise.delay(150);
            if (Cu.isDeadWrapper(child) || child.closed) return;
            checkSaved();
            if (!dirty) break;
            status('保存中…');
        }
        closing = false;
        if (dirty) {
            status('无法确认保存，请先复制内容', true);
            if (!child.confirm('尚有内容未确认保存。仍要关闭笔记吗？')) return;
            dirty = false;
        }
        child.close();
    });
    hooks.ready();
    editor.focus();
}
