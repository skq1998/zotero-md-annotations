// A closing $ follows no space and precedes no digit, so "$5 and $10" is plain text.
const titleFormula = /(\$\$[^$]+\$\$|(?<!\\)\$(?!\s)[^$]*[^$\s\\]\$(?!\d)|\\\([^]+?\\\))/;

// Zotero draws titles in the item list and in tabs with one function. Replace the
// formulas in its result. The title itself, and what Zotero returns for tooltips,
// sorting and screen readers, stay as they are.
function installTitleMath(internal, {toHTML, parseHTML, ready, onError}) {
    const {renderItemTitle} = internal;
    const cache = new Map();
    let active = true;

    // Returns nothing for text that is not a formula KaTeX can read.
    function formula(source) {
        if (cache.has(source)) return cache.get(source);
        const tex = source.startsWith('$$') || source.startsWith('\\(') ? source.slice(2, -2) : source.slice(1, -1);
        let node = null;
        try {
            const html = toHTML(tex);
            node = html && parseHTML(html).body.firstElementChild;
        } catch (e) {
            onError(e);
        }
        if (cache.size > 2000) cache.clear();
        cache.set(source, node);
        return node;
    }
    function fill(target) {
        const doc = target.ownerDocument;
        if (!active || !/[$\\]/.test(target.textContent) || !ready(doc)) return false;
        const texts = [];
        const collect = node => {
            for (const child of node.childNodes) {
                if (child.nodeType === 3) texts.push(child);
                else if (!child.classList?.contains('katex')) collect(child);
            }
        };
        collect(target);
        let found = false;
        for (const text of texts) {
            const parts = text.data.split(titleFormula);
            if (parts.length === 1) continue;
            const nodes = parts.map((part, i) => i % 2 ? formula(part) : null);
            if (!nodes.some(Boolean)) continue;
            text.replaceWith(...parts.map((part, i) => nodes[i] ? doc.importNode(nodes[i], true) : part).filter(part => part !== ''));
            found = true;
        }
        return found;
    }
    function patched(title, target = null) {
        const text = renderItemTitle.call(internal, title, target);
        try {
            if (target) fill(target);
        } catch (e) {
            onError(e);
        }
        return text;
    }
    internal.renderItemTitle = patched;
    return {
        fill,
        forget: () => cache.clear(),
        release() {
            active = false;
            cache.clear();
            if (internal.renderItemTitle === patched) internal.renderItemTitle = renderItemTitle;
        }
    };
}

// The title above the item pane is a text field. Cover it with the drawn title until
// it is edited.
function installHeaderMath(win, internal, onError) {
    const proto = win.customElements.get('item-pane-header')?.prototype;
    if (!proto?.render) return () => {};
    const {render} = proto;
    let active = true;
    function update(header) {
        const field = header.titleField, box = header.title;
        if (!field || !box) return;
        let view = box.querySelector('.md-title');
        const drawn = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
        if (active && !box.hidden && field.value) internal.renderItemTitle(field.value, drawn);
        if (!drawn.querySelector('.katex')) {
            view?.remove();
            return;
        }
        if (!view) {
            view = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
            view.className = 'md-title';
            view.setAttribute('aria-hidden', 'true');
            view.addEventListener('click', () => {
                if (win.getSelection().isCollapsed) field.focus();
            });
            view.addEventListener('contextmenu', event => {
                event.preventDefault();
                event.stopPropagation();
                field.dispatchEvent(new win.MouseEvent('contextmenu', event));
            });
            box.append(view);
        }
        view.replaceChildren(...drawn.childNodes);
    }
    function patched(...args) {
        const result = render.apply(this, args);
        try {
            update(this);
        } catch (e) {
            onError(e);
        }
        return result;
    }
    proto.render = patched;
    const redraw = () => win.document.querySelectorAll('item-pane-header').forEach(update);
    redraw();
    return Object.assign(() => {
        active = false;
        if (proto.render === patched) proto.render = render;
        win.document.querySelectorAll('.md-title').forEach(e => e.remove());
    }, {redraw});
}

// The tab bar draws a tab again only when its title changes.
function refreshTabTitles(win, internal) {
    const names = new Map([...win.document.querySelectorAll('.tab[data-id]')].map(tab => [tab.dataset.id, tab.querySelector('.tab-name')]));
    for (const {id, title, type} of win.Zotero_Tabs?._tabs || []) {
        const name = names.get(id);
        if (!name || !title || win.Zotero_Tabs.parseTabType(type).tabContentType !== 'reader' || !/[$\\]/.test(title)) continue;
        const drawn = win.document.createElement('div');
        internal.renderItemTitle(title, drawn);
        name.replaceChildren(...drawn.childNodes);
    }
}
