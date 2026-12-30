// One recorder per standalone editor. Never accept event objects, source,
// annotation identifiers or errors as report fields.
function createDiagnostics(child, host, getMode, metadata) {
    const byId = id => child.document.getElementById(id);
    const toggle = byId('diagnose'), save = byId('exportDiagnostics');
    const info = byId('diagnosticInfo');
    const clock = () => child.performance.now();
    const limit = 20000;
    let active, report;
    const probe = {};
    function start() {
        const origin = clock(), events = [], listeners = [];
        let count = 0, frame, last, pending = [], painting = [], composing = false;
        let foreground = !child.document.hidden;
        const session = active = {};
        report = null;
        function record(type, from, to = clock(), mode = getMode()) {
            if (session !== active) return;
            events[count++ % limit] = {type, mode, at: Math.round(from - origin),
                ms: Math.max(0, Math.round((to - from) * 10) / 10)};
        }
        probe.begin = () => {
            const from = clock(), mode = getMode();
            return type => record(type, from, clock(), mode);
        };
        probe.cursor = () => {
            if (foreground && pending.length < 128)
                pending.push({from: clock(), mode: getMode(), kind: 'cursor'});
        };
        function listen(target, name, fn) {
            target.addEventListener(name, fn, true);
            listeners.push(() => target.removeEventListener(name, fn, true));
        }
        function tick() {
            if (session !== active || !foreground) return;
            const now = clock();
            if (last != null && now - last > 50) record('longFrame', last, now);
            last = now;
            for (const input of pending) {
                record(input.kind + 'Frame', input.from, now, input.mode);
                input.frame = now;
                painting.push(input);
            }
            pending.length = 0;
            if (painting.length > 128) painting.splice(0, painting.length - 128);
            frame = child.requestAnimationFrame(tick);
        }
        function focus(enabled) {
            if (enabled === foreground) return;
            foreground = enabled;
            last = null;
            pending.length = painting.length = 0;
            record(enabled ? 'focus' : 'blur', clock());
            if (enabled) frame = child.requestAnimationFrame(tick);
            else child.cancelAnimationFrame(frame);
        }
        listen(child, 'blur', e => { if (e.target === child) focus(false); });
        listen(child, 'focus', e => { if (e.target === child) focus(true); });
        listen(child.document, 'visibilitychange', () => focus(!child.document.hidden && child.document.hasFocus()));
        // CM handles Enter as a transaction, often without a native input event.
        listen(host, 'click', e => {
            if (e.button || e.detail !== 1 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
            const line = e.target.closest?.('.cm-line');
            if (!line || line.textContent || !line.querySelector('br')) return;
            const selection = child.document.getSelection();
            if (!selection?.isCollapsed) return;
            const matched = line.contains(selection.anchorNode) && host.contains(child.document.activeElement);
            record(matched ? 'blankClick' : 'blankCaretMismatch', clock());
        });
        listen(host, 'compositionstart', () => { composing = true; record('compositionStart', clock()); });
        listen(host, 'compositionend', () => { composing = false; record('compositionEnd', clock()); });
        listen(host, 'input', e => {
            if (!foreground || pending.length >= 128) return;
            pending.push({from: clock(), mode: getMode(), kind: composing || e.isComposing ? 'ime' : 'input'});
        });
        listen(child, 'MozAfterPaint', e => {
            if (!painting.length) return;
            const time = e.paintTimeStamp || clock();
            let n = 0;
            while (n < painting.length && painting[n].frame <= time) {
                const input = painting[n++];
                record(input.kind + 'Paint', input.from, time, input.mode);
            }
            if (n) painting.splice(0, n);
        });
        if (foreground) frame = child.requestAnimationFrame(tick);
        record('start', origin, origin);
        session.stop = () => {
            active = null;
            probe.begin = probe.cursor = null;
            child.cancelAnimationFrame(frame);
            listeners.forEach(remove => remove());
            const dropped = Math.max(0, count - limit), pivot = dropped ? count % limit : 0;
            report = {schema: 1, ...metadata, unit: 'ms', duration: Math.round(clock() - origin),
                dropped, events: events.slice(pivot).concat(events.slice(0, pivot))};
        };
        toggle.textContent = tr('停止诊断');
        toggle.setAttribute('aria-pressed', 'true');
        save.hidden = false;
        info.textContent = tr('记录中 · 仅本窗口');
    }
    function stop() {
        active.stop();
        toggle.textContent = tr('重新诊断');
        toggle.setAttribute('aria-pressed', 'false');
        info.textContent = tr('已停止 · %s 条', report.events.length);
    }
    toggle.onclick = () => active ? stop() : start();
    save.onclick = async () => {
        if (active) stop();
        if (!report || save.disabled) return;
        toggle.disabled = save.disabled = true;
        try {
            const exported = await exportDiagnostics(child, report);
            info.textContent = tr(exported ? '已导出' : '已取消 · 可重新导出');
        } catch {
            info.textContent = tr('导出失败，请重试');
        } finally {
            toggle.disabled = save.disabled = false;
        }
    };
    child.addEventListener('unload', () => { active?.stop(); report = null; }, {once: true});
    return probe;
}

// Only aggregate at export, outside the measured interval.
function summarizeDiagnostics(events) {
    const groups = new Map();
    for (const {mode, type, ms} of events) {
        const key = mode + '.' + type;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(ms);
    }
    const summary = {};
    for (const [key, values] of groups) {
        values.sort((a, b) => a - b);
        const count = values.length;
        const percentile = p => values[Math.ceil(p * count) - 1];
        summary[key] = {count, p50: percentile(.5), p95: percentile(.95), max: values[count - 1]};
    }
    return summary;
}

async function exportDiagnostics(child, report) {
    const picker = Cc['@mozilla.org/filepicker;1'].createInstance(Ci.nsIFilePicker);
    picker.init(child.browsingContext, tr('导出性能诊断'), Ci.nsIFilePicker.modeSave);
    picker.defaultString = 'zotero-md-performance-' + Date.now() + '.json';
    picker.defaultExtension = 'json';
    picker.appendFilter('JSON', '*.json');
    const result = await new Promise(resolve => picker.open(resolve));
    if (result !== Ci.nsIFilePicker.returnOK && result !== Ci.nsIFilePicker.returnReplace) return false;
    const path = picker.file.path;
    const data = {...report, summary: summarizeDiagnostics(report.events)};
    await IOUtils.writeUTF8(path, JSON.stringify(data), {
        tmpPath: path + '.' + Services.uuid.generateUUID() + '.tmp'
    });
    return true;
}
