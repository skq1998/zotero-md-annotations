// Loaded into an isolated scope for each native Note window.
const geometryKey = 'extensions.zotero.mdAnnotations.noteWindow';
// Shared with the settings page. The plugin updates every open editor when it changes.
const completionKey = 'extensions.zotero.mdAnnotations.completion.enabled';
const lineNumbersKey = 'extensions.zotero.mdAnnotations.noteLineNumbers';
const noteTag = '#md-note';

function windowFeatures() {
    let saved = {};
    try { saved = JSON.parse(Services.prefs.getStringPref(geometryKey, '{}')) || {}; } catch {}
    const {availLeft, availTop, availWidth, availHeight} = win.screen;
    const width = Math.min(availWidth, Math.max(360, Number(saved.width) || Math.min(640, Math.round((win.outerWidth || availWidth) * 0.9))));
    const height = Math.min(availHeight, Math.max(260, Number(saved.height) || Math.min(700, Math.round((win.outerHeight || availHeight) * 0.85))));
    // Center on the current reader, even if a previous window was on another monitor.
    const center = (start, size, offset, span, length) =>
        Math.max(start, Math.min(start + size - length, Math.round(offset + (span - length) / 2)));
    const left = center(availLeft, availWidth, win.screenX ?? availLeft, win.outerWidth || availWidth, width);
    const top = center(availTop, availHeight, win.screenY ?? availTop, win.outerHeight || availHeight, height);
    return 'chrome,dialog=no,dependent,resizable,centerscreen=no,width=' + width + ',height=' + height +
        ',left=' + left + ',top=' + top;
}

function remember(child) {
    if (child.windowState !== child.STATE_NORMAL || child.innerWidth < 100) return;
    Services.prefs.setStringPref(geometryKey, JSON.stringify({
        width: child.innerWidth, height: child.innerHeight
    }));
}

function openNote(reader, annotation, hooks) {
    const panel = hooks.panel;
    if (panel) panel.frame.setAttribute('src', hooks.url);
    const child = panel ? panel.frame.contentWindow : win.openDialog(hooks.url, '_blank', windowFeatures());
    let disposed = false;
    function dispose() {
        if (disposed) return;
        disposed = true;
        try { panel?.save(true); } finally { hooks.release(); }
    }
    if (panel) {
        panel.save = () => {};
        panel.dispose = dispose;
        panel.requestClose = after => { dispose(); after?.(); };
    }
    // openDialog can replace an initial about:blank global on the first navigation.
    function attach(attempt = 0) {
        if (disposed) return;
        if (Cu.isDeadWrapper(child) || child.closed) return dispose();
        if (child.document.URL !== hooks.url || child.document.readyState !== 'complete') {
            if (attempt < 200) return win.setTimeout(() => attach(attempt + 1), 25);
            dispose();
            if (!panel) child.close();
            return;
        }
        child.addEventListener('unload', () => {
            dispose();
            if (!panel) remember(child);
        }, {once: true});
        try {
            setup(child, reader, annotation.id, hooks);
        } catch (error) {
            logToFile('Note window: ' + error + ' ' + error.stack);
            if (panel) dispose(); else child.close();
        }
    }
    win.setTimeout(attach, 0);
    return child;
}

function setup(child, reader, key, hooks) {
    const doc = child.document;
    translateDocument(doc);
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
    if (!annotation || annotation.readOnly || reader._internalReader._annotationManager._readOnly) {
        throw new Error('Annotation unavailable');
    }
    const title = (attachment.parentItem || attachment).getDisplayTitle() || attachment.attachmentFilename || tr('PDF 批注');
    const forward = byId('forward'), back = byId('back'), mode = byId('mode');
    // A note can be dragged to another page while it is open here.
    function showPage() {
        const {pageLabel, position} = current() || annotation;
        const pageText = tr('第 %s 页', pageLabel || position.pageIndex + 1);
        doc.title = title + ' · ' + pageText;
        byId('page').textContent = pageText;
        back.title = tr('后退到批注') + ' · ' + pageText;
    }
    showPage();
    byId('accent').style.backgroundColor = annotation.color || '';
    const quote = byId('quote');
    quote.title = tr('在侧栏双击高亮原文可修改，公式写成 $…$');
    quote.style.borderColor = annotation.color || '';
    let shownQuote;
    function showQuote() {
        const text = (current() || annotation).text || '';
        const source = markdown && quoteMarkdown(text);
        // Zotero keeps simple formatting tags in the highlighted text.
        const plain = text.replace(/<\/?(?:i|b|sub|sup)>/gi, '').trim();
        const key = Boolean(source) + (source || plain);
        if (shownQuote === key) return;
        shownQuote = key;
        quote.hidden = !plain;
        // A new child also discards a render that is still running.
        const content = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
        content.className = 'my-markdown-rendered-view md-quote';
        content.textContent = plain;
        quote.replaceChildren(content);
        if (source) hooks.renderQuote(content, source);
    }
    function status(text, error = false) {
        byId('status').textContent = text;
        byId('status').classList.toggle('error', error);
    }
    function change(fields) {
        const update = Cu.cloneInto([{id: key, ...fields}], reader._iframeWindow);
        reader._internalReader._annotationManager.updateAnnotations(update);
    }
    let previous, jumping = false, source = false;
    async function jump(returning) {
        if (jumping || returning !== !!previous) return;
        jumping = true;
        back.disabled = forward.disabled = true;
        try {
            const active = Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID);
            let origin;
            if (!returning && active?.type === 'pdf') {
                const view = active._internalReader?._lastView;
                const location = view?._getHistoryLocation?.() || view?.getCurrentPosition?.();
                if (location) origin = {id: active.itemID, location: JSON.parse(JSON.stringify(location))};
            }
            const target = returning ? previous : {
                id: itemID,
                location: {position: current()?.position || JSON.parse(lookup().annotationPosition)}
            };
            // Reader.open normally selects and focuses the PDF. Navigate the
            // active reader in place so the independent editor keeps focus.
            if (active?.itemID === target.id && active.navigate) {
                await active.navigate(target.location);
            } else {
                const existing = Zotero.Reader._readers.find(r =>
                    !r._isTabClosed && r._window === win && r.itemID === target.id);
                if (existing?.navigate && existing.tabID) {
                    win.Zotero_Tabs.select(existing.tabID, true, {skipFocus: true});
                    await existing.navigate(target.location);
                } else {
                    const opened = await Zotero.Reader.open(target.id, target.location, {window: win, openInBackground: true});
                    if (opened?.tabID) win.Zotero_Tabs.select(opened.tabID, true, {skipFocus: true});
                }
            }
            previous = origin;
            if (Cu.isDeadWrapper(child) || child.closed) return;
            if (!returning && dirty) flush();
        } catch (error) {
            if (!Cu.isDeadWrapper(child) && !child.closed) status(tr('定位失败，请检查文献是否可用'), true);
            Zotero.logError(error);
        } finally {
            jumping = false;
            if (!Cu.isDeadWrapper(child) && !child.closed) {
                back.disabled = !!previous;
                forward.disabled = !previous;
                child.focus();
                editor.focus();
            }
        }
    }
    for (const button of [back, forward]) {
        button.addEventListener('mousedown', event => event.preventDefault());
        button.onclick = () => jump(button === forward);
    }

    // CodeMirror owns the draft. Only read the full text and notify Zotero at a
    // save boundary. 'last' is the last value accepted by the reader, not the draft.
    const saveButton = byId('save');
    let last = annotation.comment || '', dirty = false, closing = null, addingTag = false;
    let confirmation, pendingMarkdown, confirmTiming, removed = false;
    // An annotation that was just drawn may not be in the library yet.
    let stored = Boolean(lookup());
    const schedule = draftSchedule(child, flush, () => {
        dirty = true;
        saveButton.disabled = false;
        status(tr('待保存'));
        child.clearTimeout(confirmation);
    });
    function cancelTimers() {
        schedule.cancel();
        child.clearTimeout(confirmation);
    }
    function checkSaved() {
        const item = lookup();
        if (editor.text() !== last || !item || item.deleted || !sameComment(item.annotationComment, last) ||
            item.hasChanged() || (pendingMarkdown !== undefined && itemMarkdownOn(item) !== pendingMarkdown) ||
            (addingTag && !item.hasTag(noteTag))) return false;
        cancelTimers();
        stored = true;
        pendingMarkdown = undefined;
        addingTag = dirty = false;
        saveButton.disabled = true;
        byId('closeWarning').hidden = true;
        confirmTiming?.('saveConfirmed');
        confirmTiming = null;
        status(tr('已保存'));
        return true;
    }
    function verify(attempt = 0) {
        if (!dirty || checkSaved()) return;
        if (attempt >= 8) {
            confirmTiming?.('saveTimeout');
            confirmTiming = null;
            status(tr('尚未确认保存，请点击保存重试'), true);
            return;
        }
        confirmation = child.setTimeout(() => verify(attempt + 1), Math.min(100 * (attempt + 1), 800));
    }
    function flush(nextMode) {
        if (!dirty && nextMode === undefined) return;
        cancelTimers();
        const timing = probe?.begin?.();
        confirmTiming = timing;
        try {
            const original = current();
            if (!original || original.readOnly || reader._internalReader._annotationManager._readOnly || !sameComment(original.comment, last)) {
                throw new Error('Reader closed or comment changed elsewhere');
            }
            const text = editor.text();
            const fields = {};
            if (text !== last) fields.comment = text;
            if (nextMode !== undefined) {
                fields.tags = markdownTags(original.tags, text, nextMode);
            }
            // Mark notes for filtering once they are written here, not when just opened.
            if (original.type === 'note' && (nextMode ?? (markdown && 'comment' in fields)) &&
                !original.tags?.some(t => t.name === noteTag)) {
                fields.tags ??= Array.from(original.tags || [], tag => ({...tag}));
                fields.tags.push({name: noteTag});
            }
            if (Object.keys(fields).length) change(fields);
            last = text;
            if (fields.tags) {
                dirty = true;
                saveButton.disabled = false;
                pendingMarkdown = nextMode;
                addingTag = fields.tags.some(t => t.name === noteTag);
                showMode(nextMode ?? markdown, fields.tags);
            }
        } catch (error) {
            timing?.('saveError');
            confirmTiming = null;
            status(tr(removed ? '原批注已删除，请复制未保存的内容' : '未保存，请定位到原批注重试或复制内容'), true);
            Zotero.logError(error);
            return;
        }
        status(tr('保存中…'));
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
        timing?.('saveSubmit');
        verify();
    }
    const tags = Array.from(annotation.tags || [], tag => ({...tag}));
    const toggle = byId('markdown');
    let markdown = markdownOn(tags, last);
    const probe = hooks.diagnostics?.(child, byId('editor'), () =>
        !markdown ? 'plain' : source ? 'source' : 'live');
    const numbers = byId('lineNumbers');
    let showNumbers = Services.prefs.getBoolPref(lineNumbersKey, true);
    const editor = hooks.mount(doc, byId('editor'), last, schedule.changed, !markdown, probe, showNumbers);
    // Keep the quote aligned while the number column appears, disappears or gains digits.
    const content = byId('editor').querySelector('.cm-content');
    new child.ResizeObserver(() => {
        const width = byId('editor').querySelector('.cm-gutters')?.getBoundingClientRect().width;
        if (width) quote.style.setProperty('--gutter', width + 'px');
        else quote.style.removeProperty('--gutter');
    }).observe(content, {box: 'border-box'});
    function updateNumberButton() {
        numbers.setAttribute('aria-pressed', String(showNumbers));
        numbers.title = tr(showNumbers ? '隐藏行号' : '显示行号');
    }
    updateNumberButton();
    numbers.addEventListener('mousedown', event => event.preventDefault());
    numbers.onclick = () => {
        editor.setLineNumbers(!showNumbers);
        showNumbers = !showNumbers;
        updateNumberButton();
        Services.prefs.setBoolPref(lineNumbersKey, showNumbers);
        editor.focus();
    };
    const completion = byId('completion'), hint = byId('hint');
    const completionOn = () => Services.prefs.getBoolPref(completionKey, false);
    let composing = false, switchLater = false, hintTimer;
    function showCompletion() {
        const enabled = completionOn();
        completion.setAttribute('aria-pressed', String(enabled));
        completion.title = tr(enabled ? '关闭公式补全' : '开启公式补全') + ' (Ctrl / ⌘ + Shift + M)\n' +
            tr('对所有 Markdown 编辑器生效');
    }
    function switchCompletion() {
        // Changing the editor's extensions would interrupt an input method.
        if (composing) {
            switchLater = !switchLater;
            return;
        }
        const enabled = !completionOn();
        Services.prefs.setBoolPref(completionKey, enabled);
        hint.textContent = tr(enabled ? '公式补全已开启，对所有 Markdown 编辑器生效' : '公式补全已关闭，对所有 Markdown 编辑器生效');
        hint.title = hint.textContent;
        child.clearTimeout(hintTimer);
        hintTimer = child.setTimeout(() => { hint.textContent = ''; }, 4000);
    }
    showCompletion();
    Services.prefs.addObserver(completionKey, showCompletion);
    child.addEventListener('unload', () => Services.prefs.removeObserver(completionKey, showCompletion), {once: true});
    child.addEventListener('compositionstart', () => { composing = true; }, true);
    child.addEventListener('compositionend', () => {
        composing = false;
        if (!switchLater) return;
        switchLater = false;
        // The editor reads the final text right after this event.
        child.setTimeout(switchCompletion, 60);
    }, true);
    completion.addEventListener('mousedown', event => event.preventDefault());
    completion.onclick = () => {
        switchCompletion();
        editor.focus();
    };
    child.addEventListener('keydown', event => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || !event.shiftKey || event.repeat ||
            !markdown || event.isComposing || event.key.toLowerCase() !== 'm') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        switchCompletion();
    }, true);
    schedule.watch(byId('editor'));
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
    child.addEventListener('blur', schedule.auto);
    // The text may have been corrected in the PDF sidebar meanwhile.
    child.addEventListener('focus', () => { showPage(); showQuote(); });
    // Programmatic window.close() can bypass the cancellable close event.
    child.addEventListener('unload', () => {
        if (dirty && schedule.pending()) flush();
        cancelTimers();
    }, {capture: true, once: true});
    const sourceButton = byId('source');
    function showSource(enabled) {
        source = enabled;
        sourceButton.setAttribute('aria-pressed', String(source));
    }
    sourceButton.addEventListener('mousedown', event => event.preventDefault());
    sourceButton.onclick = () => {
        showSource(!source);
        editor.setSource(source);
    };
    showSource(false);
    // Closing the menu would otherwise leave focus on its button.
    byId('menu').addEventListener('toggle', event => {
        if (event.newState === 'closed') editor.focus();
    });
    saveButton.disabled = true;
    function showMode(enabled, tags) {
        if (enabled !== markdown) {
            editor.setMarkdown(enabled);
            markdown = enabled;
            showSource(false);
        }
        showQuote();
        toggle.setAttribute('aria-pressed', String(enabled));
        toggle.title = tr(enabled ? '切换到普通文本' : '启用 Markdown');
        mode.hidden = completion.hidden = !enabled;
        byId('tags').textContent = tags.some(t => t.name === noteTag) ? noteTag : '';
    }
    toggle.onclick = () => {
        flush(!markdown);
        editor.focus();
    };
    showMode(markdown, tags);
    const warning = byId('closeWarning');
    function offerDiscard() {
        closing = null;
        warning.hidden = false;
        status(tr('未确认保存'), true);
    }
    byId('keepEditing').onclick = () => {
        warning.hidden = true;
        editor.focus();
    };
    function finishClose() {
        if (hooks.panel) {
            // Already confirmed or explicitly discarded, so teardown must not save again.
            hooks.panel.save = () => {};
            hooks.panel.dispose();
        } else child.close();
    }
    byId('discard').onclick = () => {
        closing = null;
        cancelTimers();
        dirty = false; // Neither blur nor unload should resubmit the discarded draft.
        finishClose();
    };
    async function requestClose(after) {
        if (hooks.panel || after) editor.flushInput();
        const finish = () => {
            if (after && !hooks.panel) {
                child.addEventListener('unload', () => win.setTimeout(after, 0), {once: true});
                finishClose();
                return;
            }
            finishClose();
            after?.();
        };
        if (!dirty) return finish();
        // A second close request bypasses the wait, never the explicit choice.
        if (closing) return offerDiscard();
        const attempt = closing = {};
        try {
            flush();
            for (let i = 0; dirty && i < 24 && editor.text() === last; i++) {
                await Zotero.Promise.delay(150);
                if (closing !== attempt || Cu.isDeadWrapper(child) || child.closed) return;
                checkSaved();
            }
            if (!dirty) return finish();
        } catch (error) {
            Zotero.logError(error);
        } finally {
            if (closing === attempt) closing = null;
        }
        offerDiscard();
    }
    // Nothing is left to edit once the annotation is deleted. Only a draft keeps the editor open.
    function checkItem() {
        const item = lookup();
        removed = item ? Boolean(item.deleted) : stored || !current();
        if (!removed) return showPage();
        if (hooks.panel) editor.flushInput();
        cancelTimers();
        if (editor.text() !== last) return status(tr('原批注已删除，请复制未保存的内容'), true);
        dirty = false;
        closing = null;
        finishClose();
    }
    if (hooks.panel) {
        hooks.panel.save = final => {
            if (final) editor.flushInput();
            if (dirty && schedule.pending()) {
                if (final) flush(); else schedule.auto();
            }
        };
        hooks.panel.requestClose = requestClose;
        byId('closePane').hidden = byId('popOut').hidden = false;
        byId('closePane').onclick = () => requestClose();
        byId('popOut').onclick = hooks.detach;
    } else {
        child.addEventListener('close', event => {
            if (!dirty) return;
            event.preventDefault();
            return requestClose();
        });
    }
    hooks.ready(() => { showPage(); showQuote(); }, requestClose, checkItem);
    editor.focus();
}
