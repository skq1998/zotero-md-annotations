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

    function context(prefix) {
        let math = '', code = '', typst = false;
        for (const found of prefix.matchAll(/\\[\s\S]|\x60+|~{3,}|\${1,2}|\n/g)) {
            const token = found[0];
            if (code) {
                if (typst && code.length >= 3 && (token === '$' || token === '$$')) {
                    math = math ? '' : token;
                }
                if (token === code) { code = math = ''; typst = false; }
            } else if (token === math || (math === '$' && token === '\n')) {
                math = '';
            } else if (!math && token[0] === '$') {
                math = token;
            } else if (!math && (token[0] === '\x60' || token[0] === '~')) {
                code = token;
                const start = prefix.slice(found.index + token.length);
                typst = token.length >= 3 ? /^typst(?:\s|$)/.test(start) : /^typst:/.test(start);
            }
        }
        // Avoid expanding text inside common LaTeX prose commands.
        if (code) return !typst ? 'code' : code.length < 3 ? 'inline' : math ? 'display' : 'codeblock';
        if (!math) return 't';
        return /\\(?:text\w*|operatorname|mathrm)\{[^{}]*$/.test(prefix) ? 'T' : math === '$' ? 'n' : 'M';
    }

    function inMath(prefix) {
        return ['n', 'M'].includes(context(prefix));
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

    let rules = [], customLatex = false;
    let jumps = new WeakMap();
    function configure(latex, typst) {
        const compiled = [...latex, ...typst].map(rule => ({
            ...rule, pattern: rule.regex ? new RegExp('(?:' + rule.trigger + ')$', rule.flags) : null
        }));
        rules = compiled.sort((a, b) => b.priority - a.priority || b.trigger.length - a.trigger.length);
        customLatex = latex.length > 0;
        jumps = new WeakMap();
    }

    function fill(rule, match) {
        let text = '', last = 0, index = 0;
        const stops = [];
        const tokens = rule.kind ? /#CURSOR/g : /\[\[(\d+)\]\]|\$\{(\d+):([^{}]*)\}|\$(\d+)/g;
        for (const token of rule.replacement.matchAll(tokens)) {
            text += rule.replacement.slice(last, token.index);
            if (token[1]) text += match[Number(token[1]) + 1] ?? '';
            else {
                const value = token[3] || '';
                stops.push({ id: Number(token[2] ?? token[4] ?? index++), start: text.length, length: value.length });
                text += value;
            }
            last = token.index + token[0].length;
        }
        text += rule.replacement.slice(last);
        stops.sort((a, b) => a.id - b.id);
        return { text, stops };
    }

    function custom(before, key, after = '') {
        const input = before + key;
        let mode;
        for (const rule of rules) {
            if (rule.options.includes('A') !== !!key) continue;
            const match = rule.pattern ? rule.pattern.exec(input.slice(-256)) :
                input.endsWith(rule.trigger) ? [rule.trigger] : null;
            if (!match?.[0]) continue;
            const prefix = input.slice(0, -match[0].length);
            mode ??= context(before);
            if (rule.kind) {
                if (rule.kind !== mode) continue;
            } else {
                if (!['m','M','n','t','T'].includes(mode)) continue;
                if (!rule.options.includes(mode) && !('Mn'.includes(mode) && rule.options.includes('m'))) continue;
                if (rule.options.includes('w') && (/[\p{L}\d_]$/u.test(prefix) || /^[\p{L}\d_]/u.test(after))) continue;
            }
            return { remove: match[0].length - key.length, ...fill(rule, match) };
        }
    }

    // Store positions relative to unchanged suffixes so input before the next
    // placeholder (including a longer replacement) does not invalidate its offset.
    function advance(editor, sel) {
        const queue = jumps.get(editor);
        if (!queue?.length) return false;
        const stop = queue.shift();
        const text = editor.textContent;
        const pos = text.length - stop.tail;
        if (pos < 0 || text.slice(pos, pos + stop.check.length) !== stop.check) {
            jumps.delete(editor);
            return false;
        }
        const walker = editor.ownerDocument.createTreeWalker(editor, 4);
        let cursor = 0, node;
        while ((node = walker.nextNode())) {
            if (pos >= cursor && pos + stop.length <= cursor + node.length) {
                sel.collapse(node, pos - cursor);
                if (stop.length) sel.extend(node, pos - cursor + stop.length);
                return true;
            }
            cursor += node.length;
        }
        return false;
    }

    function handle(event, editor) {
        if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
            event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        const tab = event.key === 'Tab' && !event.shiftKey;
        const key = tab ? '' : event.key;
        if (!tab && (key.length !== 1 || (!rules.length && !triggers.some(t => t.endsWith(key))))) return;
        const doc = editor.ownerDocument;
        const sel = doc.defaultView.getSelection();
        const node = sel.anchorNode, offset = sel.anchorOffset;
        if (node?.nodeType !== 3 || !editor.contains(node)) return;
        const consume = () => {
            event.preventDefault();
            event.stopImmediatePropagation();
        };
        if (tab && advance(editor, sel)) return consume();
        if (!sel.isCollapsed) return;
        const local = node.data.slice(0, offset);
        if (!tab && !rules.some(rule => rule.options.includes('A') &&
            (rule.pattern || (local.slice(-rule.trigger.length) + key).endsWith(rule.trigger))) &&
            (customLatex || !triggers.some(t => (local.slice(-2) + key).endsWith(t)))) return;
        const range = doc.createRange();
        range.selectNodeContents(editor);
        range.setEnd(node, offset);
        let before = local;
        if (node !== editor.firstChild) {
            const fragment = range.cloneContents();
            fragment.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
            fragment.querySelectorAll('div,p').forEach(block => block.prepend('\n'));
            before = fragment.textContent;
        }
        const after = node.data.slice(offset);
        const edit = custom(before, key, after) || (!customLatex && !tab && expand(before, key));
        if (!edit) {
            if (!tab || !inMath(before)) return;
            const match = /^\}(?:\^?\{)?/.exec(after);
            if (!match) return;
            sel.collapse(node, offset + match[0].length);
            return consume();
        }
        if (edit.remove > offset) return;
        const tail = editor.textContent.length - range.toString().length;
        sel.collapse(node, offset - edit.remove);
        sel.extend(node, offset);
        if (!doc.execCommand('insertText', false, edit.text)) {
            sel.collapse(node, offset);
            return;
        }
        if (edit.stops?.length) {
            const flat = edit.text.replace(/[\r\n]/g, '');
            const stops = edit.stops.map(stop => {
                const start = edit.text.slice(0, stop.start).replace(/[\r\n]/g, '').length;
                return { tail: tail + flat.length - start, length: stop.length, check: flat.slice(start, start + 8) };
            });
            jumps.set(editor, stops);
            advance(editor, sel);
        } else if (edit.back && sel.anchorOffset >= edit.back) {
            sel.collapse(sel.anchorNode, sel.anchorOffset - edit.back);
        }
        consume();
    }
    return { handle, expand, inMath, configure, custom, context, reset: editor => jumps.delete(editor) };
})();
