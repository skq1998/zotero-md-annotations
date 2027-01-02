if (typeof Zotero === 'undefined') {
    var Zotero;
}

function logToFile(msg) {
    try {
        let Z = (typeof Zotero !== 'undefined' ? Zotero : null);
        if (Z && Z.debug) {
            Z.debug("[MD-ANNOTATIONS] " + msg);
        }
        if (typeof dump !== 'undefined') {
            dump("[MD-ANNOTATIONS] " + msg + "\n");
        }
    } catch(e) {}
}

const typstHost = 'zotero-md-annotations-typst';

const inputPref = 'extensions.zotero.mdAnnotations.mathInput';
let inputMethod;
function mathInput() {
    if (!Services.prefs.getBoolPref(inputPref, true)) return null;
    if (inputMethod) return inputMethod;
    try {
        const scope = {};
        const base = ZoteroMarkdownAnnotations.rootURI + 'lib/';
        Services.scriptloader.loadSubScript(base + 'latex-suite.js', scope);
        Services.scriptloader.loadSubScript(base + 'input-method.js', scope);
        const {advance, mathAt} = scope.LatexSuite;
        // The native adapter isn't opened until an editor enters math. No
        // editor sandbox receives ctypes handles or a command runner.
        const load = name => ChromeUtils.importESModule('resource://gre/modules/' + name + '.sys.mjs');
        const service = scope.inputService(() => scope.platformInput(Services.appinfo.OS, load),
            error => logToFile('Math input method: ' + error));
        inputMethod = {advance, mathAt, ...service};
        return inputMethod;
    } catch (error) {
        logToFile('Math input method unavailable: ' + error);
        return null;
    }
}

function mountTypst(uri) {
    const handler = Services.io.getProtocolHandler('resource').QueryInterface(Ci.nsIResProtocolHandler);
    handler.setSubstitution(typstHost, uri ? Services.io.newURI(uri + 'lib/') : null);
}

const packageDownloads = new Map();
const maxArchiveBytes = 8 * 1024 * 1024;

async function downloadPackage(file, win) {
    if (packageDownloads.has(file)) return packageDownloads.get(file);
    const controller = new win.AbortController();
    const timeout = win.setTimeout(() => controller.abort(), 20000);
    const request = (async () => {
        const response = await fetch('https://packages.typst.org/preview/' + file, {
            credentials: 'omit', redirect: 'error', cache: 'no-store', signal: controller.signal
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const reader = response.body.getReader();
        const chunks = [];
        let size = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > maxArchiveBytes) {
                await reader.cancel();
                throw new Error('Package exceeds 8 MiB');
            }
            chunks.push(value);
        }
        return new Uint8Array(await new Blob(chunks).arrayBuffer());
    })();
    packageDownloads.set(file, request);
    try {
        return await request;
    } finally {
        win.clearTimeout(timeout);
        packageDownloads.delete(file);
    }
}

async function resolvePackage(spec, win, refresh) {
    const match = /^@preview\/([a-zA-Z0-9][a-zA-Z0-9_-]{0,99}):(\d{1,10}\.\d{1,10}\.\d{1,10})$/.exec(spec);
    if (!match) throw new Error('Unsupported package name or version');
    const file = match[1] + '-' + match[2] + '.tar.gz';
    const dir = PathUtils.join(PathUtils.profileDir, 'zotero-md-annotations', 'packages', 'preview');
    const path = PathUtils.join(dir, file);
    if (!refresh && await IOUtils.exists(path)) {
        const bytes = await IOUtils.read(path, { maxBytes: maxArchiveBytes + 1 });
        if (bytes.length <= maxArchiveBytes) return { spec, bytes, cached: true };
    }
    if (!Services.prefs.getBoolPref('extensions.zotero.mdAnnotations.autoDownload', true)) {
        throw new Error('Package downloads disabled');
    }
    const bytes = await downloadPackage(file, win);
    return { spec, bytes, async save() {
        await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
        await IOUtils.write(path, bytes, { tmpPath: path + '.' + Services.uuid.generateUUID() + '.tmp' });
    }};
}

// Zotero positions popups with transform. Use a separate translate so its anchor stays intact.
function fitFormulaPopup(view) {
    const popup = view._mdPopupContainer;
    if (!popup?.parentElement || !view.isConnected || !view.clientWidth) return;
    const pane = popup.parentElement;
    const formulas = [...view.querySelectorAll('.katex-display > .katex, .md-typst img')];
    if (!formulas.length || view.style.width || view.style.height) {
        popup.classList.remove('md-auto-popup');
        for (const formula of formulas) formula.style.zoom = '';
        return;
    }

    // Measure unscaled content, including padding outside the math scroll container.
    popup.style.removeProperty('--md-visible-offset');
    popup.classList.remove('md-auto-popup');
    view.style.removeProperty('--md-height');
    for (const formula of formulas) formula.style.zoom = '';
    const original = popup.getBoundingClientRect();
    const bounds = pane.getBoundingClientRect();
    const gutter = 10;
    const sizes = formulas.map(formula => ({
        formula, width: formula.getBoundingClientRect().width,
        available: formula.parentElement.clientWidth
    }));
    const extra = Math.max(0, ...sizes.map(s => s.width - s.available + 4));
    const width = Math.min(Math.ceil(original.width + extra), bounds.width - 2 * gutter);
    if (width <= 0) return;
    popup.style.setProperty('--md-width', width + 'px');
    popup.style.setProperty('--md-offset', '0px 0px');
    popup.classList.add('md-auto-popup');
    const chrome = popup.offsetHeight - view.offsetHeight;
    view.style.setProperty('--md-height', Math.max(48, bounds.height - chrome - 2 * gutter) + 'px');
    for (const { formula, width } of sizes) {
        const available = formula.parentElement.clientWidth - 4;
        if (width > available && available > 0) formula.style.zoom = String(available / width);
    }

    const rect = popup.getBoundingClientRect();
    const center = popup.matches('.page-popup-top-center, .page-popup-bottom-center');
    const dx = center ? (original.width - rect.width) / 2 :
        popup.matches('.page-popup-left-center') ? original.width - rect.width : 0;
    const clamp = (delta, min, max) => Math.max(min, Math.min(delta, max));
    const x = clamp(dx, bounds.left + gutter - rect.left, bounds.right - gutter - rect.right);
    const y = clamp(0, bounds.top + gutter - rect.top, bounds.bottom - gutter - rect.bottom);
    popup.style.setProperty('--md-offset', x + 'px ' + y + 'px');
}

// Bound cached output and source strings by total character count per window.
function previewCache(limit) {
    const values = new Map();
    let used = 0;
    return {
        get(key) {
            const value = values.get(key);
            if (value !== undefined) {
                values.delete(key);
                values.set(key, value);
            }
            return value;
        },
        put(key, value) {
            const size = key.length + value.length;
            if (size > limit || values.has(key)) return;
            while (used + size > limit || values.size >= 128) {
                const oldest = values.keys().next().value;
                used -= oldest.length + values.get(oldest).length;
                values.delete(oldest);
            }
            values.set(key, value);
            used += size;
        }
    };
}

// Only skip text that cannot contain Markdown, linkified URLs or formulas.
function needsPreview(text) {
    return /[$\x60*_~<>#|[\]\\@&:.!\n]|^\s*[-+=]/.test(text);
}

// Each slot owns a lazy, reusable worker. Package requests never include annotation text.
function workerSlot(win, script) {
    let worker, idle, abort;
    function close() {
        win.clearTimeout(idle);
        worker?.terminate();
        worker = null;
        abort?.();
    }
    function request(data) {
        win.clearTimeout(idle);
        return new Promise((resolve, reject) => {
            worker ??= new win.Worker('resource://' + typstHost + '/' + script);
            const timer = win.setTimeout(() => fail('Compilation timed out'), 10000);
            function clear() {
                win.clearTimeout(timer);
                abort = null;
                if (worker) worker.onmessage = worker.onerror = null;
            }
            function fail(message) {
                clear();
                close();
                reject(new Error(message));
            }
            abort = () => fail('Cancelled');
            worker.onerror = e => fail(e.message);
            worker.onmessage = e => {
                clear();
                idle = win.setTimeout(close, 60000);
                resolve(e.data);
            };
            try { worker.postMessage(data); } catch (e) { fail(e.message); }
        });
    }
    return { request, close, busy: false };
}

function loadImage(win, url) {
    const img = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'img');
    return new Promise((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('SVG load failed'));
        img.src = url;
    });
}
function drawImage(win, img, width, height, fill) {
    const canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: !fill });
    if (fill) {
        context.fillStyle = fill;
        context.fillRect(0, 0, width, height);
    }
    context.drawImage(img, 0, 0, width, height);
    return { canvas, context };
}
const svgURL = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

// Tall inline formulas and packages such as wicked draw outside of the space they
// reserve. Use a wide margin, then cut it back to the usual one where it stayed empty.
const wideMargin = 60, usualMargin = 3;
async function trimMargin(svg, win) {
    const size = /\bviewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    if (!size) return svg;
    const [width, height] = [Number(size[1]), Number(size[2])];
    const w = Math.min(4000, Math.ceil(width * 2)), h = Math.min(4000, Math.ceil(height * 2));
    const { context } = drawImage(win, await loadImage(win, svgURL(svg)), w, h);
    const pixels = new Uint32Array(context.getImageData(0, 0, w, h).data.buffer);
    let left = w, right = -1, top = h, bottom = -1;
    for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
            if (!pixels[i]) continue;
            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            bottom = y;
        }
    }
    if (right < 0) return svg;
    const spare = wideMargin - usualMargin;
    const cut = space => Math.max(0, Math.min(spare, space - usualMargin));
    const x = cut(left * width / w), y = cut(top * height / h);
    const boxWidth = width - x - cut((w - 1 - right) * width / w);
    const boxHeight = height - y - cut((h - 1 - bottom) * height / h);
    return svg.replace(/<svg\b[^>]*>/, tag => tag
        .replace(/\bviewBox="[^"]*"/, `viewBox="${x} ${y} ${boxWidth} ${boxHeight}"`)
        .replace(/\bwidth="[^"]*"/, `width="${boxWidth}pt"`)
        .replace(/\bheight="[^"]*"/, `height="${boxHeight}pt"`));
}

async function compileTypst(slot, source, win, alive) {
    // Leave pages alone if the formula sets them up by itself.
    const trim = !/\bpage\(/.test(source);
    const code = trim ? `#set page(margin: ${wideMargin}pt)\n` + source : source;
    const requested = new Set();
    while (alive()) {
        const result = await slot.request(code);
        if (!result.missing) {
            if (!result.svg) throw new Error(result.error || 'Empty output');
            return svgURL(trim ? await trimMargin(result.svg, win) : result.svg);
        }
        if (!alive()) return;
        const spec = result.missing;
        if (requested.has(spec) || requested.size >= 24) throw new Error(result.error);
        requested.add(spec);
        let pkg = await resolvePackage(spec, win, false);
        if (!alive()) return;
        let reply = await slot.request({ spec, bytes: pkg.bytes });
        if (reply.invalid && pkg.cached && alive()) {
            pkg = await resolvePackage(spec, win, true);
            if (!alive()) return;
            reply = await slot.request({ spec, bytes: pkg.bytes });
        }
        if (reply.installed !== spec) throw new Error(reply.invalid || 'Unexpected package');
        await pkg.save?.();
    }
}

// One task per distinct source, with independent consumers for recycled DOM nodes.
// priority() returns 0 for explicit work, 1 for visible cards, Infinity to park, -1 to discard.
function renderPool(win, slots, compile, limit, wake) {
    const cache = previewCache(limit);
    const tasks = new Map();
    const ready = new Set();
    let disposed = false;

    function rank(task) {
        let best = Infinity;
        for (const consumer of task.consumers) {
            const priority = consumer.priority();
            if (priority < 0) task.consumers.delete(consumer);
            else best = Math.min(best, priority);
        }
        return best;
    }
    function complete(task, value, error) {
        if (disposed || tasks.get(task.source) !== task) return;
        tasks.delete(task.source);
        if (value !== undefined) cache.put(task.source, value);
        for (const consumer of task.consumers) {
            ready.add({ ...consumer, value, error });
        }
        wake(task.interactive);
    }
    function pump() {
        if (disposed) return;
        const queue = [[], []];
        for (const task of tasks.values()) {
            const priority = rank(task);
            if (!task.consumers.size) tasks.delete(task.source);
            else if (!task.running && priority < Infinity) queue[priority].push(task);
        }
        for (const slot of slots) {
            if (slot.busy) continue;
            const task = queue[0].shift() || queue[1].shift();
            if (!task) break;
            task.running = slot.busy = true;
            const alive = () => !disposed && tasks.get(task.source) === task;
            compile(slot, task.source, alive)
                .then(value => complete(task, value), e => complete(task, undefined, e.message))
                .finally(() => { slot.busy = false; if (!disposed) wake(); });
        }
    }
    return {
        submit(source, priority, apply, interactive = false) {
            if (disposed) return;
            const value = cache.get(source);
            if (value !== undefined) ready.add({ priority, apply, value });
            else {
                if (!tasks.has(source)) tasks.set(source, { source, consumers: new Set() });
                const task = tasks.get(source);
                task.interactive ||= interactive;
                task.consumers.add({ priority, apply });
            }
            wake(interactive);
        },
        pump,
        paint(priority, deadline) {
            for (const result of ready) {
                const current = result.priority();
                if (current < 0) ready.delete(result);
                if (current !== priority) continue;
                if (win.performance.now() >= deadline) return false;
                ready.delete(result);
                try { result.apply(result.value, result.error); }
                catch (e) { logToFile('Preview failed: ' + e.message); }
            }
            return true;
        },
        dispose() {
            disposed = true;
            tasks.clear();
            ready.clear();
            slots.forEach(slot => slot.close());
        }
    };
}

var ZoteroMarkdownAnnotations = {
    id: 'zotero-md-annotations@zhoas.com',
    
    windows: new Map(),

    injectIntoMainWindow(win) {
        if (!win?.document || this.windows.has(win)) return;
        try {
            const rootURI = this.rootURI;
            const ui = {logToFile};
            Services.scriptloader.loadSubScript(rootURI + 'lib/annotation-ui.js', ui);
            const text = {Zotero};
            Services.scriptloader.loadSubScript(rootURI + 'lib/strings.js', text);
            const {tr} = text;
            this.tr = tr;
            function ensureFonts(doc) {
                if (doc.katexFontsLoaded) return;
                if (!win.loadKaTeXFonts) {
                    Services.scriptloader.loadSubScript(rootURI + 'lib/katex-fonts.js', win);
                }
                win.loadKaTeXFonts(doc);
            }

            let styleCSS = `
                .my-markdown-rendered-view, .md-cm {
                    --md-link: light-dark(#2f62d0, #8ab0ff);
                    --md-rule: color-mix(in srgb, currentColor 15%, transparent);
                }
                /* The user edits the highlighted text in Zotero's own field. Show the rendered
                   copy only while that field is not editable. */
                .text .content[contenteditable="false"]:has(~ .md-quote), .text .content[contenteditable="true"] ~ .md-quote,
                .md-quote-source { display: none !important; }
                .my-markdown-rendered-view.md-quote {
                    padding: 0; min-height: 0; font: inherit; color: inherit; cursor: inherit;
                    resize: none !important; overflow-wrap: anywhere;
                }
                /* Zotero's own field reserves this space for the colored bar. */
                .preview .text .editor .my-markdown-rendered-view.md-quote { padding: 3px 8px 3px 16px; }
                annotation-row .my-markdown-rendered-view.md-quote { padding: 0 !important; }
                /* Typst images are black. Match Zotero's gray quote text. */
                :is(.text, .quote, #quote) .md-quote .md-typst img { opacity: 0.55; }
                .my-markdown-rendered-view.md-quote > :first-child { margin-top: 0; }
                .my-markdown-rendered-view.md-quote > :last-child { margin-bottom: 0; }
                .md-tools { --md-link: light-dark(#2f62d0, #8ab0ff); }
                .my-markdown-rendered-view { 
                    padding: 8px; 
                    cursor: text; 
                    min-height: 1.5em; 
                    word-wrap: break-word; 
                    overflow: auto !important;  
                    background: transparent; 
                    color: inherit; 
                    line-height: 1.5; 
                    font-size: 13px; 
                    resize: both !important; /* Allow resizing the text area itself */
                }
                /* Zotero saves the innerText of the hidden .renderer copy. Keep
                   Markdown indentation from collapsing there and in the visible field. */
                [contenteditable][data-md-rendered="true"],
                [contenteditable][data-md-rendered="true"] ~ .renderer { white-space: pre-wrap !important; }
                .my-markdown-rendered-view.md-in-sidebar { 
                    width: 100% !important; 
                    box-sizing: border-box !important; 
                }
                [contenteditable].md-in-sidebar,
                .expandable-editor.expanded .my-markdown-rendered-view.md-in-sidebar { 
                    width: 100% !important; 
                    resize: vertical !important; 
                    overflow: auto !important; 
                    box-sizing: border-box !important; 
                }
                .expandable-editor:not(.expanded) .my-markdown-rendered-view { 
                    max-height: 78px !important;
                    padding: 3px 8px;
                    /* Fade a clipped line. Shorter comments end above the gradient. */
                    mask-image: linear-gradient(#000 60px, transparent 78px);
                    overflow: hidden !important; 
                    resize: none !important; 
                }
                annotation-row .my-markdown-rendered-view, .annotation-row .my-markdown-rendered-view, .my-markdown-rendered-view.md-in-library-sidebar { 
                    padding: 4px 8px !important; 
                    overflow: visible !important; 
                    display: block !important; 
                    -webkit-line-clamp: unset !important; 
                    -webkit-box-orient: unset !important; 
                    cursor: default !important; 
                    font-size: 13px; 
                    line-height: 1.5; 
                    resize: none !important; 
                }
                /* Keep long math and tables inside the selected card without clipping its height. */
                annotation-items-pane annotation-row .body { min-width: 0; }
                annotation-items-pane .md-in-library-sidebar {
                    box-sizing: border-box;
                    max-width: 100%;
                    min-width: 0;
                    overflow-wrap: anywhere;
                    white-space: normal;
                    user-select: text;
                }
                annotation-items-pane .md-in-library-sidebar :is(h1,h2,h3,h4,h5,h6) {
                    margin: .55em 0 .25em;
                    font-size: 1.12em;
                    line-height: 1.35;
                }
                annotation-items-pane .md-in-library-sidebar > :first-child { margin-top: 0; }
                annotation-items-pane .md-in-library-sidebar :is(.katex-display,pre,table) {
                    display: block;
                    max-width: 100%;
                    overflow-x: auto;
                    padding-block: 3px;
                    overflow-wrap: normal;
                }
                annotation-items-pane .md-in-library-sidebar .md-typst img { max-width: 100%; }
                annotation-row .my-markdown-rendered-view p, .annotation-row .my-markdown-rendered-view p, .my-markdown-rendered-view.md-in-library-sidebar p { margin: 0.3em 0 !important; }
                annotation-row .my-markdown-rendered-view ol, annotation-row .my-markdown-rendered-view ul, .annotation-row .my-markdown-rendered-view ol, .annotation-row .my-markdown-rendered-view ul, .my-markdown-rendered-view.md-in-library-sidebar ol, .my-markdown-rendered-view.md-in-library-sidebar ul { margin: 0.3em 0 !important; padding-left: 14px !important; }
                .comment .editor:has(> [data-md-rendered="true"]) > .editor-toolbar { display: none !important; }
                .annotation-popup:has(.md-tools):not(.md-auto-popup) {
                    max-width: calc(100% - 20px) !important;
                    translate: var(--md-visible-offset, none);
                }
                /* A collapsed card has room for a few lines only. */
                .expandable-editor:not(.expanded) .my-markdown-rendered-view :is(h1, h2, h3, h4, h5, h6) {
                    font-size: 1em; margin: 0; padding: 0; border: 0;
                }
                .expandable-editor:not(.expanded) .my-markdown-rendered-view :is(p, ul, ol, li, blockquote, pre, table, .katex-display) {
                    margin-block: 0 !important;
                }
                .comment .expandable-editor .editor .md-cm.content.text {
                    display: block; padding: 0; color: inherit; background: var(--material-background); cursor: text;
                    min-height: 0; overflow: hidden; user-select: text; box-sizing: border-box;
                }
                .preview .md-cm .cm-editor { font-size: 13px; }
                .preview .md-cm .cm-scroller { line-height: 1.5; }
                .preview .md-cm .cm-content { padding: 8px 6px 8px 2px; }
                /* Keep Zotero's inline anchor and the user's preview size intact. */
                .annotation-popup [contenteditable].md-source-editing {
                    width: 100% !important;
                    height: clamp(140px, 52vh, 480px) !important;
                    max-height: var(--md-source-limit) !important;
                    min-height: 0 !important;
                    resize: none !important;
                    font-size: 14px !important;
                    line-height: 1.5 !important;
                    padding: 12px !important;
                    overflow-wrap: anywhere;
                }
                .annotation-popup .editor .md-cm.content.text {
                    color: inherit;
                    position: relative;
                    padding: 0;
                    display: flex; flex-direction: column;
                    max-height: min(380px, var(--md-source-limit, 380px));
                    min-width: min(200px, 100%);
                    min-height: min(72px, var(--md-source-limit, 72px));
                    max-width: 100%;
                    box-sizing: border-box;
                    resize: none !important;
                    overflow: hidden;
                    cursor: text;
                    user-select: text;
                }
                .md-cm > .md-grip {
                    position: absolute; bottom: 0; right: 0; width: 16px; height: 16px;
                    z-index: 5; cursor: nwse-resize; touch-action: none; user-select: none;
                }
                .md-cm > .md-grip::before {
                    content: ""; position: absolute; inset: 4px 0 0 4px;
                    background: repeating-linear-gradient(135deg, transparent 0 3px, currentColor 3px 4px);
                    clip-path: polygon(100% 0, 100% 100%, 0 100%); opacity: .55;
                }
                .md-cm > .md-grip:hover { opacity: 1; }
                .annotation-popup:is(.page-popup-top-center, .page-popup-bottom-center):has(.md-cm)::before,
                .annotation-popup:is(.page-popup-top-center, .page-popup-bottom-center):has(.md-cm)::after {
                    left: var(--md-arrow-x, 50%) !important;
                }
                .annotation-popup .editor .md-cm .cm-editor { height: auto; flex: 1 1 auto; min-height: 0; }
                /* A height set with the resize grip may use all the available space. */
                .annotation-popup .editor .md-cm.content.text:is([style^="height:"], [style*=" height:"]) { max-height: var(--md-source-limit); }
                .annotation-popup:has(.md-source-editing, .my-markdown-rendered-view.md-in-popup) {
                    width: min(420px, calc(100% - 20px)) !important;
                }
                .annotation-popup:has(.md-cm[style*="width:"], .my-markdown-rendered-view.md-in-popup[style*="width:"]) {
                    width: fit-content !important;
                }
                .md-cm .cm-editor { height: 100%; font-size: 14px; color: inherit; outline: none; }
                .md-cm .cm-scroller { overflow: auto; line-height: 1.6; font-family: inherit; }
                .md-cm .cm-editor .cm-gutters.cm-gutters-before {
                    background: color-mix(in srgb, CanvasText 4%, Canvas);
                    border-right: 1px solid color-mix(in srgb, currentColor 16%, transparent);
                    color: color-mix(in srgb, CanvasText 64%, Canvas);
                    user-select: none;
                }
                .md-cm .cm-editor .cm-lineNumbers .cm-gutterElement {
                    padding: 0 7px; min-width: 3ch; font: 12px/22.4px monospace;
                    font-variant-numeric: tabular-nums;
                }
                .md-cm .cm-editor .cm-gutters .cm-activeLineGutter {
                    color: CanvasText; background: color-mix(in srgb, AccentColor 19%, Canvas);
                    box-shadow: inset 2px 0 AccentColor; font-weight: bold;
                }
                .md-cm .cm-content { min-width: 0; padding: 14px 12px 14px 4px; caret-color: currentColor; }
                .md-cm .cm-md-bold, .md-cm [class*="cm-md-h"] { font-weight: bold; }
                .md-cm .cm-md-h1 { font-size: 1.55em; }
                .md-cm .cm-md-h2 { font-size: 1.3em; }
                .md-cm .cm-md-h3 { font-size: 1.15em; }
                .md-cm .cm-md-heading-marker { color: var(--md-link); font-family: monospace; }
                .md-cm .cm-md-italic { font-style: italic; }
                .md-cm .cm-md-strike { text-decoration: line-through; }
                .md-cm .cm-md-link { color: var(--md-link); text-decoration: underline; }
                .md-cm .cm-md-code { font-family: monospace; background: color-mix(in srgb, currentColor 9%, transparent); }
                .md-cm .cm-md-formula { cursor: pointer; max-width: 100%; overflow-x: auto; white-space: normal; }
                .md-cm .cm-md-formula > p { display: inline; margin: 0; }
                /* A block here would push CodeMirror's widget buffers onto blank lines of their own. */
                .md-cm .cm-md-formula .katex-display {
                    display: inline-block !important; width: 100%; box-sizing: border-box; vertical-align: top;
                    margin: 5px 0 !important; padding: 3px !important;
                }
                .md-cm .cm-md-formula img { max-width: 100%; }
                /* Icons beside Zotero's own menu button. */
                .md-tools {
                    display: flex; align-items: center; gap: 2px; margin-inline: 6px 4px;
                    font-size: 11px; line-height: 1; user-select: none;
                }
                .md-tools button {
                    display: grid; place-items: center; width: 24px; height: 20px; margin: -2px 0; padding: 0;
                    color: inherit; background: transparent; border: 0; border-radius: 5px; opacity: .65;
                }
                .md-tools button:hover { opacity: 1; background: color-mix(in srgb, currentColor 10%, transparent); }
                .md-tools button:disabled { opacity: .3; background: transparent; }
                .md-tools button[aria-pressed="true"] {
                    opacity: 1; color: var(--md-link);
                    background: color-mix(in srgb, var(--md-link) 16%, transparent);
                }
                .md-tools svg {
                    width: 16px; height: 16px; fill: none; stroke: currentColor;
                    stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; pointer-events: none;
                }
                .md-tools .md-choice svg { width: 20px; height: 20px; }
                .md-tools .md-save-state { opacity: .8; order: -1; }
                .md-tools .md-save-state:empty { display: none; }
                .md-tools .md-toggle-btn:not(.md-open-split) {
                    width: auto; min-width: 24px; padding-inline: 5px; white-space: nowrap;
                }
                .md-tools .md-mode { order: 2; }
                .md-tools .md-toggle-btn:not(.md-mode):not(.md-open-split) { order: 3; }
                .md-tools .md-open-split { order: 4; }
                .preview:not(:has(.comment .md-source-editing)) .md-tools .md-mode,
                .preview:has(> .comment .content:empty) .md-tools .md-toggle-btn:not(.md-mode):not(.md-open-split),
                .preview:not(:has(> .comment)) .md-tools,
                .preview:has(> .comment .expandable-editor:not(.expanded)) .md-tools { display: none !important; }
                .tags [data-md-switch] { display: none; }
                .tags[data-md-empty]::before { content: attr(data-md-empty); }
                .preview:has(> .comment .expandable-editor:not(.expanded)) .tags[data-md-empty] { display: none; }
                .md-in-popup .katex-display > .katex { width: max-content; margin-inline: auto; }
                .md-auto-popup { width: var(--md-width) !important; max-width: none !important; min-width: 0 !important; translate: var(--md-offset); }
                .md-auto-popup .my-markdown-rendered-view.md-in-popup { max-height: var(--md-height, 380px) !important; }
                .my-markdown-rendered-view.md-in-popup { font-size: 14px; resize: both !important; overflow: auto !important; max-height: 380px; box-sizing: border-box !important; }
                [contenteditable].md-in-popup { resize: both !important; overflow: auto !important; max-height: 380px; box-sizing: border-box !important; }
                
                .my-markdown-rendered-view h1 { font-size: 1.4em; font-weight: bold; margin: 0.6em 0 0.3em 0; border-bottom: 1px solid var(--md-rule); padding-bottom: 0.2em; }
                .my-markdown-rendered-view h2 { font-size: 1.25em; font-weight: bold; margin: 0.5em 0 0.3em 0; border-bottom: 1px solid var(--md-rule); padding-bottom: 0.2em; }
                .my-markdown-rendered-view h3 { font-size: 1.1em; font-weight: bold; margin: 0.5em 0 0.2em 0; }
                .my-markdown-rendered-view h4, .my-markdown-rendered-view h5, .my-markdown-rendered-view h6 { font-size: 1em; font-weight: bold; margin: 0.4em 0 0.2em 0; }
                .my-markdown-rendered-view hr { border: none; border-top: 1px solid var(--md-rule); margin: 0.8em 0; display: block; }
                .my-markdown-rendered-view blockquote { border-left: 3px solid color-mix(in srgb, currentColor 30%, transparent); margin: 0.4em 0; padding-left: 8px; color: color-mix(in srgb, currentColor 72%, transparent); }
                .my-markdown-rendered-view a { color: var(--md-link); }
                
                .my-markdown-rendered-view ol, .my-markdown-rendered-view ul {
                    padding-left: 18px !important;
                    margin: 0.4em 0 !important;
                }
                .my-markdown-rendered-view ol { list-style-type: decimal !important; }
                .my-markdown-rendered-view ul { list-style-type: disc !important; }
                .my-markdown-rendered-view li { margin-bottom: 0.2em !important; display: list-item !important; }
                .cell-text .katex, .tab-name .katex { line-height: 1; }
                /* These clip what leaves the line, such as the limits of a sum. */
                .cell:has(> .cell-text .katex), .cell-text:has(> .katex, > * > .katex), .tab-name:has(> .katex, > * > .katex) { padding-block: 6px; margin-block: -6px; }
                item-pane-header .md-title { flex: 1; cursor: text; overflow-wrap: anywhere; box-sizing: border-box; min-width: 0;
                    padding: var(--editable-text-padding-block) calc(var(--editable-text-padding-inline) + 1px); }
                item-pane-header .title:not(:focus-within):has(> .md-title) > editable-text {
                    position: absolute; opacity: 0; pointer-events: none; width: 1px; height: 1px; overflow: hidden; }
                item-pane-header .title:focus-within > .md-title { display: none; }
                
                /* KaTeX marks \\text with a class that the reader uses for its gray quotes. */
                .preview .katex .text { color: inherit; }
                .md-typst { overflow-x: auto; margin: 0.3em 0; }
                pre.md-typst { text-align: center; }
                .md-typst img { vertical-align: middle; max-width: none; }
                .md-typst-error { text-decoration: underline dotted; cursor: help; }
                @media (prefers-color-scheme: dark) { .md-typst img { filter: invert(1); } }
                .md-toggle-btn[hidden] { display: none !important; }
.my-markdown-rendered-view table { border-collapse: collapse !important; margin: 0.6em 0 !important; width: 100% !important; max-width: 100% !important; display: table !important; font-size: 12px; } .my-markdown-rendered-view th, .my-markdown-rendered-view td { border: 1px solid rgba(128,128,128,0.35) !important; padding: 5px 8px !important; text-align: left; } .my-markdown-rendered-view th { background: rgba(128,128,128,0.12) !important; font-weight: bold !important; } .my-markdown-rendered-view tr:nth-child(even) td { background: rgba(128,128,128,0.04); } .katex-display { display: block !important; margin: 0.6em 0 !important; text-align: center !important; overflow-x: auto !important; overflow-y: hidden !important; padding: 2px 0 !important; }
@font-face{font-family:KaTeX_AMS;font-style:normal;font-weight:400;src:url(fonts/KaTeX_AMS-Regular.woff2) format("woff2"),url(fonts/KaTeX_AMS-Regular.woff) format("woff"),url(fonts/KaTeX_AMS-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Caligraphic;font-style:normal;font-weight:700;src:url(fonts/KaTeX_Caligraphic-Bold.woff2) format("woff2"),url(fonts/KaTeX_Caligraphic-Bold.woff) format("woff"),url(fonts/KaTeX_Caligraphic-Bold.ttf) format("truetype")}@font-face{font-family:KaTeX_Caligraphic;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Caligraphic-Regular.woff2) format("woff2"),url(fonts/KaTeX_Caligraphic-Regular.woff) format("woff"),url(fonts/KaTeX_Caligraphic-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Fraktur;font-style:normal;font-weight:700;src:url(fonts/KaTeX_Fraktur-Bold.woff2) format("woff2"),url(fonts/KaTeX_Fraktur-Bold.woff) format("woff"),url(fonts/KaTeX_Fraktur-Bold.ttf) format("truetype")}@font-face{font-family:KaTeX_Fraktur;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Fraktur-Regular.woff2) format("woff2"),url(fonts/KaTeX_Fraktur-Regular.woff) format("woff"),url(fonts/KaTeX_Fraktur-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Main;font-style:normal;font-weight:700;src:url(fonts/KaTeX_Main-Bold.woff2) format("woff2"),url(fonts/KaTeX_Main-Bold.woff) format("woff"),url(fonts/KaTeX_Main-Bold.ttf) format("truetype")}@font-face{font-family:KaTeX_Main;font-style:italic;font-weight:700;src:url(fonts/KaTeX_Main-BoldItalic.woff2) format("woff2"),url(fonts/KaTeX_Main-BoldItalic.woff) format("woff"),url(fonts/KaTeX_Main-BoldItalic.ttf) format("truetype")}@font-face{font-family:KaTeX_Main;font-style:italic;font-weight:400;src:url(fonts/KaTeX_Main-Italic.woff2) format("woff2"),url(fonts/KaTeX_Main-Italic.woff) format("woff"),url(fonts/KaTeX_Main-Italic.ttf) format("truetype")}@font-face{font-family:KaTeX_Main;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Main-Regular.woff2) format("woff2"),url(fonts/KaTeX_Main-Regular.woff) format("woff"),url(fonts/KaTeX_Main-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Math;font-style:italic;font-weight:700;src:url(fonts/KaTeX_Math-BoldItalic.woff2) format("woff2"),url(fonts/KaTeX_Math-BoldItalic.woff) format("woff"),url(fonts/KaTeX_Math-BoldItalic.ttf) format("truetype")}@font-face{font-family:KaTeX_Math;font-style:italic;font-weight:400;src:url(fonts/KaTeX_Math-Italic.woff2) format("woff2"),url(fonts/KaTeX_Math-Italic.woff) format("woff"),url(fonts/KaTeX_Math-Italic.ttf) format("truetype")}@font-face{font-family:"KaTeX_SansSerif";font-style:normal;font-weight:700;src:url(fonts/KaTeX_SansSerif-Bold.woff2) format("woff2"),url(fonts/KaTeX_SansSerif-Bold.woff) format("woff"),url(fonts/KaTeX_SansSerif-Bold.ttf) format("truetype")}@font-face{font-family:"KaTeX_SansSerif";font-style:italic;font-weight:400;src:url(fonts/KaTeX_SansSerif-Italic.woff2) format("woff2"),url(fonts/KaTeX_SansSerif-Italic.woff) format("woff"),url(fonts/KaTeX_SansSerif-Italic.ttf) format("truetype")}@font-face{font-family:"KaTeX_SansSerif";font-style:normal;font-weight:400;src:url(fonts/KaTeX_SansSerif-Regular.woff2) format("woff2"),url(fonts/KaTeX_SansSerif-Regular.woff) format("woff"),url(fonts/KaTeX_SansSerif-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Script;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Script-Regular.woff2) format("woff2"),url(fonts/KaTeX_Script-Regular.woff) format("woff"),url(fonts/KaTeX_Script-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Size1;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Size1-Regular.woff2) format("woff2"),url(fonts/KaTeX_Size1-Regular.woff) format("woff"),url(fonts/KaTeX_Size1-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Size2;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Size2-Regular.woff2) format("woff2"),url(fonts/KaTeX_Size2-Regular.woff) format("woff"),url(fonts/KaTeX_Size2-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Size3;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Size3-Regular.woff2) format("woff2"),url(fonts/KaTeX_Size3-Regular.woff) format("woff"),url(fonts/KaTeX_Size3-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Size4;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Size4-Regular.woff2) format("woff2"),url(fonts/KaTeX_Size4-Regular.woff) format("woff"),url(fonts/KaTeX_Size4-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Typewriter;font-style:normal;font-weight:400;src:url(fonts/KaTeX_Typewriter-Regular.woff2) format("woff2"),url(fonts/KaTeX_Typewriter-Regular.woff) format("woff"),url(fonts/KaTeX_Typewriter-Regular.ttf) format("truetype")}.katex{text-rendering:auto;font:normal 1.21em KaTeX_Main,Times New Roman,serif;line-height:1.2;text-indent:0}.katex *{-ms-high-contrast-adjust:none!important;border-color:currentColor}.katex .katex-version:after{content:"0.16.8"}.katex .katex-mathml{clip:rect(1px,1px,1px,1px);border:0;height:1px;overflow:hidden;padding:0;position:absolute;width:1px}.katex .katex-html>.newline{display:block}.katex .base{position:relative;white-space:nowrap;width:-webkit-min-content;width:-moz-min-content;width:min-content}.katex .base,.katex .strut{display:inline-block}.katex .textbf{font-weight:700}.katex .textit{font-style:italic}.katex .textrm{font-family:KaTeX_Main}.katex .textsf{font-family:KaTeX_SansSerif}.katex .texttt{font-family:KaTeX_Typewriter}.katex .mathnormal{font-family:KaTeX_Math;font-style:italic}.katex .mathit{font-family:KaTeX_Main;font-style:italic}.katex .mathrm{font-style:normal}.katex .mathbf{font-family:KaTeX_Main;font-weight:700}.katex .boldsymbol{font-family:KaTeX_Math;font-style:italic;font-weight:700}.katex .amsrm,.katex .mathbb,.katex .textbb{font-family:KaTeX_AMS}.katex .mathcal{font-family:KaTeX_Caligraphic}.katex .mathfrak,.katex .textfrak{font-family:KaTeX_Fraktur}.katex .mathtt{font-family:KaTeX_Typewriter}.katex .mathscr,.katex .textscr{font-family:KaTeX_Script}.katex .mathsf,.katex .textsf{font-family:KaTeX_SansSerif}.katex .mathboldsf,.katex .textboldsf{font-family:KaTeX_SansSerif;font-weight:700}.katex .mathitsf,.katex .textitsf{font-family:KaTeX_SansSerif;font-style:italic}.katex .mainrm{font-family:KaTeX_Main;font-style:normal}.katex .vlist-t{border-collapse:collapse;display:inline-table;table-layout:fixed}.katex .vlist-r{display:table-row}.katex .vlist{display:table-cell;position:relative;vertical-align:bottom}.katex .vlist>span{display:block;height:0;position:relative}.katex .vlist>span>span{display:inline-block}.katex .vlist>span>.pstrut{overflow:hidden;width:0}.katex .vlist-t2{margin-right:-2px}.katex .vlist-s{display:table-cell;font-size:1px;min-width:2px;vertical-align:bottom;width:2px}.katex .vbox{align-items:baseline;display:inline-flex;flex-direction:column}.katex .hbox{width:100%}.katex .hbox,.katex .thinbox{display:inline-flex;flex-direction:row}.katex .thinbox{max-width:0;width:0}.katex .msupsub{text-align:left}.katex .mfrac>span>span{text-align:center}.katex .mfrac .frac-line{border-bottom-style:solid;display:inline-block;width:100%}.katex .hdashline,.katex .hline,.katex .mfrac .frac-line,.katex .overline .overline-line,.katex .rule,.katex .underline .underline-line{min-height:1px}.katex .mspace{display:inline-block}.katex .clap,.katex .llap,.katex .rlap{position:relative;width:0}.katex .clap>.inner,.katex .llap>.inner,.katex .rlap>.inner{position:absolute}.katex .clap>.fix,.katex .llap>.fix,.katex .rlap>.fix{display:inline-block}.katex .llap>.inner{right:0}.katex .clap>.inner,.katex .rlap>.inner{left:0}.katex .clap>.inner>span{margin-left:-50%;margin-right:50%}.katex .rule{border:0 solid;display:inline-block;position:relative}.katex .hline,.katex .overline .overline-line,.katex .underline .underline-line{border-bottom-style:solid;display:inline-block;width:100%}.katex .hdashline{border-bottom-style:dashed;display:inline-block;width:100%}.katex .sqrt>.root{margin-left:.27777778em;margin-right:-.55555556em}.katex .fontsize-ensurer.reset-size1.size1,.katex .sizing.reset-size1.size1{font-size:1em}.katex .fontsize-ensurer.reset-size1.size2,.katex .sizing.reset-size1.size2{font-size:1.2em}.katex .fontsize-ensurer.reset-size1.size3,.katex .sizing.reset-size1.size3{font-size:1.4em}.katex .fontsize-ensurer.reset-size1.size4,.katex .sizing.reset-size1.size4{font-size:1.6em}.katex .fontsize-ensurer.reset-size1.size5,.katex .sizing.reset-size1.size5{font-size:1.8em}.katex .fontsize-ensurer.reset-size1.size6,.katex .sizing.reset-size1.size6{font-size:2em}.katex .fontsize-ensurer.reset-size1.size7,.katex .sizing.reset-size1.size7{font-size:2.4em}.katex .fontsize-ensurer.reset-size1.size8,.katex .sizing.reset-size1.size8{font-size:2.88em}.katex .fontsize-ensurer.reset-size1.size9,.katex .sizing.reset-size1.size9{font-size:3.456em}.katex .fontsize-ensurer.reset-size1.size10,.katex .sizing.reset-size1.size10{font-size:4.148em}.katex .fontsize-ensurer.reset-size1.size11,.katex .sizing.reset-size1.size11{font-size:4.976em}.katex .fontsize-ensurer.reset-size2.size1,.katex .sizing.reset-size2.size1{font-size:.83333333em}.katex .fontsize-ensurer.reset-size2.size2,.katex .sizing.reset-size2.size2{font-size:1em}.katex .fontsize-ensurer.reset-size2.size3,.katex .sizing.reset-size2.size3{font-size:1.16666667em}.katex .fontsize-ensurer.reset-size2.size4,.katex .sizing.reset-size2.size4{font-size:1.33333333em}.katex .fontsize-ensurer.reset-size2.size5,.katex .sizing.reset-size2.size5{font-size:1.5em}.katex .fontsize-ensurer.reset-size2.size6,.katex .sizing.reset-size2.size6{font-size:1.66666667em}.katex .fontsize-ensurer.reset-size2.size7,.katex .sizing.reset-size2.size7{font-size:2em}.katex .fontsize-ensurer.reset-size2.size8,.katex .sizing.reset-size2.size8{font-size:2.4em}.katex .fontsize-ensurer.reset-size2.size9,.katex .sizing.reset-size2.size9{font-size:2.88em}.katex .fontsize-ensurer.reset-size2.size10,.katex .sizing.reset-size2.size10{font-size:3.45666667em}.katex .fontsize-ensurer.reset-size2.size11,.katex .sizing.reset-size2.size11{font-size:4.14666667em}.katex .fontsize-ensurer.reset-size3.size1,.katex .sizing.reset-size3.size1{font-size:.71428571em}.katex .fontsize-ensurer.reset-size3.size2,.katex .sizing.reset-size3.size2{font-size:.85714286em}.katex .fontsize-ensurer.reset-size3.size3,.katex .sizing.reset-size3.size3{font-size:1em}.katex .fontsize-ensurer.reset-size3.size4,.katex .sizing.reset-size3.size4{font-size:1.14285714em}.katex .fontsize-ensurer.reset-size3.size5,.katex .sizing.reset-size3.size5{font-size:1.28571429em}.katex .fontsize-ensurer.reset-size3.size6,.katex .sizing.reset-size3.size6{font-size:1.42857143em}.katex .fontsize-ensurer.reset-size3.size7,.katex .sizing.reset-size3.size7{font-size:1.71428571em}.katex .fontsize-ensurer.reset-size3.size8,.katex .sizing.reset-size3.size8{font-size:2.05714286em}.katex .fontsize-ensurer.reset-size3.size9,.katex .sizing.reset-size3.size9{font-size:2.46857143em}.katex .fontsize-ensurer.reset-size3.size10,.katex .sizing.reset-size3.size10{font-size:2.96285714em}.katex .fontsize-ensurer.reset-size3.size11,.katex .sizing.reset-size3.size11{font-size:3.55428571em}.katex .fontsize-ensurer.reset-size4.size1,.katex .sizing.reset-size4.size1{font-size:.625em}.katex .fontsize-ensurer.reset-size4.size2,.katex .sizing.reset-size4.size2{font-size:.75em}.katex .fontsize-ensurer.reset-size4.size3,.katex .sizing.reset-size4.size3{font-size:.875em}.katex .fontsize-ensurer.reset-size4.size4,.katex .sizing.reset-size4.size4{font-size:1em}.katex .fontsize-ensurer.reset-size4.size5,.katex .sizing.reset-size4.size5{font-size:1.125em}.katex .fontsize-ensurer.reset-size4.size6,.katex .sizing.reset-size4.size6{font-size:1.25em}.katex .fontsize-ensurer.reset-size4.size7,.katex .sizing.reset-size4.size7{font-size:1.5em}.katex .fontsize-ensurer.reset-size4.size8,.katex .sizing.reset-size4.size8{font-size:1.8em}.katex .fontsize-ensurer.reset-size4.size9,.katex .sizing.reset-size4.size9{font-size:2.16em}.katex .fontsize-ensurer.reset-size4.size10,.katex .sizing.reset-size4.size10{font-size:2.5925em}.katex .fontsize-ensurer.reset-size4.size11,.katex .sizing.reset-size4.size11{font-size:3.11em}.katex .fontsize-ensurer.reset-size5.size1,.katex .sizing.reset-size5.size1{font-size:.55555556em}.katex .fontsize-ensurer.reset-size5.size2,.katex .sizing.reset-size5.size2{font-size:.66666667em}.katex .fontsize-ensurer.reset-size5.size3,.katex .sizing.reset-size5.size3{font-size:.77777778em}.katex .fontsize-ensurer.reset-size5.size4,.katex .sizing.reset-size5.size4{font-size:.88888889em}.katex .fontsize-ensurer.reset-size5.size5,.katex .sizing.reset-size5.size5{font-size:1em}.katex .fontsize-ensurer.reset-size5.size6,.katex .sizing.reset-size5.size6{font-size:1.11111111em}.katex .fontsize-ensurer.reset-size5.size7,.katex .sizing.reset-size5.size7{font-size:1.33333333em}.katex .fontsize-ensurer.reset-size5.size8,.katex .sizing.reset-size5.size8{font-size:1.6em}.katex .fontsize-ensurer.reset-size5.size9,.katex .sizing.reset-size5.size9{font-size:1.92em}.katex .fontsize-ensurer.reset-size5.size10,.katex .sizing.reset-size5.size10{font-size:2.30444444em}.katex .fontsize-ensurer.reset-size5.size11,.katex .sizing.reset-size5.size11{font-size:2.76444444em}.katex .fontsize-ensurer.reset-size6.size1,.katex .sizing.reset-size6.size1{font-size:.5em}.katex .fontsize-ensurer.reset-size6.size2,.katex .sizing.reset-size6.size2{font-size:.6em}.katex .fontsize-ensurer.reset-size6.size3,.katex .sizing.reset-size6.size3{font-size:.7em}.katex .fontsize-ensurer.reset-size6.size4,.katex .sizing.reset-size6.size4{font-size:.8em}.katex .fontsize-ensurer.reset-size6.size5,.katex .sizing.reset-size6.size5{font-size:.9em}.katex .fontsize-ensurer.reset-size6.size6,.katex .sizing.reset-size6.size6{font-size:1em}.katex .fontsize-ensurer.reset-size6.size7,.katex .sizing.reset-size6.size7{font-size:1.2em}.katex .fontsize-ensurer.reset-size6.size8,.katex .sizing.reset-size6.size8{font-size:1.44em}.katex .fontsize-ensurer.reset-size6.size9,.katex .sizing.reset-size6.size9{font-size:1.728em}.katex .fontsize-ensurer.reset-size6.size10,.katex .sizing.reset-size6.size10{font-size:2.074em}.katex .fontsize-ensurer.reset-size6.size11,.katex .sizing.reset-size6.size11{font-size:2.488em}.katex .fontsize-ensurer.reset-size7.size1,.katex .sizing.reset-size7.size1{font-size:.41666667em}.katex .fontsize-ensurer.reset-size7.size2,.katex .sizing.reset-size7.size2{font-size:.5em}.katex .fontsize-ensurer.reset-size7.size3,.katex .sizing.reset-size7.size3{font-size:.58333333em}.katex .fontsize-ensurer.reset-size7.size4,.katex .sizing.reset-size7.size4{font-size:.66666667em}.katex .fontsize-ensurer.reset-size7.size5,.katex .sizing.reset-size7.size5{font-size:.75em}.katex .fontsize-ensurer.reset-size7.size6,.katex .sizing.reset-size7.size6{font-size:.83333333em}.katex .fontsize-ensurer.reset-size7.size7,.katex .sizing.reset-size7.size7{font-size:1em}.katex .fontsize-ensurer.reset-size7.size8,.katex .sizing.reset-size7.size8{font-size:1.2em}.katex .fontsize-ensurer.reset-size7.size9,.katex .sizing.reset-size7.size9{font-size:1.44em}.katex .fontsize-ensurer.reset-size7.size10,.katex .sizing.reset-size7.size10{font-size:1.72833333em}.katex .fontsize-ensurer.reset-size7.size11,.katex .sizing.reset-size7.size11{font-size:2.07333333em}.katex .fontsize-ensurer.reset-size8.size1,.katex .sizing.reset-size8.size1{font-size:.34722222em}.katex .fontsize-ensurer.reset-size8.size2,.katex .sizing.reset-size8.size2{font-size:.41666667em}.katex .fontsize-ensurer.reset-size8.size3,.katex .sizing.reset-size8.size3{font-size:.48611111em}.katex .fontsize-ensurer.reset-size8.size4,.katex .sizing.reset-size8.size4{font-size:.55555556em}.katex .fontsize-ensurer.reset-size8.size5,.katex .sizing.reset-size8.size5{font-size:.625em}.katex .fontsize-ensurer.reset-size8.size6,.katex .sizing.reset-size8.size6{font-size:.69444444em}.katex .fontsize-ensurer.reset-size8.size7,.katex .sizing.reset-size8.size7{font-size:.83333333em}.katex .fontsize-ensurer.reset-size8.size8,.katex .sizing.reset-size8.size8{font-size:1em}.katex .fontsize-ensurer.reset-size8.size9,.katex .sizing.reset-size8.size9{font-size:1.2em}.katex .fontsize-ensurer.reset-size8.size10,.katex .sizing.reset-size8.size10{font-size:1.44027778em}.katex .fontsize-ensurer.reset-size8.size11,.katex .sizing.reset-size8.size11{font-size:1.72777778em}.katex .fontsize-ensurer.reset-size9.size1,.katex .sizing.reset-size9.size1{font-size:.28935185em}.katex .fontsize-ensurer.reset-size9.size2,.katex .sizing.reset-size9.size2{font-size:.34722222em}.katex .fontsize-ensurer.reset-size9.size3,.katex .sizing.reset-size9.size3{font-size:.40509259em}.katex .fontsize-ensurer.reset-size9.size4,.katex .sizing.reset-size9.size4{font-size:.46296296em}.katex .fontsize-ensurer.reset-size9.size5,.katex .sizing.reset-size9.size5{font-size:.52083333em}.katex .fontsize-ensurer.reset-size9.size6,.katex .sizing.reset-size9.size6{font-size:.5787037em}.katex .fontsize-ensurer.reset-size9.size7,.katex .sizing.reset-size9.size7{font-size:.69444444em}.katex .fontsize-ensurer.reset-size9.size8,.katex .sizing.reset-size9.size8{font-size:.83333333em}.katex .fontsize-ensurer.reset-size9.size9,.katex .sizing.reset-size9.size9{font-size:1em}.katex .fontsize-ensurer.reset-size9.size10,.katex .sizing.reset-size9.size10{font-size:1.20023148em}.katex .fontsize-ensurer.reset-size9.size11,.katex .sizing.reset-size9.size11{font-size:1.43981481em}.katex .fontsize-ensurer.reset-size10.size1,.katex .sizing.reset-size10.size1{font-size:.24108004em}.katex .fontsize-ensurer.reset-size10.size2,.katex .sizing.reset-size10.size2{font-size:.28929605em}.katex .fontsize-ensurer.reset-size10.size3,.katex .sizing.reset-size10.size3{font-size:.33751205em}.katex .fontsize-ensurer.reset-size10.size4,.katex .sizing.reset-size10.size4{font-size:.38572806em}.katex .fontsize-ensurer.reset-size10.size5,.katex .sizing.reset-size10.size5{font-size:.43394407em}.katex .fontsize-ensurer.reset-size10.size6,.katex .sizing.reset-size10.size6{font-size:.48216008em}.katex .fontsize-ensurer.reset-size10.size7,.katex .sizing.reset-size10.size7{font-size:.57859209em}.katex .fontsize-ensurer.reset-size10.size8,.katex .sizing.reset-size10.size8{font-size:.69431051em}.katex .fontsize-ensurer.reset-size10.size9,.katex .sizing.reset-size10.size9{font-size:.83317261em}.katex .fontsize-ensurer.reset-size10.size10,.katex .sizing.reset-size10.size10{font-size:1em}.katex .fontsize-ensurer.reset-size10.size11,.katex .sizing.reset-size10.size11{font-size:1.19961427em}.katex .fontsize-ensurer.reset-size11.size1,.katex .sizing.reset-size11.size1{font-size:.20096463em}.katex .fontsize-ensurer.reset-size11.size2,.katex .sizing.reset-size11.size2{font-size:.24115756em}.katex .fontsize-ensurer.reset-size11.size3,.katex .sizing.reset-size11.size3{font-size:.28135048em}.katex .fontsize-ensurer.reset-size11.size4,.katex .sizing.reset-size11.size4{font-size:.32154341em}.katex .fontsize-ensurer.reset-size11.size5,.katex .sizing.reset-size11.size5{font-size:.36173633em}.katex .fontsize-ensurer.reset-size11.size6,.katex .sizing.reset-size11.size6{font-size:.40192926em}.katex .fontsize-ensurer.reset-size11.size7,.katex .sizing.reset-size11.size7{font-size:.48231511em}.katex .fontsize-ensurer.reset-size11.size8,.katex .sizing.reset-size11.size8{font-size:.57877814em}.katex .fontsize-ensurer.reset-size11.size9,.katex .sizing.reset-size11.size9{font-size:.69453376em}.katex .fontsize-ensurer.reset-size11.size10,.katex .sizing.reset-size11.size10{font-size:.83360129em}.katex .fontsize-ensurer.reset-size11.size11,.katex .sizing.reset-size11.size11{font-size:1em}.katex .delimsizing.size1{font-family:KaTeX_Size1}.katex .delimsizing.size2{font-family:KaTeX_Size2}.katex .delimsizing.size3{font-family:KaTeX_Size3}.katex .delimsizing.size4{font-family:KaTeX_Size4}.katex .delimsizing.mult .delim-size1>span{font-family:KaTeX_Size1}.katex .delimsizing.mult .delim-size4>span{font-family:KaTeX_Size4}.katex .nulldelimiter{display:inline-block;width:.12em}.katex .delimcenter,.katex .op-symbol{position:relative}.katex .op-symbol.small-op{font-family:KaTeX_Size1}.katex .op-symbol.large-op{font-family:KaTeX_Size2}.katex .accent>.vlist-t,.katex .op-limits>.vlist-t{text-align:center}.katex .accent .accent-body{position:relative}.katex .accent .accent-body:not(.accent-full){width:0}.katex .overlay{display:block}.katex .mtable .vertical-separator{display:inline-block;min-width:1px}.katex .mtable .arraycolsep{display:inline-block}.katex .mtable .col-align-c>.vlist-t{text-align:center}.katex .mtable .col-align-l>.vlist-t{text-align:left}.katex .mtable .col-align-r>.vlist-t{text-align:right}.katex .svg-align{text-align:left}.katex svg{fill:currentColor;stroke:currentColor;fill-rule:nonzero;fill-opacity:1;stroke-width:1;stroke-linecap:butt;stroke-linejoin:miter;stroke-miterlimit:4;stroke-dasharray:none;stroke-dashoffset:0;stroke-opacity:1;display:block;height:inherit;position:absolute;width:100%}.katex svg path{stroke:none}.katex img{border-style:none;max-height:none;max-width:none;min-height:0;min-width:0}.katex .stretchy{display:block;overflow:hidden;position:relative;width:100%}.katex .stretchy:after,.katex .stretchy:before{content:""}.katex .hide-tail{overflow:hidden;position:relative;width:100%}.katex .halfarrow-left{left:0;overflow:hidden;position:absolute;width:50.2%}.katex .halfarrow-right{overflow:hidden;position:absolute;right:0;width:50.2%}.katex .brace-left{left:0;overflow:hidden;position:absolute;width:25.1%}.katex .brace-center{left:25%;overflow:hidden;position:absolute;width:50%}.katex .brace-right{overflow:hidden;position:absolute;right:0;width:25.1%}.katex .x-arrow-pad{padding:0 .5em}.katex .cd-arrow-pad{padding:0 .55556em 0 .27778em}.katex .mover,.katex .munder,.katex .x-arrow{text-align:center}.katex .boxpad{padding:0 .3em}.katex .fbox,.katex .fcolorbox{border:.04em solid;box-sizing:border-box}.katex .cancel-pad{padding:0 .2em}.katex .cancel-lap{margin-left:-.2em;margin-right:-.2em}.katex .sout{border-bottom-style:solid;border-bottom-width:.08em}.katex .angl{border-right:.049em solid;border-top:.049em solid;box-sizing:border-box;margin-right:.03889em}.katex .anglpad{padding:0 .03889em}.katex .eqn-num:before{content:"(" counter(katexEqnNo) ")";counter-increment:katexEqnNo}.katex .mml-eqn-num:before{content:"(" counter(mmlEqnNo) ")";counter-increment:mmlEqnNo}.katex .mtr-glue{width:50%}.katex .cd-vert-arrow{display:inline-block;position:relative}.katex .cd-label-left{display:inline-block;position:absolute;right:calc(50% + .3em);text-align:left}.katex .cd-label-right{display:inline-block;left:calc(50% + .3em);position:absolute;text-align:right}.katex-display{display:block;margin:1em 0;text-align:center}.katex-display>.katex{display:block;text-align:center;white-space:nowrap}.katex-display>.katex>.katex-html{display:block;position:relative}.katex-display>.katex>.katex-html>.tag{position:absolute;right:0}.katex-display.leqno>.katex>.katex-html>.tag{left:0;right:auto}.katex-display.fleqn>.katex{padding-left:2em;text-align:left}body{counter-reset:katexEqnNo mmlEqnNo}

            `;

            function logToFile(msg) {
                try {
                    if (typeof dump === 'function') dump("[zotero-md-annotations] " + msg + "\n");
                } catch(e) {}
            }

            function createHTML(doc, tag) {
                if (doc && doc.contentType === 'text/html') {
                    return doc.createElement(tag);
                }
                return (doc || win.document).createElementNS('http://www.w3.org/1999/xhtml', tag);
            }

            function setSafeHTML(elem, html, doc, win) {
                if (!elem) return;
                try {
                    let ownerDoc = doc || elem.ownerDocument || (win ? win.document : null);
                    let defaultWin = (ownerDoc && ownerDoc.defaultView) || win || (typeof window !== 'undefined' ? window : null);

                    if (ownerDoc && ownerDoc.contentType === 'text/html') {
                        elem.innerHTML = html;
                        return;
                    }

                    if (defaultWin && defaultWin.DOMParser) {
                        let parser = defaultWin.__mdDOMParser || (defaultWin.__mdDOMParser = new defaultWin.DOMParser());
                        let parsed = parser.parseFromString(html, 'text/html');
                        if (parsed && parsed.body) {
                            let imported = ownerDoc ? ownerDoc.importNode(parsed.body, true) : parsed.body;
                            elem.replaceChildren(...imported.childNodes);
                            return;
                        }
                    }

                    elem.innerHTML = html;
                } catch(e) {
                    logToFile("setSafeHTML error: " + e.message);
                    try {
                        elem.innerHTML = html;
                    } catch(e2) {
                        logToFile("fallback innerHTML error: " + e2.message);
                    }
                }
            }

            let injectStyle = (doc) => {
                if (!doc || doc._mdStyleInjected) return;
                if (doc.getElementById && doc.getElementById('md-annotations-style')) {
                    doc._mdStyleInjected = true;
                    return;
                }
                
                try {
                    // Inject our custom styles
                    let style = createHTML(doc, 'style');
                    style.id = 'md-annotations-style';
                    style.textContent = styleCSS;
                    if (doc.head) doc.head.appendChild(style);
                    else if (doc.documentElement) doc.documentElement.appendChild(style);
                    
                    doc._mdStyleInjected = true;
                } catch(e) {
                    logToFile("injectStyle error: " + e.message);
                }
            };

            function decodeRichComment(text) {
                if (!text) return '';
                let s = text.replace(/\u00a0/g, ' ');
                if (!/<[a-z][\s\S]*>/i.test(s) && !/&[a-z0-9#]+;/i.test(s)) {
                    return s;
                }
                s = s
                    .replace(/<br\s*[\/]?>/gi, '\n')
                    .replace(/<\/p>/gi, '\n\n')
                    .replace(/<p(?:\s[^>]*)?>/gi, '')
                    .replace(/<\/div>/gi, '\n')
                    .replace(/<div(?:\s[^>]*)?>/gi, '')
                    .replace(/&nbsp;/gi, ' ')
                    .replace(/&lt;/gi, '<')
                    .replace(/&gt;/gi, '>')
                    .replace(/&amp;/gi, '&')
                    .replace(/&quot;/gi, '"')
                    .replace(/&#39;/gi, "'")
                    .replace(/\r\n/g, '\n')
                    .replace(/\r/g, '\n');
                s = s.replace(/<\/?(?:b|i|u|strong|em|sub|sup|span|s)(?:\s[^>]*)?>/gi, '');
                return s;
            }

            function renderSidebarRow(node, row, doc) {
                try {
                    let anno = row ? row.annotation : null;
                    if (!anno && row && row.getAttribute) {
                        let id = row.getAttribute('annotation-id');
                        let Z = win.Zotero || (typeof Zotero !== 'undefined' ? Zotero : null);
                        if (Z && Z.Items && id) {
                            anno = Z.Items.get(parseInt(id, 10)) || Z.Items.get(id);
                        }
                    }

                    let rawSource = (anno && typeof anno.annotationComment === 'string' && anno.annotationComment.trim() !== '')
                        ? anno.annotationComment
                        : (node.value !== undefined ? node.value : (node.innerText || node.textContent || ''));

                    let rDiv = node.parentNode ? node.parentNode.querySelector(':scope > .my-markdown-rendered-view') : node.nextElementSibling;

                    if (!(anno?.getTags && ui.itemMarkdownOn(anno)) || !needsPreview(rawSource)) {
                        revisions.delete(row);
                        if (rDiv?.classList.contains('my-markdown-rendered-view')) rDiv.remove();
                        node.style.display = '';
                        delete node.dataset.mdRendered;
                        return;
                    }
                    if (node.dataset.mdRendered === 'true' && rDiv && rDiv.classList.contains('my-markdown-rendered-view')) {
                        if (rDiv.dataset.lastRawSource === rawSource) {
                            return; // Fast bail-out: 0 regex, 0 DOM manipulation!
                        }

                        let rawText = decodeRichComment(rawSource);
                        rDiv.dataset.lastRawSource = rawSource;
                        rDiv.dataset.lastRawText = rawText;

                        if (!rawText || rawText.trim() === '') {
                            rDiv.style.display = 'none';
                            node.style.display = '';
                        } else {
                            try {
                                renderInto(rDiv, rawText, row);
                                node.style.display = 'none';
                                rDiv.style.display = 'block';
                            } catch(err) {
                                node.style.display = '';
                                rDiv.style.display = 'none';
                            }
                        }
                        return;
                    }

                    if (rDiv && rDiv.classList.contains('my-markdown-rendered-view')) {
                        rDiv.remove();
                    }

                    let rawText = decodeRichComment(rawSource);
                    if (!rawText || rawText.trim() === '') {
                        return;
                    }

                    let renderedDiv = createHTML(doc, 'div');
                    renderedDiv.className = 'my-markdown-rendered-view md-in-library-sidebar';

                    try {
                        renderInto(renderedDiv, rawText, row);
                        node.style.display = 'none';
                        renderedDiv.style.display = 'block';
                    } catch(err) {
                        node.style.display = '';
                        renderedDiv.style.display = 'none';
                    }

                    renderedDiv.dataset.lastRawSource = rawSource;
                    renderedDiv.dataset.lastRawText = rawText;
                    node.dataset.mdRendered = 'true';

                    if (node.parentNode) {
                        node.parentNode.insertBefore(renderedDiv, node.nextSibling);
                    }
                } catch(e) {
                    logToFile("renderSidebarRow error: " + e.message);
                }
            }

            const quoteSelector = '.preview .text .content[contenteditable]';
            function quoteView(doc, source) {
                const view = createHTML(doc, 'div');
                view.className = 'my-markdown-rendered-view md-quote';
                view.dataset.source = source;
                return view;
            }
            function renderQuote(node) {
                const old = node.parentNode.querySelector(':scope > .md-quote');
                // Leave the old copy hidden by CSS until editing ends.
                if (node.getAttribute('contenteditable') === 'true') return;
                const doc = node.ownerDocument;
                const reader = Zotero.Reader._readers.find(r => r._iframe?.contentDocument === doc);
                const annotation = reader?._internalReader?._annotationManager?._getAnnotationByID(node.id);
                // Refresh the matching editor even when the sidebar retains focus.
                if (annotation) quoteRefresh.get(reader.itemID + ':' + node.id)?.();
                // A typed formula is enough. The MD switch only concerns the comment.
                const source = annotation ? ui.quoteMarkdown(annotation.text) : '';
                if (old?.dataset.source === source) return;
                old?.remove();
                revisions.delete(node);
                if (!source) return;
                const view = quoteView(doc, source);
                view.title = tr('双击可修改原文，公式写成 $…$');
                node.parentNode.appendChild(view);
                renderInto(view, source, node);
            }
            function renderRowQuote(row, doc) {
                const quote = row.querySelector('.quote');
                if (!quote) return;
                const annotation = row.annotation;
                const old = quote.querySelector(':scope > .md-quote');
                const source = annotation?.isAnnotation?.() ? ui.quoteMarkdown(annotation.annotationText) : '';
                if (old?.dataset.source === source || (!old && !source)) return;
                revisions.delete(quote);
                old?.remove();
                let original = quote.querySelector(':scope > .md-quote-source');
                if (!source) return original?.replaceWith(...original.childNodes);
                if (!original) {
                    original = createHTML(doc, 'span');
                    original.className = 'md-quote-source';
                    original.append(...quote.childNodes);
                    quote.appendChild(original);
                }
                const view = quoteView(doc, source);
                quote.appendChild(view);
                renderInto(view, source, quote);
            }

            function getNodeRawText(node) {
                if (!node) return '';
                if (node.value !== undefined) return node.value;
                if (!node.childElementCount) return node.textContent || '';
                if (node.style.display !== 'none') {
                    return node.innerText || node.textContent || '';
                }
                let html = node.innerHTML;
                if (!html) return node.textContent || '';
                let doc = node.ownerDocument || win.document;
                let temp = doc.createElement('div');
                temp.innerHTML = html;
                temp.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
                temp.querySelectorAll('p, div').forEach(b => b.prepend('\n'));
                let text = temp.textContent || '';
                return text.replace(/^\n/, '');
            }

            const parallel = win.navigator.hardwareConcurrency >= 6 ? 2 : 1;
            const markdown = renderPool(win,
                Array.from({ length: parallel }, () => workerSlot(win, 'markdown-worker.js')),
                async (slot, source) => {
                    const text = source.slice(source.indexOf('\0') + 1);
                    const { html, error } = await slot.request(text === source ? text : {text, macros});
                    if (error) throw new Error(error);
                    return html;
                }, 1024 * 1024, wake);
            const typst = renderPool(win, [workerSlot(win, 'typst/worker.js')],
                (slot, text, alive) => compileTypst(slot, text, win, alive), 2 * 1024 * 1024, wake);

            // The number tells results for earlier commands apart in the cache.
            let macros = mathMacros(), macrosRevision = 0;
            const drawn = new WeakMap();
            function updateMacros() {
                macros = mathMacros();
                macrosRevision++;
                const docs = new Set(documents.keys());
                for (const {host, editor} of live.values()) {
                    docs.add(host.ownerDocument);
                    editor.forgetFormulas();
                }
                const stale = new Set();
                for (const doc of docs) {
                    for (let node of doc.querySelectorAll('.katex, .katex-error')) {
                        while (node && !drawn.has(node)) node = node.parentElement;
                        if (node) stale.add(node);
                    }
                }
                for (const element of stale) renderInto(element, ...drawn.get(element));
                detachTitles?.redraw();
            }

            const revisions = new WeakMap();
            function renderInto(element, text, owner, explicit = false, finish) {
                const revision = {};
                revisions.set(owner, revision);
                const preview = needsPreview(text);
                element.textContent = text;
                if (!preview) return;
                drawn.set(element, [text, owner, explicit]);
                const priority = () => {
                    if (!element.isConnected || revisions.get(owner) !== revision) return -1;
                    if (pending.has(owner) || urgent.has(owner)) return Infinity;
                    return priorityFor(owner, explicit);
                };
                markdown.submit(macros && text.includes('\\') ? macrosRevision + '\0' + text : text, priority, (html, error) => {
                    if (error) { element.textContent = text; element.title = error; finish?.('formulaError'); return; }
                    if (html.includes('class="katex')) ensureFonts(element.ownerDocument);
                    // Markdown-it ends paragraphs with a newline. CodeMirror preserves
                    // whitespace, so inline widgets need just the paragraph contents.
                    if (element.matches('span.cm-md-formula')) {
                        html = html.trim().replace(/^<p>([\s\S]*)<\/p>$/, '$1');
                    }
                    setSafeHTML(element, html, element.ownerDocument, win);
                    configurePopup(element);
                    if (!html.includes('md-typst')) { finish?.('latex'); return; }
                    for (const node of element.querySelectorAll('.md-typst')) {
                        const source = node.textContent;
                        const code = node.localName === 'code' ? '$' + source + '$' : source;
                        typst.submit(code, priority, (url, failure) => {
                            if (failure) {
                                finish?.('formulaError');
                                node.title = 'Typst: ' + failure;
                                node.classList.add('md-typst-error');
                                return;
                            }
                            // The SVG stays inside an inert image in the preview.
                            const img = createHTML(node.ownerDocument, 'img');
                            img.alt = source;
                            img.onerror = () => { finish?.('formulaError'); node.title = 'Typst: SVG load failed'; };
                            img.onload = () => {
                                if (disposed || priority() < 0 || !node.isConnected) return;
                                node.replaceChildren(img);
                                finish?.('typst');
                                const view = node.closest('.md-in-popup');
                                if (view) fitFormulaPopup(view);
                            };
                            img.src = url;
                        }, explicit);
                    }
                }, explicit);
            }
            // Only a mounted editor holds a view. The document owns its CodeMirror sandbox.
            const live = new Map();
            // One lazy rule set per main window. Neither preferences nor the
            // loader run on input. Plain editors never mount the CM extensions.
            const completionPref = 'extensions.zotero.mdAnnotations.completion.';
            let suite;
            function loadCompletionRules() {
                const scope = {};
                for (const file of ['default-rules.js', 'latex-suite.js'])
                    Services.scriptloader.loadSubScript(rootURI + 'lib/' + file, scope);
                const rules = scope.LatexSuite.readSettings(Services.prefs.getStringPref(completionPref + 'rules', '{}'));
                scope.LatexSuite.customize(rules);
                return scope.LatexSuite;
            }
            function completionRules() {
                if (suite !== undefined) return suite;
                suite = null;
                if (!Services.prefs.getBoolPref(completionPref + 'enabled', false)) return null;
                try {
                    suite = loadCompletionRules();
                } catch (error) {
                    logToFile('Math completion disabled: ' + error);
                }
                return suite;
            }
            function completionReference() {
                try {
                    const active = completionRules();
                    return {enabled: !!active, ...(active || loadCompletionRules()).reference()};
                } catch {
                    return {enabled: false, latex: [], typst: []};
                }
            }
            function updateCompletion() {
                suite = undefined;
                for (const {editor} of live.values()) {
                    try { editor.setCompletion(completionRules()); }
                    catch (error) { logToFile('Math completion settings: ' + error); }
                }
            }
            function updateInputMethod() {
                for (const {editor} of live.values()) {
                    try { editor.setInputMethod(mathInput()); }
                    catch (error) { logToFile('Math input method settings: ' + error); }
                }
            }
            // Zotero's reader handles Backspace/Delete in window capture, before
            // CodeMirror's DOM listeners. Dispatch to CM exactly once, even on an
            // empty line. Leave composition keystrokes to the input method.
            function protectDelete(event) {
                if (event.key !== 'Backspace' && event.key !== 'Delete') return;
                const target = event.originalTarget || event.target;
                if (!target?.closest?.('.md-cm, .md-tools, .my-markdown-rendered-view')) return;
                event.stopImmediatePropagation();
                if (event.isComposing || event.keyCode === 229) return;
                event.preventDefault();
                for (const {host, editor} of live.values()) {
                    if (host.contains(target)) {
                        editor.deleteKey(event);
                        break;
                    }
                }
            }
            // The reader moves its focus with Tab before the editor sees the key. Look at it
            // one level up. Take it only for list indentation or a formula jump.
            function editorTab(event) {
                if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey || event.isComposing || event.keyCode === 229) return;
                const target = event.originalTarget || event.target;
                if (!target?.closest?.('.md-cm')) return;
                for (const {host, editor} of live.values()) {
                    if (host.contains(target) && editor.tabKey(event)) {
                        event.preventDefault();
                        event.stopImmediatePropagation();
                        return;
                    }
                }
            }
            function stopLive(node) {
                const state = live.get(node);
                if (!state) return;
                live.delete(node);
                state.finish?.();
                state.editor.destroy();
                state.host.remove();
            }
            function loadEditor(frame) {
                const scope = new Cu.Sandbox(Services.scriptSecurityManager.getSystemPrincipal(), {sandboxPrototype: frame,
                    sandboxName: 'Markdown annotation editor', wantXrays: true});
                scope.editorLabels = Cu.cloneInto({
                    markdown: tr('Markdown 批注'), plain: tr('批注'), edit: tr('点击编辑源码')
                }, scope);
                Services.scriptloader.loadSubScriptWithOptions(rootURI + 'lib/editor.js',
                    {target: scope, allowUnsafeURL: true});
                return scope.AnnotationEditor;
            }
            function startLive(node) {
                const doc = node.ownerDocument, frame = doc.defaultView;
                const state = documents.get(doc);
                const host = createHTML(doc, 'div');
                // An already-open tab may have registered its capture handler first.
                // Zotero 11 exempts .content inside .text even when a comment is empty.
                host.className = 'md-cm content text';
                // Carry a manually resized preview into the live/source editor.
                host.style.width = node.style.width;
                host.style.height = node.style.height;
                // Keep native rich-text shortcuts from modifying the hidden field.
                host.addEventListener('keydown', e => {
                    if (e.key !== 'Escape') e.stopPropagation();
                });
                const id = node.id;
                node.after(host);
                node.style.display = 'none';
                try {
                    state.cm ||= loadEditor(frame);
                    const reader = Zotero.Reader._readers.find(r => r._iframe?.contentDocument === doc);
                    const manager = reader?._internalReader?._annotationManager;
                    const original = manager?._getAnnotationByID(id);
                    if (!original || original.readOnly || manager._readOnly) throw new Error('Annotation unavailable');
                    // The native field can be detached or reused before the popup's
                    // mutation observer runs. Always commit to the captured key.
                    let last = original.comment || '', dirty = false;
                    const bar = toolbars.get(node);
                    const label = createHTML(doc, 'span');
                    label.className = 'md-save-state';
                    const schedule = ui.draftSchedule(win, commit, () => {
                        dirty = true;
                        label.textContent = tr('待保存');
                    });
                    function commit() {
                        if (!dirty) return true;
                        try {
                            const current = manager._getAnnotationByID(id);
                            if (!current || current.readOnly || manager._readOnly || !ui.sameComment(current.comment, last)) {
                                throw new Error('Annotation unavailable or changed elsewhere');
                            }
                            const text = editor.text();
                            if (text !== last) {
                                const update = Cu.cloneInto([{id, comment: text}], reader._iframeWindow);
                                const previous = manager._skipAnnotationSavingDebounce;
                                try {
                                    manager._skipAnnotationSavingDebounce = true;
                                    manager.updateAnnotations(update);
                                } finally {
                                    manager._skipAnnotationSavingDebounce = previous;
                                }
                                last = text;
                            }
                            dirty = false;
                            label.textContent = '';
                            return true;
                        } catch (error) {
                            label.textContent = '⚠';
                            label.title = tr('未保存，请复制正文');
                            logToFile('Popup save: ' + error.message);
                            return false;
                        }
                    }
                    // The native field turns <b>, <i>, <sub> and <sup> into elements, so its
                    // text would drop them. Edit the stored comment, like the detached window.
                    const editor = state.cm.mount(host, last, schedule.changed, (element, text) =>
                        renderInto(element, text, element, true), false, null, false, completionRules(), mathInput());
                    schedule.watch(host);
                    const flush = schedule.flush;
                    const onKey = e => {
                        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.isComposing ||
                            e.key.toLowerCase() !== 's' || !host.contains(e.target)) return;
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        flush();
                    };
                    bar?.appendChild(label);
                    host.addEventListener('focusout', e => {
                        if (!host.contains(e.relatedTarget) && !bar?.contains(e.relatedTarget)) schedule.auto();
                    });
                    frame.addEventListener('blur', schedule.auto);
                    frame.addEventListener('keydown', onKey, true);
                    live.set(node, {host, editor, id, reader, flush, comment: () => manager._getAnnotationByID(id)?.comment, keepEditor() {
                        // Compare with the reader model, not its re-serialized HTML.
                        return dirty || schedule.composing() || host.contains(doc.activeElement) ||
                            ui.sameComment(manager._getAnnotationByID(id)?.comment, last);
                    }, finish() {
                        frame.removeEventListener('blur', schedule.auto);
                        frame.removeEventListener('keydown', onKey, true);
                        label.remove();
                        if (!flush() && editor.text().trim()) {
                            const draft = editor.text();
                            win.setTimeout(() => win.prompt(tr('原批注已更改，未覆盖。请复制未保存的草稿：'), draft), 0);
                        }
                    }});
                    fitSource(node);
                    const popup = host.closest('.annotation-popup');
                    if (popup) {
                        installPopupGrip(host, popup);
                        let placed = popup.style.transform;
                        const moved = new frame.MutationObserver(() => {
                            if (placed === popup.style.transform) return;
                            placed = popup.style.transform;
                            constrainPopup(popup);
                        });
                        const sized = new frame.ResizeObserver(() => {
                            if (host.isConnected) return constrainPopup(popup);
                            sized.disconnect();
                            moved.disconnect();
                        });
                        moved.observe(popup, {attributes: true, attributeFilter: ['style']});
                        sized.observe(host);
                    }
                } catch (e) {
                    logToFile('CodeMirror: ' + e + ' ' + e.stack);
                    stopLive(node);
                    host.remove();
                    node.style.display = '';
                    node.focus();
                }
            }
            function installPopupGrip(host, popup) {
                const grip = createHTML(host.ownerDocument, 'div');
                grip.className = 'md-grip';
                host.append(grip);
                let drag;
                grip.addEventListener('pointerdown', e => {
                    if (e.button !== 0 || drag) return;
                    e.preventDefault();
                    e.stopPropagation();
                    grip.setPointerCapture(e.pointerId);
                    const rect = popup.getBoundingClientRect();
                    const pane = popup.parentElement.getBoundingClientRect();
                    const arrow = parseFloat(popup.style.getPropertyValue('--md-arrow-x')) || rect.width / 2;
                    drag = {id: e.pointerId, x: e.clientX, y: e.clientY, width: rect.width,
                        height: host.offsetHeight, maxWidth: pane.width - 20,
                        pinnedWidth: Math.max(0, rect.width - 2 * arrow),
                        leftSpace: Math.max(0, rect.left - pane.left - 10)};
                });
                grip.addEventListener('pointermove', e => {
                    if (drag?.id !== e.pointerId) return;
                    e.stopPropagation();
                    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
                    // A centered popup expands on both sides until it hits the pane edge.
                    const extra = popup.matches('.page-popup-top-center, .page-popup-bottom-center')
                        ? Math.min(dx + drag.pinnedWidth, drag.leftSpace) : 0;
                    if (dx || host.style.width) host.style.width =
                        Math.max(200, Math.min(drag.maxWidth, drag.width + dx + extra)) + 'px';
                    if (dy || host.style.height) host.style.height =
                        Math.max(72, Math.min(parseFloat(host.style.getPropertyValue('--md-source-limit')) || 380,
                            drag.height + dy)) + 'px';
                });
                grip.addEventListener('lostpointercapture', () => { drag = null; });
                grip.addEventListener('click', e => e.stopPropagation());
            }
            function fitSource(node) {
                const popup = node._mdPopupContainer;
                const host = live.get(node)?.host || node;
                if (!popup?.parentElement || !host.clientWidth) return;
                const chrome = popup.scrollHeight - host.offsetHeight;
                const available = popup.parentElement.clientHeight - chrome - 24;
                host.style.setProperty('--md-source-limit', Math.max(48, available) + 'px');
            }
            function configurePopup(element) {
                const view = element.parentElement;
                if (view?.classList.contains('md-in-popup')) {
                    view._mdFitObserver?.disconnect();
                    view._mdAnchorObserver?.disconnect();
                    if (!view.querySelector('.katex-display, .md-typst')) {
                        view._mdPopupContainer?.classList.remove('md-auto-popup');
                        return;
                    }
                    const frame = view.ownerDocument.defaultView;
                    const observer = new frame.ResizeObserver(() => {
                        if (view.isConnected) fitFormulaPopup(view);
                        else observer.disconnect();
                    });
                    view._mdFitObserver = observer;
                    observer.observe(view);
                    const popup = view._mdPopupContainer;
                    if (popup) {
                        const position = () => [popup.style.left, popup.style.top, popup.style.transform, popup.className].join('|');
                let anchor = position();
                        const moved = new frame.MutationObserver(() => {
                            if (anchor !== popup.style.transform) {
                                anchor = popup.style.transform;
                                fitFormulaPopup(view);
                            }
                        });
                        moved.observe(popup, { attributeFilter: ['style'] });
                        view._mdAnchorObserver = moved;
                    }
                    const pane = popup?.parentElement;
                    if (pane) documents.get(view.ownerDocument)?.resize.observe(pane);
                    for (const part of view.querySelectorAll('.katex-display > .katex, .md-typst')) {
                        observer.observe(part);
                    }
                }
            }

            // Observe reader chrome, never the nested PDF page/text-layer documents.
            const editorSelector = '.comment [contenteditable], [data-testid="annotation-comment"]';
            const rowSelector = 'annotation-row, [annotation-id]';
            const own = '.md-tools, .my-markdown-rendered-view, .md-toggle-btn, .md-cm';
            const documents = new Map();
            const visible = new WeakSet();
            const popups = new WeakSet();
            const selectedCards = new WeakSet();
            const urgent = new Set();
            const pending = new Set();
            function queueVisible(node) {
                if (node.ownerDocument === win.document && node.closest('annotation-items-pane')) {
                    selectedCards.add(node);
                    urgent.add(node);
                } else {
                    pending.add(node);
                }
            }
            let disposed = false;
            let syncing = Boolean(Zotero.Sync.Runner.syncInProgress);
            let frameId = null, fastTimer = null;
            function priorityFor(node, explicit = false) {
                const doc = node.ownerDocument;
                // A library card is observed as a whole, including its quote.
                if (doc === win.document && node.classList.contains('quote')) node = node.closest(rowSelector) || node;
                const state = documents.get(doc);
                if (!state && explicit && !disposed && node.isConnected && notes.size) {
                    for (const child of notes.values()) if (!Cu.isDeadWrapper(child) && !child.closed && child.document === doc) return 0;
                }
                if (!state || !node.isConnected) return -1;
                if (doc.hidden || (state.tab && win.Zotero_Tabs?.selectedID !== state.tab)) return Infinity;
                if (popups.has(node) || explicit || (selectedCards.has(node) && visible.has(node))) return 0;
                if (!visible.has(node) || syncing || state.scrolling) return Infinity;
                return 1;
            }
            function wake(interactive = false) {
                if (disposed || fastTimer !== null) return;
                // The PDF window may be in the background while a detached
                // editor is focused. Do not wait for two PDF animation frames.
                if (interactive === true) {
                    if (frameId !== null) win.cancelAnimationFrame(frameId);
                    frameId = null;
                    fastTimer = win.setTimeout(() => {
                        fastTimer = null;
                        if (!disposed) flush();
                    }, 0);
                } else if (frameId === null) frameId = win.requestAnimationFrame(flush);
            }
            // A narrow split can leave Zotero's own menu outside the pane when
            // returning to native text. Preserve the reader's transform and shift only overflow.
            function constrainPopup(popup) {
                const pane = popup?.closest('.primary-view, .secondary-view');
                if (!pane || !popup.isConnected || popup.classList.contains('md-auto-popup')) return;
                popup.style.removeProperty('--md-visible-offset');
                const frame = pane.getBoundingClientRect(), box = popup.getBoundingClientRect();
                // Zotero places a popup once. One above its annotation then has to grow upwards.
                const {transform} = popup.style;
                if (popup._mdPlaced?.transform !== transform) popup._mdPlaced = {transform, height: box.height, width: box.width};
                const lift = popup.matches('.page-popup-top-center') ? popup._mdPlaced.height - box.height : 0;
                const centered = popup.matches('.page-popup-top-center, .page-popup-bottom-center') &&
                    popup.querySelector('.md-cm');
                const shift = centered ? (popup._mdPlaced.width - box.width) / 2 : 0;
                const dx = Math.max(frame.left + 10 - box.left, Math.min(shift, frame.right - box.right - 10));
                if (centered) popup.style.setProperty('--md-arrow-x',
                    Math.max(14, Math.min(box.width - 14, popup._mdPlaced.width / 2 - dx)) + 'px');
                else popup.style.removeProperty('--md-arrow-x');
                const dy = Math.max(frame.top + 10 - box.top, Math.min(lift, frame.bottom - box.bottom - 10));
                if (dx || dy) popup.style.setProperty('--md-visible-offset', dx + 'px ' + dy + 'px');
            }
            // Zotero 11 normally repositions annotation popups on every PDF scroll.
            // Listen only to the matching PDF pane while its popup is mounted.
            function watchPopupScroll(node, state) {
                const popup = node.closest('.annotation-popup');
                if (!popup || state.popups.has(popup)) return;
                const pane = popup.closest('.primary-view, .secondary-view');
                if (!pane) return;
                const reader = Zotero.Reader._readers.find(r => r._iframe?.contentDocument === node.ownerDocument);
                const internal = reader?._internalReader;
                const view = pane.matches('.primary-view') ? internal?._activePrimaryView : internal?._activeSecondaryView;
                const container = view?._iframeWindow?.document?.getElementById('viewerContainer');
                const scrollTarget = typeof view?._onSetAnnotationPopup === 'function' ? container : null;
                let top = container?.scrollTop, left = container?.scrollLeft, closing;
                function close() {
                    if (container.scrollTop === top && container.scrollLeft === left) return;
                    top = container.scrollTop;
                    left = container.scrollLeft;
                    if (closing || !popup.isConnected || !view._annotationPopup) return;
                    const editing = popup.querySelector('.md-source-editing');
                    if (editing && live.get(editing)?.flush?.() === false) return;
                    const doc = node.ownerDocument;
                    const selection = doc.defaultView.getSelection();
                    if (!popup.contains(selection?.anchorNode)) {
                        view._onSetAnnotationPopup();
                        return;
                    }
                    // Let the reader's formatting toolbar handle selectionchange before unmount.
                    const id = view._annotationPopup.annotation?.id;
                    if (popup.contains(doc.activeElement)) doc.activeElement.blur();
                    selection.removeAllRanges();
                    closing = win.setTimeout(() => {
                        closing = null;
                        if (popup.isConnected && view._annotationPopup?.annotation?.id === id) {
                            view._onSetAnnotationPopup();
                        }
                    }, 32);
                }
                const position = () => [popup.style.left, popup.style.top, popup.style.transform, popup.className].join('|');
                let anchor = position();
                const constrain = () => constrainPopup(popup);
                const geometry = new win.ResizeObserver(constrain);
                geometry.observe(pane);
                geometry.observe(popup);
                const moved = new win.MutationObserver(() => {
                    if (position() !== anchor) {
                        anchor = position();
                        constrain();
                    }
                });
                moved.observe(popup, {attributeFilter: ['style', 'class']});
                scrollTarget?.addEventListener('scroll', close, {passive: true});
                state.popups.set(popup, () => {
                    win.clearTimeout(closing);
                    geometry.disconnect();
                    moved.disconnect();
                    popup.style.removeProperty('--md-visible-offset');
                    popup.style.removeProperty('--md-arrow-x');
                    delete popup._mdPlaced;
                    scrollTarget?.removeEventListener('scroll', close);
                    state.popups.delete(popup);
                });
            }
            function enqueue(node) {
                const state = documents.get(node.ownerDocument);
                if (!state || !node.isConnected) return;
                if (node.closest('.view-popup, .annotation-popup, [data-testid*="popup"]')) {
                    popups.add(node);
                    watchPopupScroll(node, state);
                    urgent.add(node);
                } else {
                    // Observe the stable wrapper, as the source is hidden during preview.
                    const target = node.matches(rowSelector) ? node :
                        node.closest('.comment, .text') || node.parentElement;
                    if (state.sources.get(target) !== node) {
                        state.sources.set(target, node);
                        state.intersection.observe(target);
                    }
                    if (!visible.has(node)) return;
                    queueVisible(node);
                }
                wake();
            }
            function flush() {
                frameId = null;
                const deadline = win.performance.now() + 3;
                for (const rank of [0, 1]) {
                    const queue = rank === 0 ? urgent : pending;
                    // A reused card may have both a queued DOM update and a cached
                    // result. Clear its pending flag before checking paint eligibility.
                    if (processBatch(queue, deadline)) wake();
                    if (!markdown.paint(rank, deadline) || !typst.paint(rank, deadline)) {
                        wake();
                        break;
                    }
                }
                markdown.pump();
                typst.pump();
            }
            const titleViews = new Map();
            const detachTitles = titleMath?.attach(win, () => {
                injectStyle(win.document);
                ensureFonts(win.document);
            });
            function attachTitles() {
                if (disposed) return;
                const tree = win.ZoteroPane?.itemsView;
                if (tree?._renderCell && !titleViews.has(tree)) {
                    titleViews.set(tree, ui.installNoteTitles(tree, decodeRichComment));
                }
            }
            Promise.all([Zotero.uiReadyPromise, win.ZoteroPane?.loadedPromise])
                .then(() => {
                    attachTitles();
                    if (!disposed) titleMath?.refreshTabs(win);
                }).catch(e => logToFile(e.message));
            const listener = Zotero.Notifier.registerObserver({
                notify(event, type, ids) {
                    if (type === 'tab' && event === 'select') {
                        for (const editing of live.values()) editing.flush?.();
                        for (const panel of panels.values()) panel.save();
                        win.setTimeout(attachTitles, 0);
                    }
                    if (type === 'item') {
                        if (!['delete', 'trash', 'modify'].includes(event)) return;
                        for (const check of [...itemChecks.values()]) {
                            try { check(); } catch (error) { Zotero.logError(error); }
                        }
                        return;
                    }
                    if (type === 'item-tag') {
                        const changed = new Set(ids.map(id => String(id).split('-')[0]));
                        for (const row of win.document.querySelectorAll(rowSelector)) {
                            if (changed.has(String(row.annotation?.id || row.getAttribute('annotation-id')))) enqueue(row);
                        }
                        return;
                    }
                    if (type === 'sync') {
                        if (event === 'start') syncing = true;
                        if (event === 'finish') syncing = false;
                    }
                    wake();
                }
            }, ['sync', 'tab', 'item-tag', 'item'], 'md-annotations');
            function discover(root) {
                if (!root?.isConnected || root.closest(own)) return;
                const main = root.ownerDocument === win.document;
                const selector = main ? editorSelector + ', ' + rowSelector + ', iframe, browser' : editorSelector + ', ' + quoteSelector;
                const visit = element => {
                    if (element.closest(own)) return;
                    if (main && element.matches('iframe, browser')) {
                        attachReader(element);
                    } else if (main && element.matches(rowSelector)) {
                        attachTitles();
                        if (element.querySelector('.comment, .quote')) enqueue(element);
                    } else if (!element.closest('annotation-row')) {
                        enqueue(element);
                    }
                };
                if (root.matches(selector)) visit(root);
                if (root.childElementCount) root.querySelectorAll(selector).forEach(visit);
            }
            function attachReader(frame) {
                try {
                    const doc = frame.contentDocument;
                    if (doc && (doc.URL.includes('/reader/reader.html') || doc.querySelector('.primary-view'))) watch(doc);
                } catch (e) { logToFile(e.message); }
            }
            function onLoad(event) {
                if (event.target?.URL?.startsWith('resource://zotero/reader/reader.html')) watch(event.target);
            }
            // Zotero moves a loaded reader tab between windows without reloading it.
            // The source window sees pagehide and the target pageshow: hand it over.
            function onMove(event) {
                const doc = event.target;
                if (!event.persisted || doc === win.document) return;
                if (event.type === 'pageshow') {
                    if (doc.URL?.startsWith('resource://zotero/reader/reader.html')) watch(doc);
                } else if (documents.has(doc)) {
                    for (const panel of panels.values()) {
                        if (panel.doc === doc) panel.dispose();
                    }
                    documents.get(doc).unload();
                    cleanDocument(doc);
                }
            }
            function watch(doc) {
                if (documents.has(doc) || !doc.documentElement) return;
                const main = doc === win.document;
                const frame = doc.defaultView;
                const stopNoteClicks = !main && watchAnnotationClicks(doc);
                let releaseText;
                const owner = !main && Zotero.Reader._readers.find(r => r._iframe?.contentDocument === doc);
                owner?._initPromise?.then(() => {
                    const manager = owner._internalReader?._annotationManager;
                    if (!manager || documents.get(doc) !== state) return;
                    releaseText = ui.guardTypedText(manager, readerAccess(frame));
                }).catch(e => logToFile(e.message));
                const sources = new WeakMap();
                const intersection = new frame.IntersectionObserver(entries => {
                    for (const entry of entries) {
                        const source = sources.get(entry.target);
                        if (!source) continue;
                        if (entry.isIntersecting && entry.target.isConnected) {
                            visible.add(source);
                            queueVisible(source);
                        } else {
                            visible.delete(source);
                            if (selectedCards.delete(source)) urgent.delete(source);
                            pending.delete(source);
                            if (!entry.target.isConnected) {
                                intersection.unobserve(entry.target);
                                sources.delete(entry.target);
                            }
                        }
                    }
                    wake();
                });
                let idle;
                function onScroll() {
                    state.scrolling = true;
                    win.clearTimeout(idle);
                    idle = win.setTimeout(() => { state.scrolling = false; wake(); }, 120);
                }
                const tab = main ? null : Zotero.Reader._readers.find(
                    reader => reader._iframe?.contentDocument === doc
                )?.tabID;
                function onBlur(event) {
                    const editor = event.target;
                    if (!main && editor.matches?.(quoteSelector)) enqueue(editor);
                    if (!editor.closest?.(own) && editor.matches?.(editorSelector) && !editor.dataset.mdRendered) enqueue(editor);
                }
                doc.addEventListener('focusout', onBlur);
                frame.addEventListener('keydown', protectDelete, true);
                const outer = main ? null : frame.docShell?.chromeEventHandler;
                outer?.addEventListener('keydown', editorTab, true);
                if (!main) doc.addEventListener('keydown', editCard, true);
                if (!main) doc.addEventListener('keydown', markdownKey, true);
                const state = { sources, intersection, tab, scrolling: false, popups: new Map() };
                doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
                doc.addEventListener('visibilitychange', wake);
                const observer = new win.MutationObserver(records => {
                    for (const [popup, detach] of state.popups) {
                        if (!popup.isConnected) detach();
                    }
                    for (const [node, state] of live) {
                        if (node.ownerDocument === doc && (!node.isConnected || !state.host.isConnected)) stopLive(node);
                    }
                    for (const record of records) {
                        const el = record.target.nodeType === 1 ? record.target : record.target.parentElement;
                        if (!el?.isConnected || el.closest(own)) continue;
                        // Native tag edits, undo and synced changes can leave comment text unchanged.
                        if (!main && (el.closest('button.tags') ||
                            [...record.addedNodes, ...record.removedNodes].some(n => n.matches?.('button.tags')))) {
                            const card = el.closest('.annotation-popup, .preview');
                            const source = card?.querySelector(editorSelector);
                            if (source && !source.closest(own)) enqueue(source);
                            const quote = card?.querySelector('.text .content[contenteditable]');
                            if (quote) enqueue(quote);
                        }
                        const row = main && el.closest(rowSelector);
                        const editor = row || el.closest(editorSelector) || (!main && el.closest(quoteSelector));
                        if (editor) {
                            if (editor !== doc.activeElement || record.attributeName === 'id' ||
                                record.attributeName === 'contenteditable') enqueue(editor);
                            continue;
                        }
                        if (record.type === 'childList') {
                            for (const added of record.addedNodes) {
                                if (added.nodeType === 1) discover(added);
                            }
                        }
                    }
                });
                observer.observe(doc.documentElement, {
                    subtree: true, childList: true, characterData: true,
                    attributeFilter: ['annotation-id', 'id', 'contenteditable']
                });
                const resize = new doc.defaultView.ResizeObserver(entries => {
                    for (const { target } of entries) {
                        target.querySelectorAll('.md-source-editing').forEach(fitSource);
                        target.querySelectorAll('.my-markdown-rendered-view.md-in-popup').forEach(fitFormulaPopup);
                    }
                });
                const unload = event => {
                    if (event && event.target !== doc) return;
                    if (stopNoteClicks) stopNoteClicks();
                    if (releaseText && !Cu.isDeadWrapper(owner._iframeWindow)) releaseText();
                    win.clearTimeout(idle);
                    doc.removeEventListener('scroll', onScroll, true);
                    doc.removeEventListener('visibilitychange', wake);
                    doc.removeEventListener('focusout', onBlur);
                    frame.removeEventListener('keydown', protectDelete, true);
                    outer?.removeEventListener('keydown', editorTab, true);
                    doc.removeEventListener('keydown', editCard, true);
                    doc.removeEventListener('keydown', markdownKey, true);
                    for (const detach of state.popups.values()) detach();
                    intersection.disconnect();
                    resize.disconnect();
                    observer.disconnect();
                    doc.defaultView?.removeEventListener('pagehide', unload);
                    doc.querySelectorAll('.md-source-editing').forEach(stopLive);
                    documents.delete(doc);
                    wake();
                };
                Object.assign(state, { unload, resize });
                documents.set(doc, state);
                doc.defaultView.addEventListener('pagehide', unload);
                discover(doc.documentElement);
            }
            // Detached notes share the worker queues, but never depend on the popup DOM.
            const notes = new Map();
            const quoteRefresh = new Map();
            const closeDetached = new WeakMap();
            const itemChecks = new Map();
            const panels = new Map();
            function editablePDFAnnotation(reader, key) {
                if (reader?.type !== 'pdf') return;
                const manager = reader._internalReader?._annotationManager;
                const annotation = manager?._getAnnotationByID(key);
                if (!annotation || annotation.readOnly || manager._readOnly) return;
                return annotation;
            }
            function noteContext(node) {
                const reader = Zotero.Reader._readers.find(r => r._iframe?.contentDocument === node.ownerDocument);
                const annotation = editablePDFAnnotation(reader, node.id);
                if (annotation) return {reader, annotation};
            }
            function splitEditorFor(node) {
                if (!panels.size) return;
                const context = noteContext(node);
                const panel = context && panels.get(context.reader);
                if (panel && panel.id === context.reader.itemID + ':' + node.id) return panel;
            }
            function focusSplitEditor(node) {
                const panel = splitEditorFor(node);
                if (!panel) return false;
                panel.frame.contentWindow.focus();
                panel.frame.contentDocument.querySelector('.cm-content')?.focus();
                return true;
            }
            function openNoteWindow(reader, annotation, view, docked = false) {
                for (const editing of live.values()) {
                    if (editing.reader === reader && editing.id === annotation.id && !editing.flush()) return;
                }
                const closePopup = () => {
                    if (view?._annotationPopup?.annotation?.id !== annotation.id) return;
                    const doc = reader._iframe.contentDocument;
                    const selection = doc.defaultView.getSelection();
                    const anchor = selection?.anchorNode;
                    const host = (anchor?.nodeType === 1 ? anchor : anchor?.parentElement)?.closest('.annotation-popup');
                    if (!host) return view._onSetAnnotationPopup();
                    // Let the reader process selectionchange before unmounting its toolbar.
                    if (host.contains(doc.activeElement)) doc.activeElement.blur();
                    selection.removeAllRanges();
                    win.setTimeout(() => {
                        if (host.isConnected && view._annotationPopup?.annotation?.id === annotation.id) {
                            view._onSetAnnotationPopup();
                        }
                    }, 32);
                };
                const id = reader.itemID + ':' + annotation.id;
                const previous = panels.get(reader);
                // Replace the pane for a different split or pop out its own annotation.
                if (previous && (docked ? previous.id !== id : previous.id === id)) {
                    previous.requestClose(() => {
                        const next = editablePDFAnnotation(reader, annotation.id);
                        if (next && !disposed && reader._window === win && !reader._isTabClosed) {
                            openNoteWindow(reader, next, view, docked);
                        }
                    });
                    return;
                }
                const existing = notes.get(id);
                if (existing && !Cu.isDeadWrapper(existing) && !existing.closed) {
                    // Move a detached draft into the pane only after a confirmed save.
                    if (docked && closeDetached.has(existing)) {
                        closeDetached.get(existing)(() => {
                            const next = editablePDFAnnotation(reader, annotation.id);
                            if (next && !disposed && reader._window === win && !reader._isTabClosed) {
                                openNoteWindow(reader, next, view, true);
                            }
                        });
                        return;
                    }
                    existing.focus();
                    existing.document.querySelector(".cm-content")?.focus();
                    closePopup();
                    return;
                }
                const api = {Zotero, Services, Cu, Cc, Ci, IOUtils, win, logToFile, draftSchedule: ui.draftSchedule, sameComment: ui.sameComment, quoteMarkdown: ui.quoteMarkdown,
                    markdownOn: ui.markdownOn, markdownTags: ui.markdownTags, itemMarkdownOn: ui.itemMarkdownOn};
                Services.scriptloader.loadSubScript(rootURI + 'lib/strings.js', api);
                Services.scriptloader.loadSubScript(rootURI + 'lib/diagnostics.js', api);
                Services.scriptloader.loadSubScript(rootURI + 'lib/note-window.js', api);
                let panel;
                if (docked) {
                    Services.scriptloader.loadSubScript(rootURI + 'lib/split-pane.js', api);
                    panel = api.createSplit(reader);
                    panel.id = id;
                    panel.doc = reader._iframe.contentDocument;
                    panels.set(reader, panel);
                }
                const child = api.openNote(reader, annotation, {
                    panel,
                    completionReference,
                    detach: () => openNoteWindow(reader, annotation, view),
                    url: 'resource://' + typstHost + '/note.xhtml',
                    diagnostics: (child, host, mode) => api.createDiagnostics(child, host, mode, {
                        plugin: ZoteroMarkdownAnnotations.version, zotero: Zotero.version, os: Services.appinfo.OS
                    }),
                    mount(doc, host, initial, onChange, plain, probe, showNumbers) {
                        injectStyle(doc);
                        const frame = doc.defaultView;
                        const cm = loadEditor(frame);
                        const editor = cm.mount(host, initial, onChange, (element, text) =>
                            renderInto(element, text, element, true, probe.begin?.()), plain, probe, showNumbers, completionRules(), mathInput());
                        live.set(host, {host, editor});
                        frame.addEventListener('unload', () => {
                            live.delete(host);
                            editor.destroy();
                        }, {once: true});
                        return editor;
                    },
                    renderQuote: (element, source) => renderInto(element, source, element, true),
                    ready(refresh, requestClose, checkItem) {
                        itemChecks.set(child, checkItem);
                        if (!panel) closeDetached.set(child, requestClose);
                        quoteRefresh.set(id, refresh);
                        closePopup();
                    },
                    release: () => {
                        closeDetached.delete(child);
                        itemChecks.delete(child);
                        if (notes.get(id) === child) {
                            notes.delete(id);
                            quoteRefresh.delete(id);
                        }
                        if (panel && panels.get(reader) === panel) {
                            panels.delete(reader);
                            panel.remove();
                        }
                    }
                });
                notes.set(id, child);
                if (panel) panel.onTabClose(reader);
            }
            // PDF annotations are painted on a canvas. Hit-test only on the browser's
            // double-click event, leaving single clicks and native selection untouched.
            function readerAccess(frame) {
                return {
                    waive: Cu.waiveXrays,
                    define: (target, name, method) => Cu.exportFunction(method, target, {defineAs: name}),
                    make: value => Cu.waiveXrays(Cu.cloneInto(value, frame))
                };
            }
            function watchAnnotationClicks(doc) {
                const drawing = new Map(), clicks = new WeakSet();
                const controller = new doc.defaultView.AbortController();
                const options = {capture: true, signal: controller.signal};
                function doubleClick(frame, event) {
                    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
                        !event.target.closest?.('#viewerContainer') || event.target.closest('textarea:not(.textAnnotation), input, [contenteditable]')) return;
                    const reader = Zotero.Reader._readers.find(r => r._iframe?.contentDocument === doc);
                    if (reader?.type !== 'pdf') return;
                    const internal = reader._internalReader;
                    const view = frame.closest('.secondary-view') ? internal?._activeSecondaryView : internal?._activePrimaryView;
                    if (!view?.pointerEventToPosition) return;
                    const {clientX, clientY} = event;
                    const position = view.pointerEventToPosition(Cu.cloneInto({clientX, clientY}, reader._iframeWindow));
                    if (!position) return;
                    const hit = view.getSelectableAnnotations(position)?.[0];
                    if (!hit) return;
                    const annotation = editablePDFAnnotation(reader, hit.id);
                    if (!annotation) return;
                    event.preventDefault();
                    event.stopPropagation();
                    openNoteWindow(reader, annotation, view, false);
                }
                function attach(frame) {
                    if (frame.matches?.('iframe[src$="pdf/web/viewer.html"]')) {
                        const pdf = frame.contentDocument;
                        if (pdf && !clicks.has(pdf)) {
                            clicks.add(pdf);
                            pdf.addEventListener('dblclick', event => doubleClick(frame, event), options);
                        }
                        const internal = Zotero.Reader._readers.find(r => r._iframe?.contentDocument === doc)?._internalReader;
                        const view = [internal?._primaryView, internal?._secondaryView].find(v => v?._iframe === Cu.waiveXrays(frame));
                        // A PDF that is still loading gets here again with its load event.
                        if (view?._iframeWindow && !drawing.has(view)) {
                            const access = readerAccess(doc.defaultView);
                            const restore = [ui.installFreeHighlight(view, () => Boolean(Zotero.Prefs.get(freeHighlightPref)), access),
                                ui.installNoteMoves(view, access), ui.installEnterToComment(view, doc, access, node => sidebarEditors.get(node)?.())];
                            drawing.set(view, () => restore.forEach(undo => undo()));
                        }
                    }
                }
                doc.addEventListener('load', event => attach(event.target), options);
                doc.querySelectorAll('iframe').forEach(attach);
                return () => {
                    controller.abort();
                    for (const [view, restore] of drawing) {
                        if (!Cu.isDeadWrapper(view)) restore();
                    }
                };
            }
            const icons = {
                markdown: 'M3 4h14a2 2 0 012 2v8a2 2 0 01-2 2H3a2 2 0 01-2-2V6a2 2 0 012-2z M4.5 13V7.5L7 10.5l2.5-3V13 M14 7v5.5 M11.8 10.6L14 13l2.2-2.4',
                source: 'M7 5l-5 5 5 5 M13 5l5 5-5 5',
                split: 'M3 3h14a1 1 0 011 1v12a1 1 0 01-1 1H3a1 1 0 01-1-1V4a1 1 0 011-1z M12 3v14'
            };
            function icon(doc, name) {
                const ns = 'http://www.w3.org/2000/svg';
                const svg = doc.createElementNS(ns, 'svg');
                const path = doc.createElementNS(ns, 'path');
                svg.setAttribute('viewBox', '0 0 20 20');
                svg.setAttribute('aria-hidden', 'true');
                path.setAttribute('d', icons[name]);
                svg.appendChild(path);
                return svg;
            }
            // The tags that store the switch would only repeat what its button shows.
            function hideSwitchTags(card) {
                const list = card?.querySelector('button.tags');
                if (!list) return;
                const tags = [...list.querySelectorAll('.tag')];
                for (const tag of tags) tag.toggleAttribute('data-md-switch', ui.isSwitchTag(tag.textContent));
                const only = tags.length > 0 && tags.every(tag => tag.hasAttribute('data-md-switch'));
                if (only) list.dataset.mdEmpty = tr('添加标签…');
                else delete list.dataset.mdEmpty;
            }
            function noteButton(node, bar, enabled) {
                let button = bar.querySelector('.md-open-split');
                if (!enabled || !noteContext(node)) {
                    button?.remove();
                    return;
                }
                if (button) return;
                button = createHTML(node.ownerDocument, 'button');
                button.type = 'button';
                button.className = 'md-toggle-btn md-open-split';
                button.appendChild(icon(node.ownerDocument, 'split'));
                button.title = tr('在右侧分栏编辑批注');
                button.setAttribute('aria-label', button.title);
                button.addEventListener('mousedown', e => e.preventDefault());
                button.addEventListener('click', e => {
                    e.preventDefault();
                    e.stopPropagation();
                    const context = noteContext(node);
                    if (!context) return;
                    const {reader, annotation} = context;
                    const view = node.closest('.secondary-view') ? reader._internalReader._activeSecondaryView :
                        reader._internalReader._activePrimaryView;
                    openNoteWindow(reader, annotation, view, true);
                });
                bar.insertBefore(button, bar.querySelector('.md-mode'));
            }
            const toolbars = new WeakMap();
            // The reader owns pending edits (including annotations not yet saved to Items).
            // Merge just the tag list through the same undoable path as its own tag UI.
            function toggleMarkdown(node) {
                if (live.get(node)?.flush?.() === false) return;
                const reader = Zotero.Reader._readers.find(r => r._iframe?.contentDocument === node.ownerDocument);
                const manager = reader?._internalReader?._annotationManager;
                const annotation = manager?._getAnnotationByID(node.id);
                if (!annotation || annotation.readOnly || manager._readOnly) return;
                const enabling = !ui.markdownOn(annotation.tags, annotation.comment);
                const tags = ui.markdownTags(annotation.tags, annotation.comment, enabling);
                manager.updateAnnotations(Components.utils.cloneInto(
                    [{id: annotation.id, tags}], reader._iframeWindow
                ));
                // React updates the tag buttons later. Hand focus to this exact editor
                // before returning to the event loop, even if another card shares its ID.
                const current = manager._getAnnotationByID(annotation.id);
                if (!node.isConnected || node.id !== annotation.id || !current ||
                    ui.markdownOn(current.tags, current.comment) !== enabling) return;
                // Match Zotero's own onUpdateAnnotations. Its capture handler may run
                // before ours and can delete a freshly selected empty annotation.
                const internal = reader._internalReader;
                if (internal._state?.selectedAnnotationIDs?.includes(node.id) &&
                    internal._enableAnnotationDeletionFromComment === true) {
                    internal._enableAnnotationDeletionFromComment = false;
                }
                processEditor(node, popups.has(node), enabling);
            }
            function toolbarFor(node) {
                let bar = toolbars.get(node);
                const end = node.closest('.annotation-popup, .preview')?.querySelector('header .end');
                if (bar?.isConnected && (!end || bar.parentNode === end)) return bar;
                bar?.remove();
                // The header outlives the field when a popup moves to another annotation.
                end?.querySelectorAll('.md-tools').forEach(old => old.remove());
                const doc = node.ownerDocument;
                bar = createHTML(doc, 'div');
                bar.className = 'md-tools';
                const button = createHTML(doc, 'button');
                button.type = 'button';
                button.className = 'md-choice';
                button.appendChild(icon(doc, 'markdown'));
                button.setAttribute('aria-label', 'Markdown');
                button.addEventListener('mousedown', e => e.preventDefault());
                button.addEventListener('click', e => {
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                        toggleMarkdown(node);
                    } catch (error) {
                        Zotero.logError(error);
                    }
                });
                bar.appendChild(button);
                if (end) end.insertBefore(bar, end.querySelector('.more'));
                else node.before(bar);
                toolbars.set(node, bar);
                return bar;
            }
            function restoreText(node, bar) {
                if (!node.dataset.mdRendered) return;
                stopLive(node);
                revisions.delete(node);
                const view = node.parentNode.querySelector(':scope > .my-markdown-rendered-view');
                view?._mdFitObserver?.disconnect();
                view?._mdAnchorObserver?.disconnect();
                node._mdResizeObserver?.disconnect();
                delete node._mdResizeObserver;
                const popup = node._mdPopupContainer;
                if (popup) {
                    popup.classList.remove('md-auto-popup');
                    for (const prop of ['--md-width','--md-offset','width','max-width','max-height']) {
                        popup.style.removeProperty(prop);
                    }
                }
                delete node._mdPopupContainer;
                if (popup) win.requestAnimationFrame(() => constrainPopup(popup));
                view?.remove();
                bar.querySelectorAll('.md-toggle-btn:not(.md-open-split)').forEach(button => button.remove());
                node.classList.remove('md-in-sidebar', 'md-in-popup', 'md-source-editing', 'md-source-only');
                delete node.dataset.mdRendered;
                for (const prop of ['display','width','height','max-height','--md-source-limit']) node.style.removeProperty(prop);
            }
            function processBatch(roots, deadline) {
                // Yield between batches of sidebar cards instead of blocking scrolling.

                let count = 0;
                for (const node of roots) {
                    const rank = priorityFor(node);
                    if (rank === Infinity) continue;
                    if (rank < 0) { roots.delete(node); continue; }
                    if (count >= 12 || win.performance.now() >= deadline) return true;
                    roots.delete(node);
                    count++;
                    try {
                        const doc = node.ownerDocument;
                        injectStyle(doc);
                        if (doc === win.document && node.matches(rowSelector)) {
                            const comment = node.querySelector('.comment');
                            if (comment) renderSidebarRow(comment, node, doc);
                            renderRowQuote(node, doc);
                        } else if (node.matches(quoteSelector)) {
                            renderQuote(node);
                        } else {
                            processEditor(node, popups.has(node));
                        }
                    } catch (e) {
                        logToFile('Preview update failed: ' + e.message);
                    }
                }
            }
            // Ctrl+M switches Markdown while writing. Command+M minimizes the window on macOS,
            // so it is the Control key there, too.
            function markdownKey(event) {
                if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat ||
                    event.isComposing || event.keyCode === 229 || event.key.toLowerCase() !== 'm') return;
                const field = event.target.closest?.('.comment');
                const choice = field?.closest('.annotation-popup, .preview')?.querySelector('.md-choice');
                if (!choice) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                if (!choice.disabled) choice.click();
            }
            function plainText(nodes) {
                nodes.querySelectorAll('br').forEach(line => line.replaceWith('\n'));
                return nodes.textContent;
            }
            // The caret of Zotero's own field as a position in the stored text. Nothing if
            // the field shows formatting, as its text differs from the source then.
            function caretIn(node, source) {
                const selection = node.ownerDocument.getSelection();
                if (!selection?.rangeCount || !node.contains(selection.focusNode)) return;
                const range = node.ownerDocument.createRange();
                range.selectNodeContents(node);
                range.setEnd(selection.focusNode, selection.focusOffset);
                const text = plainText(range.cloneContents());
                return source.startsWith(text) ? {text: source, offset: text.length} : undefined;
            }
            // The reverse: put the caret of Zotero's field at this position, or at the end.
            function placeCaret(node, source, offset) {
                const doc = node.ownerDocument, selection = doc.getSelection();
                const place = () => {
                    selection.selectAllChildren(node);
                    selection.collapseToEnd();
                    const range = doc.createRange();
                    range.selectNodeContents(node);
                    if (!(offset >= 0) || plainText(range.cloneContents()) !== source) return;
                    let left = offset;
                    const walker = doc.createTreeWalker(node, 5 /* elements and text */);
                    for (let part = walker.nextNode(); part; part = walker.nextNode()) {
                        if (part.nodeType === 3) {
                            if (left <= part.length) return selection.collapse(part, left);
                            left -= part.length;
                        } else if (part.localName === 'br') {
                            if (!left) return selection.collapse(part.parentNode, [...part.parentNode.childNodes].indexOf(part));
                            left--;
                        }
                    }
                };
                place();
                // Zotero redraws the field after a change and restores the caret by the old text.
                const frame = doc.defaultView;
                const redrawn = new frame.MutationObserver(() => {
                    redrawn.disconnect();
                    const range = doc.createRange();
                    range.selectNodeContents(node);
                    if (!disposed && doc.activeElement === node && plainText(range.cloneContents()) === source) place();
                });
                redrawn.observe(node, {childList: true, characterData: true, subtree: true});
                frame.setTimeout(() => redrawn.disconnect(), 500);
            }
            // Enter on a selected card edits its comment. Zotero would focus the hidden field.
            const sidebarEditors = new WeakMap();
            function editCard(event) {
                if (event.isComposing || event.keyCode === 229) return;
                if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
                const card = event.target;
                if (!card.matches?.('.annotation')) return;
                const node = card.querySelector('.comment .content[contenteditable="true"]');
                if (node?.style.display !== 'none') return;
                win.setTimeout(() => {
                    if (!disposed && node.isConnected && card.contains(node.ownerDocument.activeElement)) sidebarEditors.get(node)?.();
                }, 0);
            }
            // Find the formula or the text under the pointer again in the source.
            function caretHint(view, event) {
                const formulas = [...view.querySelectorAll('.katex, .md-typst')].filter(f => !f.parentElement.closest('.katex, .md-typst'));
                const index = formulas.indexOf(event.target.closest('.katex, .md-typst') || event.target.querySelector('.katex, .md-typst'));
                if (index >= 0) return {index};
                const doc = view.ownerDocument, point = doc.caretPositionFromPoint(event.clientX, event.clientY);
                const text = point?.offsetNode;
                if (text?.nodeType !== 3 || !view.contains(text) || !text.data.trim()) return {};
                const walker = doc.createTreeWalker(view, 4);
                let nth = 0;
                while (walker.nextNode() && walker.currentNode !== text) {
                    if (!walker.currentNode.parentElement.closest('.katex, .md-typst')) nth += walker.currentNode.data.split(text.data).length - 1;
                }
                return {text: text.data, offset: point.offset, nth};
            }
            function setToggle(button, editing) {
                if (button) button.innerText = tr(editing ? '预览' : '编辑');
            }
            function processEditor(node, inPopup, toggled) {
                let doc = node.ownerDocument || win.document;
                let viewWin = doc.defaultView || win;
                const bar = toolbarFor(node);
                const card = node.closest('.annotation-popup, .preview');
                hideSwitchTags(card);
                const enabled = toggled ?? (!!card && ui.markdownOn(
                    Array.from(card.querySelectorAll('button.tags .tag'), tag => ({name: tag.textContent}))));
                const choice = bar.firstElementChild;
                choice.setAttribute('aria-pressed', String(enabled));
                choice.disabled = !card || !node.id || node.getAttribute('contenteditable') === 'false' || card.classList.contains('read-only');
                choice.title = tr(choice.disabled ? '只读批注' : enabled ? '切换到原生文本' : '启用 Markdown') +
                    (choice.disabled ? '' : ' (Ctrl+M)');
                // Keep the caret at the same character in the other editor.
                const comment = toggled === undefined ? '' : noteContext(node)?.annotation?.comment || '';
                const caret = toggled && caretIn(node, comment);
                if (inPopup) noteButton(node, bar, !choice.disabled);
                if (!enabled) {
                    const offset = live.get(node)?.editor.caret();
                    restoreText(node, bar);
                    if (toggled === false) {
                        // Without focus, Backspace would reach the reader and delete the annotation.
                        node.focus({ preventScroll: true });
                        placeCaret(node, comment, offset);
                    }
                    return;
                }

                // Open editable popups directly in Live Preview. Do not steal PDF focus
                // on mount or start a second writer for an open split editor.
                if (inPopup && !choice.disabled && !splitEditorFor(node)) {
                    const active = live.get(node);
                    if (active?.id === node.id && active.keepEditor()) return;
                    // Zotero focuses an empty comment as well, so that typing starts right away.
                    const focus = toggled || doc.activeElement === node || !getNodeRawText(node).trim();
                    restoreText(node, bar);
                    node.dataset.mdRendered = 'true';
                    // Its parent is the page area, which limits the height.
                    const popup = node.closest('.annotation-popup') || card;
                    node._mdPopupContainer = popup;
                    // Capture Zotero's native anchor before applying the wider editor style.
                    constrainPopup(popup);
                    node.classList.add('md-in-popup', 'md-source-editing');
                    documents.get(doc)?.resize.observe(popup.parentElement);
                    startLive(node);
                    const state = live.get(node);
                    if (!state) return;
                    const mode = createHTML(doc, 'button');
                    mode.className = 'md-toggle-btn md-mode';
                    mode.type = 'button';
                    mode.innerText = tr('源码');
                    mode.setAttribute('aria-pressed', 'false');
                    mode.addEventListener('mousedown', e => e.preventDefault());
                    mode.addEventListener('click', e => {
                        e.stopPropagation();
                        e.preventDefault();
                        const source = node.classList.toggle('md-source-only');
                        mode.setAttribute('aria-pressed', String(source));
                        state.editor.setSource(source);
                        fitSource(node);
                    });
                    bar.appendChild(mode);
                    if (focus) state.editor.focus(caret || {});
                    return;
                }

                if (node.dataset.mdRendered === 'true') {
                    let renderedDiv = node.parentNode ? node.parentNode.querySelector(':scope > .my-markdown-rendered-view') : null;
                    let toggleBtn = bar.querySelector('.md-toggle-btn:not(.md-mode):not(.md-open-split)');

                    if (renderedDiv) {
                        let currentAnnoId = node.id || '';
                        let idChanged = Boolean(currentAnnoId && renderedDiv.dataset.annotationId && renderedDiv.dataset.annotationId !== currentAnnoId);
                        const active = live.get(node);
                        // Zotero collapses a card when another annotation is selected.
                        if (active?.close && !idChanged && !node.closest('.expandable-editor.expanded')) return active.close();
                        if (active && !idChanged && active.id === node.id && active.keepEditor()) return;
                        let rawHTML = node.innerHTML || '';

                        // Fast O(1) bail-out: if annotation ID and innerHTML haven't changed, skip all DOM parsing!
                        if (!idChanged && renderedDiv.dataset.lastNodeHTML === rawHTML) {
                            return;
                        }

                        let currentText = getNodeRawText(node);
                        let textChanged = (renderedDiv.dataset.lastRawText !== currentText);

                        if (idChanged || textChanged) {
                            // If user is actively typing in edit mode on the same annotation, do not interrupt
                            if (!idChanged && doc.activeElement === node && renderedDiv.style.display === 'none') {
                                return;
                            }

                            stopLive(node);
                            node.classList.remove('md-source-editing', 'md-source-only');
                            renderedDiv.dataset.annotationId = currentAnnoId;
                            renderedDiv.dataset.lastRawText = currentText;
                            renderedDiv.dataset.lastNodeHTML = rawHTML;

                            if (idChanged) {
                                renderedDiv.style.width = '';
                                renderedDiv.style.height = '';
                                renderedDiv.style.maxHeight = '';
                                node.style.width = '';
                                node.style.height = '';
                                node.style.maxHeight = '';
                                if (inPopup) {
                                    let popupContainer = node._mdPopupContainer;
                                    if (!popupContainer && node.parentElement) {
                                        let pr = node.parentElement;
                                        for (let i = 0; i < 6; i++) {
                                            if (pr && pr.style) {
                                                let compStyle = viewWin.getComputedStyle(pr);
                                                if ((compStyle && compStyle.position === 'absolute') || (pr.dataset && pr.dataset.testid === 'annotation-popup')) {
                                                    popupContainer = pr;
                                                    break;
                                                }
                                            }
                                            pr = pr.parentElement;
                                        }
                                        if (!popupContainer && node.parentElement.closest) {
                                            popupContainer = node.parentElement.closest('.view-popup, .annotation-popup');
                                        }
                                    }
                                    if (popupContainer) {
                                        popupContainer.style.width = '';
                                        popupContainer.style.minWidth = '';
                                        popupContainer.style.maxWidth = '';
                                        popupContainer.style.maxHeight = '';
                                    }
                                }
                            }

                            if (!currentText || currentText.trim() === '') {
                                revisions.delete(node);
                                renderedDiv.style.display = 'none';
                                node.style.display = '';
                                setToggle(toggleBtn, true);
                            } else {
                                try {
                                    let innerDiv = renderedDiv.firstElementChild || renderedDiv;
                                    renderInto(innerDiv, currentText, node);
                                    node.style.display = 'none';
                                    renderedDiv.style.display = 'block';
                                    setToggle(toggleBtn, false);
                                } catch(e) {}
                            }
                        } else {
                            renderedDiv.dataset.lastNodeHTML = rawHTML;
                        }
                    }
                    return;
                }
                node.dataset.mdRendered = 'true';

                let isEditable = node.hasAttribute('contenteditable');

                let renderedDiv = doc.createElement('div');
                renderedDiv.className = (node.className ? node.className + ' ' : '') + 'my-markdown-rendered-view';
                renderedDiv.setAttribute('contenteditable', 'true');
                renderedDiv.dataset.annotationId = node.id || '';
                renderedDiv.dataset.lastNodeHTML = node.innerHTML || '';

                let innerDiv = doc.createElement('div');
                innerDiv.setAttribute('contenteditable', 'false');
                innerDiv.style.width = '100%';
                innerDiv.style.height = '100%';
                innerDiv.style.outline = 'none';
                renderedDiv.appendChild(innerDiv);

                // Prevent typing but allow copy/paste/selection
                renderedDiv.addEventListener('keydown', e => {
                    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key !== 'Escape') {
                        e.preventDefault();
                    }
                });
                renderedDiv.addEventListener('paste', e => e.preventDefault());
                renderedDiv.addEventListener('cut', e => e.preventDefault());

                if (node.parentNode) {
                    node.parentNode.insertBefore(renderedDiv, node.nextSibling);
                }

                function updateRenderedView(rawText, explicit = false) {
                    if (!rawText || rawText.trim() === '') {
                        renderedDiv.style.display = 'none';
                        node.style.display = '';
                    } else {
                        try {
                            renderInto(innerDiv, rawText, node, explicit);
                            node.style.display = 'none';
                            renderedDiv.style.display = 'block';
                        } catch(err) {
                            logToFile("updateRenderedView error: " + err.message);
                            innerDiv.textContent = rawText;
                            node.style.display = 'none';
                            renderedDiv.style.display = 'block';
                        }
                    }
                }

                if (inPopup) {
                    renderedDiv.classList.add('md-in-popup');
                    node.classList.add('md-in-popup');

                    try {
                        let p = null;
                        let parent = node.parentElement;
                        for (let i = 0; i < 6; i++) {
                            if (parent && parent.style) {
                                let compStyle = viewWin.getComputedStyle(parent);
                                if ((compStyle && compStyle.position === 'absolute') || (parent.dataset && parent.dataset.testid === 'annotation-popup')) {
                                    p = parent;
                                    break;
                                }
                            }
                            parent = parent.parentElement;
                        }
                        if (!p && node.parentElement && node.parentElement.closest) {
                            p = node.parentElement.closest('.view-popup, .annotation-popup');
                        }
                        node._mdPopupContainer = p;
                        renderedDiv._mdPopupContainer = p;

                        function unlockResize(elem, otherElem) {
                            elem.addEventListener('mousedown', (e) => {
                                if (elem.classList.contains('md-source-editing')) return;
                                let rect = elem.getBoundingClientRect();
                                elem._mdResizePress = e.clientX >= rect.right - 16 && e.clientY >= rect.bottom - 16;
                                if (elem._mdResizePress) {
                                    let currentW = elem.offsetWidth;
                                    let currentH = elem.offsetHeight;
                                    p?.classList.remove('md-auto-popup');
                                    if (!elem.style.width && currentW) {
                                        elem.style.width = currentW + 'px';
                                        otherElem.style.width = currentW + 'px';
                                    }
                                    if (!elem.style.height && currentH) {
                                        elem.style.height = currentH + 'px';
                                        otherElem.style.height = currentH + 'px';
                                    }
                                    node.style.maxHeight = 'none';
                                    renderedDiv.style.maxHeight = 'none';
                                    if (p) {
                                        p.style.width = 'fit-content';
                                        p.style.maxWidth = 'none';
                                        p.style.maxHeight = 'none';
                                    }
                                }
                            });
                        }
                        unlockResize(renderedDiv, node);

                        if (viewWin.ResizeObserver) {
                            if (node._mdResizeObserver) {
                                try { node._mdResizeObserver.disconnect(); } catch(err) {}
                            }
                            let ro = new viewWin.ResizeObserver(() => {
                                let isRendered = renderedDiv.style.display !== 'none';
                                let active = isRendered ? renderedDiv : node;
                                let inactive = isRendered ? node : renderedDiv;

                                if (active.style.width && inactive.style.width !== active.style.width) {
                                    inactive.style.width = active.style.width;
                                }
                                if (active.style.height && inactive.style.height !== active.style.height) {
                                    inactive.style.height = active.style.height;
                                }
                                if (active.style.width || active.style.height) {
                                    active.style.maxHeight = 'none';
                                    inactive.style.maxHeight = 'none';
                                    if (p) {
                                        p.style.width = 'fit-content';
                                        p.style.maxWidth = 'none';
                                        p.style.maxHeight = 'none';
                                    }
                                }
                            });
                            ro.observe(renderedDiv);
                            ro.observe(node);
                            node._mdResizeObserver = ro;
                            renderedDiv._mdResizeObserver = ro;
                        }

                    } catch(e) {}
                } else {
                    renderedDiv.classList.add('md-in-sidebar');
                    node.classList.add('md-in-sidebar');
                }

                if (isEditable) {
                    try {
                        const toggleBtn = inPopup ? null : createHTML(doc, 'button');
                        if (toggleBtn) {
                            toggleBtn.className = 'md-toggle-btn';
                            toggleBtn.type = 'button';
                            bar.appendChild(toggleBtn);
                        }

                        let initialText = getNodeRawText(node);
                        if (initialText && initialText.trim() !== '') {
                            updateRenderedView(initialText);
                            renderedDiv.dataset.lastRawText = initialText;
                            node.style.display = 'none';
                            renderedDiv.style.display = 'block';
                            setToggle(toggleBtn, false);
                        } else {
                            renderedDiv.style.display = 'none';
                            node.style.display = '';
                            setToggle(toggleBtn, true);
                        }

                        if (inPopup) {
                            renderedDiv.addEventListener('click', () => focusSplitEditor(node));
                            return;
                        }
                        let starting = false;
                        // The same editor as in the popup. Leaving it brings the preview back.
                        function editSidebar(event, caret = {}) {
                            if (node.getAttribute('contenteditable') !== 'true' || starting ||
                                !node.closest('.expandable-editor.expanded') || choice.disabled) return;
                            // Do not open a second writer over a draft in the same PDF's split pane.
                            if (focusSplitEditor(node)) return;
                            const hint = event ? caretHint(renderedDiv, event) : caret;
                            if (!live.has(node)) {
                                if (renderedDiv.style.height) node.style.height = renderedDiv.style.height;
                                renderedDiv.style.display = 'none';
                                node.classList.add('md-source-editing');
                                starting = true;
                                startLive(node);
                                starting = false;
                                setToggle(toggleBtn, true);
                            }
                            const state = live.get(node);
                            // Without the editor, Zotero's own field stays usable.
                            if (!state) return node.classList.remove('md-source-editing');
                            state.close = previewSidebar;
                            state.editor.focus(hint);
                            state.host.addEventListener('focusout', () => win.setTimeout(() => {
                                // Another application or pane may take the focus for a moment.
                                if (disposed || live.get(node) !== state || !doc.hasFocus() ||
                                    state.host.contains(doc.activeElement)) return;
                                previewSidebar();
                            }, 0));
                        }
                        function previewSidebar() {
                            const state = live.get(node);
                            state?.flush();
                            // Show what is stored now. A sync may have changed it, and Zotero updates
                            // its field later. After a refused save, stopLive() hands out the draft.
                            const text = state?.comment() ?? getNodeRawText(node);
                            const {height} = (state?.host || node).style;
                            stopLive(node);
                            node.classList.remove('md-source-editing');
                            node.style.height = renderedDiv.style.height = height;
                            revisions.delete(node);
                            renderedDiv.dataset.lastNodeHTML = node.innerHTML;
                            renderedDiv.dataset.lastRawText = text;
                            updateRenderedView(text, true);
                            setToggle(toggleBtn, !text.trim());
                        }
                        // An empty comment shows Zotero's field with its placeholder.
                        node.addEventListener('focus', () => win.setTimeout(() => {
                            if (!disposed && renderedDiv.isConnected && doc.activeElement === node &&
                                !getNodeRawText(node).trim()) editSidebar();
                        }, 0));
                        sidebarEditors.set(node, () => { if (renderedDiv.isConnected) editSidebar(); });
                        if (toggled) editSidebar(null, caret);
                        renderedDiv.addEventListener('click', event => {
                            // Let Zotero select collapsed cards and handle multi-select gestures.
                            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey ||
                                event.altKey || event.target.closest('a') || !viewWin.getSelection().isCollapsed) return;
                            editSidebar(event);
                        });

                        toggleBtn.addEventListener('click', (e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            if (renderedDiv.style.display !== 'none') editSidebar();
                            else previewSidebar();
                        });
                    } catch(err) {}
                } else {
                    let rawText = getNodeRawText(node);
                    if (renderedDiv.dataset.lastRawText !== rawText) {
                        updateRenderedView(rawText);
                        renderedDiv.dataset.lastRawText = rawText;
                    }
                }
            }
            win.addEventListener('DOMContentLoaded', onLoad, true);
            win.addEventListener('pagehide', onMove, true);
            win.addEventListener('pageshow', onMove, true);
            watch(win.document);
            Services.prefs.addObserver(completionPref, updateCompletion);
            Services.prefs.addObserver(inputPref, updateInputMethod);
            Services.prefs.addObserver(macrosPref, updateMacros);
            this.windows.set(win, { dispose() {
                Services.prefs.removeObserver(completionPref, updateCompletion);
                Services.prefs.removeObserver(inputPref, updateInputMethod);
                Services.prefs.removeObserver(macrosPref, updateMacros);
                disposed = true;
                for (const detach of titleViews.values()) detach();
                titleViews.clear();
                detachTitles?.();
                for (const panel of panels.values()) panel.dispose();
                for (const child of notes.values()) if (!Cu.isDeadWrapper(child)) child.close();
                notes.clear();
                quoteRefresh.clear();
                Zotero.Notifier.unregisterObserver(listener);
                markdown.dispose();
                typst.dispose();
                urgent.clear();
                win.removeEventListener('DOMContentLoaded', onLoad, true);
                win.removeEventListener('pagehide', onMove, true);
                win.removeEventListener('pageshow', onMove, true);
                for (const { unload } of documents.values()) unload();
                if (frameId !== null) win.cancelAnimationFrame(frameId);
                if (fastTimer !== null) win.clearTimeout(fastTimer);
                pending.clear();
            } });
        } catch (e) {
            logToFile("Window setup failed: " + e);
        }
    }
};

const freeHighlightPref = 'mdAnnotations.freeHighlight';
function addFreeHighlightItem({reader, append}) {
    const tool = reader._internalReader?._state.tool.type;
    if (reader.type !== 'pdf' || !['highlight', 'underline'].includes(tool)) return;
    const enabled = Boolean(Zotero.Prefs.get(freeHighlightPref));
    append({
        label: ZoteroMarkdownAnnotations.tr(tool === 'highlight' ? '区域高亮，不选文字' : '自由下划线，不选文字'),
        checked: enabled,
        onCommand: () => Zotero.Prefs.set(freeHighlightPref, !enabled)
    });
}

// Pictures for notes. White paper keeps them readable everywhere, and extra pixels sharp.
function typstPainter() {
    let slot, owner, queue = Promise.resolve();
    async function paint(code) {
        const win = Zotero.getMainWindow();
        if (!win) throw new Error('No window');
        if (owner !== win) {
            slot?.close();
            slot = workerSlot(win, 'typst/worker.js');
            owner = win;
        }
        const url = await compileTypst(slot, code, win, () => owner === win);
        if (!url) throw new Error('Cancelled');
        const img = await loadImage(win, url);
        const width = Math.ceil(img.naturalWidth), height = Math.ceil(img.naturalHeight);
        if (!width || !height) throw new Error('Empty output');
        const scale = Math.min(4, 8000 / width, 8000 / height);
        const { canvas } = drawImage(win, img, Math.round(width * scale), Math.round(height * scale), 'white');
        return { url: canvas.toDataURL('image/png'), width, height };
    }
    return {
        // The worker takes one request at a time.
        draw(code) {
            const result = queue.then(() => paint(code));
            queue = result.catch(() => {});
            return result;
        },
        close(win = owner) {
            if (!owner || owner !== win) return;
            owner = null;
            slot.close();
        }
    };
}

let releaseNotes, notePainter;
// The stored pictures stay black on white for export and other devices. Only their
// display in dark notes is inverted, keeping hues, with the paper blending in.
const notePictureStyle = {
    uri: 'data:text/css,' + encodeURIComponent(`
        @media (prefers-color-scheme: dark) {
            :root:not([data-color-scheme="light"]) .ProseMirror img[alt^="typst:"] {
                filter: invert(1) hue-rotate(180deg) !important;
                mix-blend-mode: screen !important;
            }
        }
        :root[data-color-scheme="dark"] .ProseMirror img[alt^="typst:"] {
            filter: invert(1) hue-rotate(180deg) !important;
            mix-blend-mode: screen !important;
        }
        @media print {
            .ProseMirror img[alt^="typst:"] { filter: none !important; mix-blend-mode: normal !important; }
        }`),
    set(enabled) {
        const service = Cc['@mozilla.org/content/style-sheet-service;1'].getService(Ci.nsIStyleSheetService);
        const uri = Services.io.newURI(this.uri), type = service.USER_SHEET;
        if (service.sheetRegistered(uri, type) === enabled) return;
        if (enabled) service.loadAndRegisterSheet(uri, type);
        else service.unregisterSheet(uri, type);
    }
};
// The user's own LaTeX commands. Previews, titles and notes expand them.
const macrosPref = 'extensions.zotero.mdAnnotations.macros';
const mathMacros = () => Services.prefs.getStringPref(macrosPref, '');

// Titles come from outside, so KaTeX runs without privileges here as well.
let titleMath;
function connectTitles(rootURI) {
    const scope = {};
    Services.scriptloader.loadSubScript(rootURI + 'lib/title-math.js', scope);
    const onError = e => logToFile('Title: ' + e.message);
    const prepared = new WeakMap();
    let sandbox;
    const load = () => {
        const box = new Cu.Sandbox(Services.scriptSecurityManager.createNullPrincipal({}), {wantXrays: false});
        box.self = box.window = box;
        Services.scriptloader.loadSubScript(rootURI + 'lib/katex.min.js', box);
        Services.scriptloader.loadSubScript(rootURI + 'lib/physics.js', box);
        Cu.evalInSandbox(`function draw(tex, macros) {
            try { return katex.renderToString(physicsToTex(tex, macros), {throwOnError: true, strict: false, output: 'html', errorColor: 'inherit'}); } catch (e) { return ''; }
        }`, box);
        return box;
    };
    const {release, forget} = scope.installTitleMath(Zotero.Utilities.Internal, {
        toHTML: tex => String((sandbox ||= load()).draw(tex, mathMacros())),
        parseHTML: html => new DOMParser().parseFromString(html, 'text/html'),
        ready(doc) {
            // Other windows, such as the citation dialog, have no styles for formulas.
            const prepare = prepared.get(doc);
            prepare?.();
            return Boolean(prepare);
        },
        onError
    });
    const refreshTabs = win => {
        try {
            scope.refreshTabTitles(win, Zotero.Utilities.Internal);
        } catch (e) {
            onError(e);
        }
    };
    titleMath = {release, refreshTabs, attach(win, prepare) {
        prepared.set(win.document, prepare);
        const detach = scope.installHeaderMath(win, Zotero.Utilities.Internal, onError);
        return Object.assign(() => {
            prepared.delete(win.document);
            detach();
            refreshTabs(win);
        }, {redraw() {
            forget();
            refreshTabs(win);
            detach.redraw?.();
            win.ZoteroPane?.itemsView?.tree?.invalidate();
        }});
    }};
}

function connectNotes(rootURI) {
    const scope = {};
    for (const file of ['annotation-ui.js', 'note-math.js']) Services.scriptloader.loadSubScript(rootURI + 'lib/' + file, scope);
    notePainter = typstPainter();
    let converter;
    const load = () => {
        const sandbox = new Cu.Sandbox(Services.scriptSecurityManager.createNullPrincipal({}), {wantXrays: false});
        const run = file => Services.scriptloader.loadSubScript(rootURI + 'lib/' + file, sandbox);
        sandbox.self = sandbox.window = sandbox;
        sandbox.importScripts = Cu.exportFunction((...files) => files.forEach(run), sandbox);
        ['markdown-worker.js', 'tex2typst.min.js', 'note-html.js'].forEach(run);
        return sandbox;
    };
    releaseNotes = scope.installNoteMath(Zotero.EditorInstanceUtilities, Zotero.EditorInstance.prototype, {
        convert: (text, images = {}) => String((converter ||= load()).noteHTML(text, JSON.stringify(images), mathMacros())),
        typstIn: text => JSON.parse((converter ||= load()).noteTypst(text)),
        draw: notePainter.draw,
        markdownOn: scope.markdownOn,
        quoteMarkdown: scope.quoteMarkdown,
        parseHTML: html => new DOMParser().parseFromString(html, 'text/html'),
        onError: e => logToFile('Note conversion: ' + e.message)
    });
}

function install(data, reason) {}
function uninstall(data, reason) {}
function startup(data, reason) {
    ZoteroMarkdownAnnotations.rootURI = data.rootURI;
    ZoteroMarkdownAnnotations.version = data.version;
    mountTypst(data.rootURI);
    Zotero.PreferencePanes.register({
        pluginID: data.id, id: 'mathdown-completion', label: 'Mathdown',
        src: 'lib/snippets/preferences.xhtml',
        scripts: ['lib/strings.js', 'lib/default-rules.js', 'lib/latex-suite.js', 'lib/physics.js', 'lib/snippets/preferences.js']
    }).catch(error => logToFile('Mathdown preferences: ' + error));
    Zotero.Reader.registerEventListener('createColorContextMenu', addFreeHighlightItem, data.id);
    connectNotes(data.rootURI);
    connectTitles(data.rootURI);
    notePictureStyle.set(true);
    for (const window of Zotero.getMainWindows?.() || [Zotero.getMainWindow()]) {
        onMainWindowLoad({ window });
    }
}
function onMainWindowLoad({ window }) {
    ZoteroMarkdownAnnotations.injectIntoMainWindow(window);
}
function shutdown(data, reason) {
    titleMath?.release();
    for (const window of ZoteroMarkdownAnnotations.windows.keys()) {
        onMainWindowUnload({ window });
    }
    Zotero.Reader.unregisterEventListener('createColorContextMenu', addFreeHighlightItem);
    releaseNotes?.();
    notePainter?.close();
    notePictureStyle.set(false);
    mountTypst(null);
    const pending = inputMethod?.close();
    inputMethod = null;
    return pending;
}
function cleanDocument(doc) {
    if (!doc) return;
    doc.querySelectorAll('#md-annotations-style, #katex-css').forEach(e => e.remove());
    doc.querySelectorAll('.my-markdown-rendered-view').forEach(e => {
        if (e._mdResizeObserver) {
            try { e._mdResizeObserver.disconnect(); } catch(err) {}
            delete e._mdResizeObserver;
        }
        if (e._mdMutationObserver) {
            try { e._mdMutationObserver.disconnect(); } catch(err) {}
            delete e._mdMutationObserver;
        }
        e._mdFitObserver?.disconnect();
        e._mdAnchorObserver?.disconnect();
        e._mdPopupContainer?.classList.remove('md-auto-popup');
        e.remove();
    });
    doc.querySelectorAll('.md-quote-source').forEach(e => e.replaceWith(...e.childNodes));
    doc.querySelectorAll('.md-tools').forEach(e => e.remove());
    for (const name of ['data-md-switch', 'data-md-empty']) {
        doc.querySelectorAll('[' + name + ']').forEach(e => e.removeAttribute(name));
    }
    doc.querySelectorAll('[data-md-rendered="true"]').forEach(e => {
        if (e._mdResizeObserver) {
            try { e._mdResizeObserver.disconnect(); } catch(err) {}
            delete e._mdResizeObserver;
        }
        if (e._mdMutationObserver) {
            try { e._mdMutationObserver.disconnect(); } catch(err) {}
            delete e._mdMutationObserver;
        }
        e.classList.remove('md-in-sidebar', 'md-in-popup', 'md-source-editing', 'md-source-only');
        e.style.removeProperty('--md-source-limit');
        delete e.dataset.mdRendered;
        e.style.display = '';
    });
    delete doc.katexFontsLoaded;
    delete doc._mdStyleInjected;
}
function onMainWindowUnload({ window: win }) {
    notePainter?.close(win);
    const state = ZoteroMarkdownAnnotations.windows.get(win);
    if (!state) return;
    ZoteroMarkdownAnnotations.windows.delete(win);
    state.dispose();

    try {
        let docs = [win.document];
        let frames = win.document.querySelectorAll('iframe, browser');
        frames.forEach(f => { if(f.contentDocument) docs.push(f.contentDocument); });
        
        docs.forEach(cleanDocument);
    } catch (e) {}
}
