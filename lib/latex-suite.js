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
    function configure(latex, typst) {
        const compiled = [...latex, ...typst].map(rule => ({
            ...rule, pattern: rule.regex ? new RegExp('(?:' + rule.trigger + ')$', rule.flags) : null
        }));
        rules = compiled.sort((a, b) => b.priority - a.priority || b.trigger.length - a.trigger.length);
        customLatex = latex.length > 0;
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

    function match(before, key, after) {
        const edit = custom(before, key, after);
        if (edit) return edit;
        if (key) return customLatex ? undefined : expand(before, key);
        const next = /^\}(?:\^?\{)?/.exec(after);
        if (next && inMath(before)) return { jump: next[0].length };
    }
    return { match, expand, inMath, configure, custom, context };
})();
