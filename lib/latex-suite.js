// Literal triggers only. A setting is a line of text, never executable code.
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
    const builtins = {latex: defaults(latex), typst: defaults(typst)};
    function compile(source) {
        const rules = new Map(), endings = new Set();
        for (const [i, line] of source.split(/\r?\n/).entries()) {
            if (!line.trim()) continue;
            const parts = /^(\S{1,32})[ \t]+(.+)$/.exec(line);
            if (!parts || !parts[2].trim() || rules.has(parts[1])) {
                throw new Error('第 ' + (i + 1) + ' 行格式有误或触发词重复');
            }
            const [, trigger, template] = parts;
            const stops = [];
            let removed = 0;
            const text = template.replace(/\$(\d+)/g, (token, n, index) => {
                stops.push({id: Number(n), start: index - removed, length: 0});
                removed += token.length;
                return '';
            });
            stops.sort((a,b) => a.id - b.id);
            rules.set(trigger, {text, stops});
            endings.add(trigger.at(-1));
        }
        return {rules, endings};
    }
    let tables;
    function configure(a = builtins.latex, b = builtins.typst) {
        tables = {latex: compile(a), typst: compile(b)};
    }
    configure();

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

    function match(before, key, after = '') {
        if (!key) {
            const next = /^\}(?:\^?\{)?/.exec(after);
            if (next && ['n','M'].includes(context(before))) return {jump: next[0].length};
            return;
        }
        // A separator after a control word must not invalidate the closing $.
        if (key === '$' && /\\[a-zA-Z]+ $/.test(before) && context(before) === 'n') {
            return {remove: 1, text: '$'};
        }
        if (!tables.latex.endings.has(key) && !tables.typst.endings.has(key)) return;
        const mode = context(before);
        const table = ['n','M'].includes(mode) ? tables.latex :
            ['inline','display'].includes(mode) ? tables.typst : null;
        if (!table?.endings.has(key)) return;
        const input = before.slice(-31) + key;
        for (let i = 0; i < input.length; i++) {
            const trigger = input.slice(i);
            const rule = table.rules.get(trigger);
            if (!rule) continue;
            const prefix = before.slice(0, before.length + 1 - trigger.length);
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
    return {match, configure, builtins, compile};
})();
