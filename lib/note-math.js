// Zotero turns annotations into note text in one place, whether they are dragged,
// added from the menu or copied. Let it work with placeholders and fill in the
// converted Markdown afterwards, because it would join lines inside formulas.
function installNoteMath(utilities, {convert, quoteMarkdown, parseHTML, onError}) {
    const {serializeAnnotations} = utilities;
    let active = true;

    // Put blocks where the template has a placeholder inside a paragraph.
    function place(node, token, html) {
        const doc = node.ownerDocument;
        const blocks = [...parseHTML(html).body.childNodes].filter(n => n.nodeType === 1);
        const [before, after] = node.data.split(token);
        const rest = doc.createTextNode(after);
        node.data = before;
        node.after(rest);
        const paragraph = node.parentNode.closest('p');
        if (blocks[0]?.localName === 'p') node.after(...doc.importNode(blocks.shift(), true).childNodes);
        if (!blocks.length) return;
        if (!paragraph) {
            rest.before(...blocks.map(block => doc.importNode(block, true)));
            return;
        }
        // Whatever the template has after the placeholder follows the blocks.
        const tail = paragraph.cloneNode(false);
        while (rest.nextSibling) tail.append(rest.nextSibling);
        tail.prepend(rest);
        let last = paragraph;
        for (const block of blocks) {
            const copy = doc.importNode(block, true);
            last.after(copy);
            last = copy;
        }
        if (tail.textContent.trim()) last.after(tail);
        if (!paragraph.textContent.trim() && !paragraph.querySelector('img')) paragraph.remove();
    }

    // Quoted text cannot hold a formula. Continue the quote after it. Outside of a
    // blockquote, Zotero then turns the parts into plain text by its own rules.
    function placeQuote(node, token, html) {
        const quote = node.parentNode, doc = node.ownerDocument;
        const [before, after] = node.data.split(token);
        const parts = [];
        const add = content => {
            if (parts.at(-1)?.localName !== quote.localName || parts.at(-1).className !== quote.className) parts.push(quote.cloneNode(false));
            parts.at(-1).append(content);
        };
        if (before) add(before);
        [...parseHTML(html).body.childNodes].filter(n => n.nodeType === 1).forEach((block, i) => {
            if (i) add(doc.createElement('br'));
            for (const child of block.localName === 'pre' ? [block] : [...block.childNodes]) {
                if (child.nodeType === 1 && child.classList.contains('math')) {
                    const math = doc.createElement('span');
                    math.className = 'math';
                    math.textContent = child.localName === 'pre' ?
                        '$\\displaystyle ' + child.textContent.slice(2, -2) + '$' : child.textContent;
                    parts.push(math);
                } else {
                    add(doc.importNode(child, true));
                }
            }
        });
        if (after) add(after);
        // The note editor drops spaces at the ends of quoted text.
        quote.replaceWith(...parts.flatMap(part => {
            if (part.className === 'math') return [part];
            const [, start, end] = /^(\s*)[^]*?(\s*)$/.exec(part.textContent);
            return [start, part, end].filter(Boolean);
        }));
    }

    function patched(annotations, ...args) {
        if (!active) return serializeAnnotations.call(utilities, annotations, ...args);
        try {
            const fills = [];
            const hold = (html, put) => {
                const token = 'MDNOTE' + Math.random().toString(36).slice(2) + 'X';
                fills.push({token, html, put});
                return token;
            };
            const held = annotations.map(annotation => {
                if (!annotation.tags?.some(tag => tag.name === '#md')) return annotation;
                const quote = annotation.text && quoteMarkdown(annotation.text);
                return {
                    ...annotation,
                    ...annotation.comment?.trim() && {comment: hold(convert(annotation.comment), place)},
                    ...quote && {text: hold(convert(quote), placeQuote)}
                };
            });
            if (!fills.length) return serializeAnnotations.call(utilities, annotations, ...args);
            const result = serializeAnnotations.call(utilities, held, ...args);
            const doc = parseHTML(result.html);
            for (const {token, html, put} of fills) {
                const walker = doc.createTreeWalker(doc.body, 4);
                const found = [];
                while (walker.nextNode()) if (walker.currentNode.data.includes(token)) found.push(walker.currentNode);
                for (const node of found) put(node, token, html);
            }
            return {...result, html: doc.body.innerHTML};
        } catch (e) {
            onError(e);
            return serializeAnnotations.call(utilities, annotations, ...args);
        }
    }
    utilities.serializeAnnotations = patched;
    return () => {
        active = false;
        if (utilities.serializeAnnotations === patched) delete utilities.serializeAnnotations;
    };
}
