// Standalone math completion. Settings contain data only, never executable code.
var LatexSuite = (() => {
    const greek = {
        a:'alpha', b:'beta', g:'gamma', G:'Gamma', d:'delta', D:'Delta', e:'epsilon',
        z:'zeta', h:'eta', t:'theta', T:'Theta', i:'iota', k:'kappa', l:'lambda',
        L:'Lambda', m:'mu', n:'nu', x:'xi', X:'Xi', p:'pi', P:'Pi', r:'rho',
        s:'sigma', S:'Sigma', u:'upsilon', U:'Upsilon', f:'phi', F:'Phi', c:'chi',
        y:'psi', Y:'Psi', w:'omega', W:'Omega', v:'varepsilon', j:'varphi', q:'tau'
    };
    const latex = {
        oo:'\\infty ', '->':'\\to ', '=>':'\\Rightarrow ', '!=':'\\neq ', '<=':'\\leq ',
        '>=':'\\geq ', '+-':'\\pm ', '~~':'\\approx ', '**':'\\cdot ', xx:'\\times ',
        sr:'^{2}', cb:'^{3}', rd:'^{$0}$1', '__':'_{$0}$1', sq:'\\sqrt{$0}$1',
        '//':'\\frac{$0}{$1}$2', ff:'\\frac{$0}{$1}$2', sum:'\\sum_{$0}^{$1}$2',
        int:'\\int_{$0}^{$1}$2', prod:'\\prod_{$0}^{$1}$2', lim:'\\lim_{$0}$1',
        bar:'\\bar{$0}$1', hat:'\\hat{$0}$1', vec:'\\vec{$0}$1', dot:'\\dot{$0}$1',
        ddot:'\\ddot{$0}$1', til:'\\tilde{$0}$1', bf:'\\mathbf{$0}$1', bb:'\\mathbb{$0}$1',
        cal:'\\mathcal{$0}$1', rm:'\\mathrm{$0}$1', txt:'\\text{$0}$1', pd:'\\partial ',
        nab:'\\nabla ', bra:'\\langle $0\\rvert$1', ket:'\\lvert $0\\rangle$1',
        brk:'\\langle $0\\mid $1\\rangle$2', abs:'\\left|$0\\right|$1',
        norm:'\\left\\lVert $0\\right\\rVert$1', sin:'\\sin ', cos:'\\cos ', tan:'\\tan ',
        exp:'\\exp ', log:'\\log ', ln:'\\ln '
    };
    const typst = {
        oo:'infinity ', '->':'arrow.r ', '=>':'arrow.r.double ', '!=':'eq.not ',
        sr:'^2', cb:'^3', rd:'^($0)$1', '__':'_($0)$1', sq:'sqrt($0)$1',
        '//':'frac($0, $1)$2', ff:'frac($0, $1)$2', sum:'sum_($0)^($1)$2',
        int:'integral_($0)^($1)$2', hat:'hat($0)$1', vec:'arrow($0)$1',
        bar:'overline($0)$1', abs:'abs($0)$1', norm:'norm($0)$1', pd:'diff '
    };
    for (const [key, name] of Object.entries(greek)) {
        latex['@' + key] = '\\' + name + ' ';
        typst['@' + key] = ({varepsilon:'epsilon.alt', varphi:'phi.alt'})[name] || name;
        typst['@' + key] += ' ';
    }
    const defaults = rules => Object.entries(rules).map(([k,v]) => k + ' ' + v).join('\n');
    const builtins = {latex: defaults(latex) + '\nre:([0-9])rt \\sqrt[[[0]]]{$0}$1', typst: defaults(typst)};
    // Compile once. Restrict user patterns to simple atoms and captures. One
    // repeated atom is allowed, never a repeated group or a backreference.
    function patternFor(pattern, line) {
        if (/\\[\[\]]/.test(pattern)) throw new Error('第 ' + line + ' 行不支持转义方括号');
        const atoms = pattern.match(/\\.|\[[^\]]+\]|./gu) || [];
        let repeats = 0, groups = 0;
        for (const [i, atom] of atoms.entries()) {
            if (atom === '(') groups++;
            if (atom === '+' || atom === '*') {
                if (++repeats > 1 || atoms[i-1] === ')') throw new Error('第 ' + line + ' 行不支持此重复模式');
            }
            if (/^[?|{}^$]$|^\\[0-9k]/.test(atom)) throw new Error('第 ' + line + ' 行含不支持的正则语法');
        }
        try {
            const regex = new RegExp('(?:' + pattern + ')$', 'u');
            if (!regex.test('')) return {regex, groups};
        } catch {}
        throw new Error('第 ' + line + ' 行正则无效或能匹配空串');
    }

    function fill(template, captures = []) {
        const stops = [];
        let text = '', offset = 0;
        for (const m of template.matchAll(/\[\[(\d+)\]\]|\$(\d+)/g)) {
            text += template.slice(offset, m.index);
            if (m[1]) text += captures[Number(m[1]) + 1] ?? '';
            else stops.push({id: Number(m[2]), start: text.length, length: 0});
            offset = m.index + m[0].length;
        }
        stops.sort((a,b) => a.id - b.id);
        return {text: text + template.slice(offset), stops};
    }

    function compile(source) {
        const rules = new Map(), endings = new Set(), patterns = [], seen = new Set();
        for (const [i, line] of source.split(/\r?\n/).entries()) {
            if (!line.trim()) continue;
            const parts = /^(re:\S{1,96}|\S{1,32})[ \t]+(.+)$/.exec(line);
            if (!parts || !parts[2].trim() || seen.has(parts[1])) {
                throw new Error('第 ' + (i + 1) + ' 行格式有误或触发词重复');
            }
            const [, trigger, template] = parts;
            seen.add(trigger);
            if (trigger.startsWith('re:')) {
                const {regex, groups} = patternFor(trigger.slice(3), i + 1);
                for (const m of template.matchAll(/\[\[(\d+)\]\]/g)) {
                    if (Number(m[1]) >= groups) throw new Error('第 ' + (i + 1) + ' 行捕获组不存在');
                }
                const ending = /[a-zA-Z]$/.test(trigger) && !trigger.includes('\\') ? trigger.at(-1) : null;
                patterns.push({regex, template, ending});
            } else {
                rules.set(trigger, fill(template));
                endings.add(trigger.at(-1));
            }
        }
        for (const {ending} of patterns) endings.add(ending);
        return {rules, endings, patterns};
    }
    let tables;
    function configure(a = builtins.latex, b = builtins.typst) {
        tables = {latex: compile(a), typst: compile(b)};
    }
    configure();

    function context(prefix, bounds) {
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
                if (bounds) bounds.start = found.index + token.length;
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

    const symbols = new Set([...Object.values(greek), 'vartheta', 'varrho', 'varpi', 'varsigma', 'varkappa']);
    const accents = {hat:'hat', bar:'bar', vec:'vec', dot:'dot', ddot:'ddot', tilde:'tilde',
        bm:'boldsymbol', bb:'mathbb', bf:'mathbf', cal:'mathcal'};
    const suffix = new RegExp('(' + Object.keys(accents).sort((a,b) => b.length-a.length).join('|') + ')$');
    const accentEnd = /\\(?:hat|bar|vec|dot|ddot|tilde|boldsymbol|mathbb|mathbf|mathcal)$/;

    // Return the start of the final variable, including nested accents.
    function variable(s, depth = 0) {
        if (depth > 8) return -1;
        if (s.endsWith('}')) {
            const inner = variable(s.slice(0, -1), depth + 1);
            if (inner < 1 || s[inner - 1] !== '{') return -1;
            return accentEnd.exec(s.slice(0, inner - 1))?.index ?? -1;
        }
        const macro = /\\([a-zA-Z]+) ?$/.exec(s);
        if (macro) return symbols.has(macro[1]) ? macro.index : -1;
        return /[a-zA-Z]$/.test(s) && !/[_^]$/.test(s.slice(0,-1)) ? s.length - 1 : -1;
    }

    function subscript(s, digit) {
        const sub = /_\{(\d+)\}$/.exec(s);
        const base = sub ? s.slice(0, sub.index) : s;
        const start = variable(base);
        if (start < 0) {
            if (!sub && /\\[a-zA-Z]+$/.test(s)) return {remove: 0, text: ' ' + digit};
            return;
        }
        const spacing = base.endsWith(' ') ? 1 : 0;
        return {remove: spacing + (sub?.[0].length || 0), text: '_{' + (sub?.[1] || '') + digit + '}'};
    }

    function decorate(input) {
        const name = suffix.exec(input)?.[0];
        if (!name) return;
        const base = input.slice(0, -name.length);
        const start = variable(base);
        if (start < 0) return;
        return {remove: input.length - start - 1,
            text: '\\' + accents[name] + '{' + base.slice(start).trimEnd() + '}'};
    }

    const pairs = {')':'(', ']':'[', '}':'{'};
    function numeratorStart(s) {
        const stack = [];
        for (let i = s.length - 1; i >= 0; i--) {
            const ch = s[i];
            if (s[i-1] === '\\' && /[()[\]{}$]/.test(ch)) { i--; continue; }
            if (pairs[ch]) stack.push(pairs[ch]);
            else if ('([{'.includes(ch)) {
                if (!stack.length) return i + 1;
                if (stack.pop() !== ch) return -1;
            } else if (ch === '$' || ch === '\n') return stack.length ? -1 : i + 1;
            else if (!stack.length && /[\s+\-=<>&/,;]/.test(ch)) {
                if (ch === ' ') {
                    const word = /\\([a-zA-Z]+)$/.exec(s.slice(0,i));
                    if (word && (symbols.has(word[1]) || word[1] === 'cdot')) continue;
                }
                return i + 1;
            }
        }
        return stack.length ? -1 : 0;
    }

    function fraction(s, selected) {
        const start = selected ? 0 : numeratorStart(s);
        if (start < 0 || start === s.length) return;
        let value = s.slice(start).trimEnd();
        if (!value || /[\\/^_]$/.test(value) || /\$|\n/.test(value)) return;
        if (value.startsWith('(') && value.endsWith(')')) {
            let depth = 0;
            for (let i = 0; i < value.length; i++) {
                if (value[i] === '(') depth++;
                if (value[i] === ')' && --depth === 0) {
                    if (i === value.length - 1) value = value.slice(1,-1);
                    break;
                }
            }
        }
        const text = '\\frac{' + value + '}{}';
        const stops = [text.length - 1, text.length];
        if (!value) stops.unshift(6);
        return {remove: s.length - start, text, stops: stops.map(start => ({start, length: 0}))};
    }

    // Ignore units, chemical formulae and prose even inside nested braces.
    function excluded(s, division) {
        let depth = 0;
        for (let i = s.length - 1; i >= 0; i--) {
            if (s[i] === '}') depth++;
            if (s[i] !== '{') continue;
            if (depth) { depth--; continue; }
            const head = s.slice(Math.max(0, i-40), i);
            if (/\\(?:text\w*|operatorname|mathrm|ce|pu|label|begin|end)$/.test(head) ||
                (division && head.endsWith('^'))) return true;
        }
        return false;
    }

    function accepts(key) {
        return /[0-9/$]/.test(key) || suffixEndings.has(key) ||
            tables.latex.endings.has(key) || tables.typst.endings.has(key) ||
            tables.latex.endings.has(null) || tables.typst.endings.has(null);
    }
    const suffixEndings = new Set(Object.keys(accents).map(name => name.at(-1)));

    function match(before, key, after = '', selected = '') {
        if (selected && key !== '/') return;
        if (!key) {
            const next = /^\}(?:\^?\{)?/.exec(after);
            if (next && ['n','M'].includes(context(before))) return {jump: next[0].length};
            return;
        }
        // A separator after a control word must not invalidate the closing $.
        if (key === '$' && /\\[a-zA-Z]+ $/.test(before) && context(before) === 'n') {
            return {remove: 1, text: '$'};
        }
        const smart = /[0-9/]/.test(key) || suffix.test(before.slice(-5) + key);
        if (!accepts(key)) return;
        const bounds = {};
        const mode = context(before, bounds);
        const table = ['n','M'].includes(mode) ? tables.latex :
            ['inline','display'].includes(mode) ? tables.typst : null;
        if (!table) return;
        const math = before.slice(bounds.start || 0);
        if (!(table.endings.has(key) || table.endings.has(null) || (table === tables.latex && smart))) return;
        if (table === tables.latex && excluded(math, key === '/')) return;
        if (selected) return table === tables.latex ? fraction(selected, true) : undefined;
        const tail = math.slice(-192);
        for (const {regex, template, ending} of table.patterns) {
            if (ending && ending !== key) continue;
            const found = regex.exec(tail + key);
            if (found) return {remove: found[0].length - 1, ...fill(template, found)};
        }
        if (table === tables.latex && smart) {
            const edit = key === '/' ? fraction(math, false) :
                /[0-9]/.test(key) ? subscript(tail, key) : decorate(tail + key);
            if (edit) return edit;
        }
        if (!table.endings.has(key)) return;
        const input = before.slice(-31) + key;
        for (let i = 0; i < input.length; i++) {
            const trigger = input.slice(i);
            const rule = table.rules.get(trigger);
            if (!rule) continue;
            const prefix = before.slice(0, before.length + 1 - trigger.length);
            if (trigger === 'til' && table === tables.latex && variable(prefix.slice(-192)) >= 0) return;
            if (/^[a-zA-Z]/.test(trigger)) {
                if (/\\[a-zA-Z]*$/.test(prefix)) return;
                if (!['sr','cb','rd'].includes(trigger) && /[a-zA-Z]$/.test(prefix)) return;
            }
            if (mode === 'n' && after.startsWith('$') && /\\[a-zA-Z]+ $/.test(rule.text) && !rule.stops.length) {
                return {remove: trigger.length - 1, text: rule.text.trimEnd()};
            }
            return {remove: trigger.length - 1, ...rule};
        }
    }
    return {match, accepts, configure, builtins, compile};
})();
