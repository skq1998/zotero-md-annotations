// Standalone math snippets. No Zotero, KaTeX, or preview state required.
var LatexSuite = (() => {
    // | marks the initial caret. Tab advances across }{ and }.
    const snippets = {
        '@a': '\\alpha ', '@b': '\\beta ', '@g': '\\gamma ', '@G': '\\Gamma ',
        '@d': '\\delta ', '@D': '\\Delta ', '@e': '\\epsilon ', '@t': '\\theta ',
        '@l': '\\lambda ', '@m': '\\mu ', '@p': '\\pi ', '@r': '\\rho ',
        '@s': '\\sigma ', '@S': '\\Sigma ', '@f': '\\phi ', '@w': '\\omega ',
        '@W': '\\Omega ', 'oo': '\\infty ', '->': '\\to ', '=>': '\\Rightarrow ',
        '!=': '\\neq ', '<=': '\\leq ', '>=': '\\geq ', '+-': '\\pm ',
        'sr': '^{2}', 'cb': '^{3}', 'rd': '^{|}', '__': '_{|}',
        'sq': '\\sqrt{|}', '//': '\\frac{|}{}', 'sum': '\\sum_{|}^{}',
        'int': '\\int_{|}^{}', 'lim': '\\lim_{|}', 'bar': '\\bar{|}',
        'hat': '\\hat{|}', 'vec': '\\vec{|}'
    };
    const triggers = Object.keys(snippets).sort((a, b) => b.length - a.length);

    function inMath(prefix) {
        let math = '', code = '';
        for (const [token] of prefix.matchAll(/\\[\s\S]|\x60+|~{3,}|\${1,2}|\n/g)) {
            if (code) {
                if (token === code) code = '';
            } else if (token === math || (math === '$' && token === '\n')) {
                math = '';
            } else if (!math && token[0] === '$') {
                math = token;
            } else if (!math && (token[0] === '\x60' || token[0] === '~')) {
                code = token;
            }
        }
        // Avoid expanding text inside common LaTeX prose commands.
        return !!math && !/\\(?:text\w*|operatorname|mathrm)\{[^{}]*$/.test(prefix);
    }

    function expand(before, key) {
        const input = before + key;
        const trigger = triggers.find(t => input.endsWith(t));
        if (!trigger) return;
        const prefix = input.slice(0, -trigger.length);
        if (/\\[a-zA-Z]*$/.test(prefix) && /^[a-z]/.test(trigger)) return;
        if (/^[a-z]/.test(trigger) && !['sr', 'cb', 'rd'].includes(trigger)
            && /[a-zA-Z]$/.test(prefix)) return;
        if (!inMath(prefix)) return;
        const template = snippets[trigger];
        const text = template.replace('|', '');
        const caret = template.includes('|') ? template.indexOf('|') : text.length;
        return { remove: trigger.length - 1, text, back: text.length - caret };
    }

    function handle(event, editor) {
        if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
            event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        const key = event.key;
        const tab = key === 'Tab' && !event.shiftKey;
        if (!tab && (key.length !== 1 || !triggers.some(t => t.endsWith(key)))) return;
        const doc = editor.ownerDocument;
        const sel = doc.defaultView.getSelection();
        const node = sel.anchorNode, offset = sel.anchorOffset;
        if (!sel.isCollapsed || node?.nodeType !== 3 || !editor.contains(node)) return;
        const local = node.data.slice(0, offset);
        if (!tab && !triggers.some(t => (local.slice(-2) + key).endsWith(t))) return;
        const range = doc.createRange();
        range.selectNodeContents(editor);
        range.setEnd(node, offset);
        const fragment = range.cloneContents();
        fragment.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        fragment.querySelectorAll('div,p').forEach(block => block.prepend('\n'));
        const before = fragment.textContent;
        if (tab) {
            const match = /^\}(?:\^?\{)?/.exec(node.data.slice(offset));
            if (!match || !inMath(before)) return;
            sel.collapse(node, offset + match[0].length);
        } else {
            const edit = expand(before, key);
            if (!edit || edit.remove > offset) return;
            // Keep the host editor's undo stack and normal input/save events.
            sel.collapse(node, offset - edit.remove);
            sel.extend(node, offset);
            if (!doc.execCommand('insertText', false, edit.text)) {
                sel.collapse(node, offset);
                return;
            }
            if (edit.back && sel.anchorOffset >= edit.back) {
                sel.collapse(sel.anchorNode, sel.anchorOffset - edit.back);
            }
        }
        event.preventDefault();
        event.stopImmediatePropagation();
    }
    return { handle, expand, inMath };
})();
