// Layout belongs to this editor session only. Leave Zotero's own transform untouched.
const gutter = 12;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function bounds(pane, rect, dx, dy, resize) {
    const right = pane.width - gutter, bottom = pane.height - gutter;
    const width = Math.min(rect.width, right - gutter);
    const height = Math.min(rect.height, bottom - gutter);
    const x = clamp(rect.x + (resize ? 0 : dx), gutter, right - width);
    const y = clamp(rect.y + (resize ? 0 : dy), gutter, bottom - height);
    return {
        x, y,
        width: resize ? clamp(width + dx, 280, right - x) : width,
        height: resize ? clamp(height + dy, 155, bottom - y) : height
    };
}

export function layout(host, popup) {
    const pane = popup.parentElement, doc = host.ownerDocument;
    const keys = ['--md-left', '--md-top', '--md-transform', '--md-edit-width', '--md-edit-height'];
    let custom = false, finishDrag;
    function reset() {
        custom = false;
        for (const prop of keys) popup.style.removeProperty(prop);
    }
    function measure() {
        const area = pane.getBoundingClientRect(), box = popup.getBoundingClientRect();
        return {
            area, chrome: box.height - host.offsetHeight,
            rect: {x: box.left - area.left, y: box.top - area.top, width: box.width, height: box.height}
        };
    }
    function apply({area, rect, chrome}, dx, dy, resize) {
        const box = bounds(area, rect, dx, dy, resize);
        custom = true;
        popup.style.setProperty('--md-transform', 'none');
        popup.style.setProperty('--md-left', box.x + 'px');
        popup.style.setProperty('--md-top', box.y + 'px');
        if (resize) {
            popup.style.setProperty('--md-edit-width', box.width + 'px');
            popup.style.setProperty('--md-edit-height', Math.max(48, box.height - chrome) + 'px');
        }
    }
    function grip(resize) {
        const handle = doc.createElement('button');
        handle.type = 'button';
        handle.className = resize ? 'md-grip md-size' : 'md-grip md-drag';
        handle.title = resize ? '拖动调整宽高' : '拖动移动 · 双击恢复默认大小并居中';
        handle.setAttribute('aria-label', handle.title);
        if (resize) host.after(handle);
        else host.parentElement.querySelector('.md-tools').appendChild(handle);
        let drag;
        handle.addEventListener('pointerdown', e => {
            if (e.button !== 0 || finishDrag) return;
            e.preventDefault();
            e.stopPropagation();
            drag = {...measure(), id: e.pointerId, startX: e.clientX, startY: e.clientY};
            // Gecko may already have released a pointer when the event is delivered.
            // Document listeners also cover dragging beyond the handle in that case.
            try { handle.setPointerCapture(e.pointerId); }
            catch (err) { if (err.name !== 'NotFoundError') throw err; }
            function move(e) {
                if (e.pointerId === drag.id) {
                    apply(drag, e.clientX - drag.startX, e.clientY - drag.startY, resize);
                }
            }
            const end = ['pointerup', 'pointercancel', 'lostpointercapture'];
            function finish(e) {
                if (e && e.pointerId !== drag.id) return;
                doc.removeEventListener('pointermove', move, true);
                for (const name of end) doc.removeEventListener(name, finish, true);
                doc.defaultView.removeEventListener('blur', cancel);
                finishDrag = drag = null;
            }
            function cancel() { finish(); }
            finishDrag = finish;
            doc.addEventListener('pointermove', move, true);
            for (const name of end) doc.addEventListener(name, finish, true);
            doc.defaultView.addEventListener('blur', cancel);
        });
        handle.addEventListener('click', e => e.stopPropagation());
        handle.addEventListener('dblclick', e => {
            e.stopPropagation();
            if (!resize) reset();
        });
        handle.addEventListener('keydown', e => {
            const delta = {ArrowUp: [0,-1], ArrowDown: [0,1], ArrowLeft: [-1,0], ArrowRight: [1,0]}[e.key];
            if (e.key === 'Home') reset();
            else if (delta) apply(measure(), delta[0] * 12, delta[1] * 12, resize);
            else return;
            e.stopPropagation();
            e.preventDefault();
        });
        return handle;
    }
    const move = grip(false), size = grip(true);
    return {
        fit() {
            if (custom && pane.clientWidth && pane.clientHeight) apply(measure(), 0, 0, false);
        },
        destroy() {
            finishDrag?.();
            move.remove();
            size.remove();
            reset();
        }
    };
}
