// The Zotero 11 tab is a flex row. Leave the native reader browser in place.
function createSplit(reader) {
    const parent = reader._iframe.parentElement;
    const doc = parent.ownerDocument;
    const pref = 'extensions.zotero.mdAnnotations.splitPercent';
    const frame = doc.createXULElement('browser');
    frame.setAttribute('type', 'content');
    frame.setAttribute('class', 'md-split-editor');
    const grip = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
    grip.className = 'md-split-grip';
    grip.tabIndex = 0;
    grip.setAttribute('role', 'separator');
    grip.setAttribute('aria-orientation', 'vertical');
    grip.setAttribute('aria-label', tr('调整笔记宽度'));
    grip.setAttribute('aria-valuemin', '25');
    grip.setAttribute('aria-valuemax', '65');
    grip.style.cssText = 'flex:0 0 7px;cursor:col-resize;touch-action:none;user-select:none;background:color-mix(in srgb, CanvasText 14%, Canvas)';
    let percent, drag;
    function resize(value, save) {
        percent = Math.max(25, Math.min(65, Math.round(value)));
        frame.style.cssText = 'min-width:0;flex:0 0 clamp(min(300px, 48%), ' + percent + '%, calc(100% - min(340px, 50%) - 7px))';
        grip.setAttribute('aria-valuenow', percent);
        if (save) Services.prefs.setIntPref(pref, percent);
    }
    resize(Services.prefs.getIntPref(pref, 40));
    grip.onpointerdown = e => {
        if (e.button !== 0) return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        drag = {x: e.clientX, width: frame.getBoundingClientRect().width, total: parent.clientWidth};
        grip.style.background = 'AccentColor';
    };
    grip.onpointermove = e => {
        if (drag) resize(100 * (drag.width + drag.x - e.clientX) / drag.total);
    };
    grip.onlostpointercapture = () => {
        if (!drag) return;
        drag = null;
        resize(percent, true);
        grip.style.background = 'color-mix(in srgb, CanvasText 14%, Canvas)';
    };
    grip.ondblclick = () => resize(40, true);
    grip.onkeydown = e => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        resize(percent + (e.key === 'ArrowLeft' ? 2 : -2), true);
    };
    parent.append(grip, frame);
    let restore;
    return {
        frame,
        onTabClose(reader) {
            // Save before Zotero marks the reader closed and drops the annotation manager.
            const tab = win.Zotero_Tabs._getTab?.(reader.tabID)?.tab;
            if (!tab?.onClose) return;
            const original = tab.onClose;
            const panel = this;
            function closing(...args) {
                try { panel.dispose(); } catch (error) { Zotero.logError(error); }
                return original.apply(this, args);
            }
            tab.onClose = closing;
            restore = () => { if (tab.onClose === closing) tab.onClose = original; };
        },
        remove() {
            restore?.();
            grip.remove();
            frame.remove();
        }
    };
}
