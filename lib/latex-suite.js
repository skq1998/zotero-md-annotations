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
        parn:'\\frac{\\partial^{${0:n}} ${1:y}}{\\partial ${2:x}^{$0}}$3',
        ddt:'\\frac{d}{dt}', ddx:'\\frac{d}{dx}', dv:'\\frac{d ${0:y}}{d ${1:x}}$2',
        dint:'\\int_{${0:a}}^{${1:b}} $2\\,d${3:x}$4', oint:'\\oint_{$0} $1',
        iint:'\\iint_{$0} $1', iiint:'\\iiint_{$0} $1',
        exp:'\\exp ', log:'\\log ', ln:'\\ln '
    };
    const typst = {
        oo:'infinity ', '->':'arrow.r ', '=>':'arrow.r.double ', '!=':'eq.not ',
        sr:'^2', cb:'^3', rd:'^($0)$1', '__':'_($0)$1', sq:'sqrt($0)$1',
        '//':'frac($0, $1)$2', ff:'frac($0, $1)$2', sum:'sum_($0)^($1)$2',
        int:'integral_($0)^($1)$2', hat:'hat($0)$1', vec:'arrow($0)$1',
        bar:'overline($0)$1', abs:'abs($0)$1', norm:'norm($0)$1', pd:'partial ',
        '<=':'lt.eq ', '>=':'gt.eq ', '+-':'plus.minus ', '~~':'approx ', '**':'dot.op ', xx:'times ',
        dot:'dot($0)$1', til:'tilde($0)$1', bf:'bold($0)$1', bb:'bb($0)$1',
        cal:'cal($0)$1', rm:'upright($0)$1', nab:'nabla ',
        prod:'product_($0)^($1)$2', lim:'lim_($0)$1',
        parn:'frac(partial^(${0:n}) ${1:y}, partial ${2:x}^($0))$3',
        ddt:'frac(dif, dif t)', ddx:'frac(dif, dif x)', dv:'frac(dif ${0:y}, dif ${1:x})$2',
        dint:'integral_(${0:a})^(${1:b}) $2 dif ${3:x}$4',
        oint:'integral.cont_($0) $1', iint:'integral.double_($0) $1', iiint:'integral.triple_($0) $1',
        bra:'⟨$0|$1', ket:'|$0⟩$1', brk:'⟨$0|$1⟩$2'
    };
    for (const [key, name] of Object.entries(greek)) {
        latex['@' + key] = '\\' + name + ' ';
        typst['@' + key] = ({varepsilon:'epsilon.alt', varphi:'phi.alt'})[name] || name;
        typst['@' + key] += ' ';
    }
    const defaults = rules => Object.entries(rules).map(([k,v]) => k + ' ' + v).join('\n');
    const builtins = {
        latex: defaults(latex) + '\nre:([0-9])rt \\sqrt[[[0]]]{$0}$1',
        typst: defaults(typst) + '\nre:([0-9])rt root([[0]], $0)$1'
    };
    function invalid(line, reason) {
        return Object.assign(new Error('第 ' + line + ' 行' + reason), {line, reason});
    }

    // Compile once. Restrict user patterns to simple atoms and captures. One
    // repeated atom is allowed, never a repeated group or a backreference.
    function patternFor(pattern, line) {
        if (/\\[\[\]]/.test(pattern)) throw invalid(line, '不支持转义方括号');
        const atoms = pattern.match(/\\.|\[[^\]]+\]|./gu) || [];
        let repeats = 0, groups = 0;
        for (const [i, atom] of atoms.entries()) {
            if (atom === '(') groups++;
            if (atom === '+' || atom === '*') {
                if (++repeats > 1 || atoms[i-1] === ')') throw invalid(line, '不支持此重复模式');
            }
            if (/^[?|{}^$]$|^\\[0-9kbB]/.test(atom)) throw invalid(line, '含不支持的正则语法');
        }
        try {
            const regex = new RegExp('(?:' + pattern + ')$', 'u');
            if (!regex.test('')) return {regex, groups};
        } catch {}
        throw invalid(line, '正则无效或能匹配空串');
    }

    function fill(template, captures = []) {
        const stops = [], defaults = new Map();
        const tokens = [...template.matchAll(/\[\[(\d+)\]\]|\$(?:(\d+)|\{(\d+):([^{}]*)\})/g)];
        for (const token of tokens) if (token[3]) defaults.set(Number(token[3]), token[4]);
        let text = '', offset = 0;
        for (const m of tokens) {
            text += template.slice(offset, m.index);
            if (m[1]) text += captures[Number(m[1]) + 1] ?? '';
            else {
                const id = Number(m[2] ?? m[3]);
                const value = defaults.get(id) || '';
                stops.push({id, start: text.length, length: value.length});
                text += value;
            }
            offset = m.index + m[0].length;
        }
        stops.sort((a,b) => a.id - b.id);
        return {text: text + template.slice(offset), stops};
    }

    const ruleLine = /^(re:\S{1,96}|\S{1,32})[ \t]+(.+)$/;
    function checkTemplate(template, groups, line) {
        for (const m of template.matchAll(/\[\[(\d+)\]\]/g)) {
            if (Number(m[1]) >= groups) throw invalid(line, '捕获组不存在');
        }
        const defaults = new Map();
        for (const m of template.matchAll(/\$(?:(\d+)|\{(?:(\d+):([^{}]*)\})?)/g)) {
            const id = Number(m[1] ?? m[2]);
            if (!Number.isSafeInteger(id)) throw invalid(line, '占位符格式有误');
            if (m[2] === undefined) continue;
            if (defaults.has(id) && defaults.get(id) !== m[3]) throw invalid(line, '同一占位符的默认值不同');
            defaults.set(id, m[3]);
        }
    }
    function compile(source) {
        if (typeof source !== 'string' || source.length > 65536) throw invalid(1, '超出规则数量或长度限制');
        const rules = new Map(), endings = new Set(), patterns = [], seen = new Set();
        for (const [i, line] of source.split(/\r?\n/).entries()) {
            if (!line.trim()) continue;
            const parts = ruleLine.exec(line);
            if (!parts || !parts[2].trim() || seen.has(parts[1])) {
                throw invalid(i + 1, '格式有误或触发词重复');
            }
            const [, trigger, template] = parts;
            if (seen.size >= 512 || template.length > 1024 ||
                (trigger.startsWith('re:') && patterns.length >= 32) ||
                (template.match(/\$(?:\d|\{\d)/g) || []).length > 64) {
                throw invalid(i + 1, '超出规则数量或长度限制');
            }
            seen.add(trigger);
            if (trigger.startsWith('re:')) {
                const {regex, groups} = patternFor(trigger.slice(3), i + 1);
                checkTemplate(template, groups, i + 1);
                const ending = /[a-zA-Z]$/.test(trigger) && !trigger.includes('\\') ? trigger.at(-1) : null;
                patterns.push({regex, template, ending});
            } else {
                checkTemplate(template, 0, i + 1);
                rules.set(trigger, fill(template));
                endings.add(trigger.at(-1));
            }
        }
        for (const {ending} of patterns) endings.add(ending);
        return {rules, endings, patterns, source};
    }
    const defaultOptions = {entry: true, subscript: true, fraction: true, accents: true, sizing: true, tabout: true};
    function readSettings(raw) {
        const record = value => value && typeof value === 'object' && !Array.isArray(value);
        const data = JSON.parse(raw);
        if (!record(data) || ['latex', 'typst'].some(k => k in data && typeof data[k] !== 'string') ||
            ('options' in data && (!record(data.options) ||
                Object.keys(defaultOptions).some(k => k in data.options && typeof data.options[k] !== 'boolean'))))
            throw new TypeError('Invalid math completion preferences');
        return data;
    }
    let tables, options;
    function configure(a = builtins.latex, b = builtins.typst, settings = {}) {
        tables = {latex: compile(a), typst: compile(b)};
        options = {...defaultOptions, ...settings};
    }
    // Build the reference only when explicitly requested. Return copies, so
    // searching or sorting cannot affect the live rules or expose editor text.
    function reference() {
        if (!tables) configure();
        const entries = table => table.source.split(/\r?\n/).filter(s => s.trim()).map(line => {
            const [, trigger, replacement] = ruleLine.exec(line);
            return {trigger, replacement};
        });
        const latex = [], typst = [
            {trigger: 'par + Tab', replacement: 'frac(partial y, partial x)'},
            {trigger: 'par2', replacement: 'frac(partial^(2) y, partial x^(2))'}
        ];
        const add = (trigger, replacement) => latex.push({trigger, replacement});
        if (options.entry) {
            add('mk', '$…$');
            add('dm', '$$\n…\n$$');
            add('¥¥ / ￥￥', '$…$');
            add('¥¥¥¥ / ￥￥￥￥', '$$…$$');
        }
        if (options.fraction) add('(a+b)/', '\\frac{a+b}{…}');
        if (options.subscript) add('x12', 'x_{12}');
        if (options.accents) {
            for (const [trigger, command] of Object.entries(accents)) add('x' + trigger, '\\' + command + '{x}');
        }
        if (options.sizing) add('(x/y)', '\\left(\\frac{x}{y}\\right)');
        if (options.tabout) add('Tab', '(x|) → (x)|');
        add('par + Tab', '\\frac{\\partial y}{\\partial x}');
        add('par2', '\\frac{\\partial^{2} y}{\\partial x^{2}}');
        latex.push(...entries(tables.latex));
        typst.push(...entries(tables.typst));
        return {latex, typst};
    }

    // Typst strings, nested comments and raw text can contain dollars. They
    // must not open or close a math scope, even when they continue on a new line.
    function scanTypst(line, prior, inline = false) {
        let math = inline || prior.math, comment = prior.comment || 0;
        let quote = prior.quote || false, raw = prior.raw || 0, start = 0, ignored = false;
        for (let i = 0; i < line.length; i++) {
            const c = line[i], next = line[i + 1];
            if (comment) {
                if (c === '/' && next === '*') { comment++; i++; }
                if (c === '*' && next === '/') { comment--; start = i + 2; i++; }
            } else if (raw) {
                if (c !== '\x60') continue;
                let n = 1;
                while (line[i + n] === '\x60') n++;
                if (n === raw) { raw = 0; start = i + n; }
                i += n - 1;
            } else if (c === '\\') {
                i++;
            } else if (c === '"') {
                quote = !quote;
                start = i + 1;
            } else if (!quote) {
                if (c === '/' && next === '/') { ignored = true; break; }
                if (c === '/' && next === '*') { comment = 1; i++; }
                if (c === '\x60') {
                    raw = 1;
                    while (line[i + raw] === c) raw++;
                    i += raw - 1;
                }
                if (c === '$' && !inline) {
                    math = !math;
                    start = i + 1;
                }
            }
        }
        const literal = !math || ignored || quote || comment || raw;
        return {fence: prior.fence, typst: true, math, comment, quote, raw, start,
            mode: literal ? 'code' : inline ? 'inline' : 'display'};
    }

    // Track block delimiters between lines. Only scope information, never the
    // note text, is retained by the editor's per-view cache.
    const prose = /\\(?:text\w*|operatorname|mathrm|mbox|ce|pu|label|begin|end|href|url|color|colorbox)\*?\s*$/;
    function scan(line, prior, fullLine = line) {
        const fence = /^(?: {0,3}>[ \t]?)* {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
        if (prior?.fence) {
            if (fence && fence[1][0] === prior.fence[0] &&
                fence[1].length >= prior.fence.length && !fence[2].trim()) return null;
            return prior.typst ? scanTypst(line, prior) : prior;
        }
        if (fence && !prior?.math)
            return {mode: 'code', fence: fence[1], typst: fence[2].trim() === 'typst', math: false};
        if (!prior && /^(?: {4}|\t)/.test(line)) return {mode: 'code'};
        if (!prior && !/[\x60$]/.test(line)) return null;
        let math = prior?.math || '', code = prior?.code || '', typst = false, start = 0;
        let textDepth = prior?.textDepth || 0, powerDepth = prior?.powerDepth || 0, comment = false;
        let proseDepth = prior?.proseDepth || 0;
        for (const found of line.matchAll(/\\.|\x60+|\${1,2}|[{}%]/g)) {
            const token = found[0];
            if (code) {
                if (token === code) { code = ''; typst = false; }
            } else if (math) {
                if (token === '%') { comment = true; break; }
                if (token === '{') {
                    const prefix = line.slice(Math.max(0, found.index - 48), found.index);
                    if (textDepth || prose.test(prefix)) textDepth++;
                    if (proseDepth || /\\(?:text\w*|mbox)\*?\s*$/.test(prefix)) proseDepth++;
                    if (powerDepth || /\^\s*$/.test(prefix)) powerDepth++;
                } else if (token === '}') {
                    if (textDepth) textDepth--;
                    if (proseDepth) proseDepth--;
                    if (powerDepth) powerDepth--;
                } else if (token === math && !textDepth) {
                    math = '';
                    powerDepth = 0;
                }
            } else if (token[0] === '$') {
                if (token === '$') {
                    // A price must not consume the opening $ of a later
                    // formula on the same line. Keep $2 + 3$ as math.
                    const rest = fullLine.slice(found.index + 1);
                    if (/^\s/.test(rest)) continue;
                    if (/^\d+(?:[.,]\d+)*(?=$|[\s，。！？、；：.,!?;:-])/.test(rest)) {
                        const end = rest.indexOf('$');
                        if (end < 0 || /\s/.test(rest[end - 1]) || /\d/.test(rest[end + 1])) continue;
                    }
                }
                math = token;
                start = found.index + token.length;
            } else if (token[0] === '\x60') {
                code = token;
                start = found.index + token.length;
                typst = token.length === 1 && line.startsWith('typst:', start);
                if (typst) start += 6;
            }
        }
        if (typst) {
            const result = scanTypst(line.slice(start), {}, true);
            return {...result, code, start: result.start + start};
        }
        if (code) return {mode: 'code', code};
        if (!math) return null;
        return {mode: math === '$' ? 'n' : 'M', math, start, textDepth, proseDepth, powerDepth, comment};
    }

    function advance(prior, line) {
        // A single-dollar formula ends on its own line. While priming a
        // long document only block math or code can affect the next line.
        if (!prior && !/\x60|\$\$|~~~/.test(line)) return null;
        const next = scan(line, prior);
        if (next?.fence) return next;
        if (next?.math === '$$') return {math: '$$', textDepth: next.textDepth,
            proseDepth: next.proseDepth, powerDepth: next.powerDepth};
        if (next?.code && line.trim()) return {code: next.code};
        return null;
    }

    // The IME follows the caret even while math is incomplete or live preview
    // is off. Unlike shortcuts, technical arguments such as \begin{aligned}
    // still need Latin input. Leave \text{...} and Typst strings to the user.
    function mathAt(line, offset, prior, lastLine = true) {
        const scope = scan(line.slice(0, offset), prior, line);
        if (!scope || scope.mode === 'code' || scope.comment || scope.proseDepth) return false;
        // Tabbing past an empty inline pair at EOF must relinquish the IME.
        if (lastLine && scope.mode === 'M' && scope.start > 0 && scope.start === line.length) return false;
        return true;
    }

    // Include the pending key for disambiguating prices (e.g. $1/), but
    // keep the scanner's offsets relative to the text before that key.
    function inputScope(line, prior, tail) {
        const end = tail.indexOf('\n');
        return scan(line, prior, line + (end < 0 ? tail : tail.slice(0, end)));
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
        return {remove: spacing + (sub?.[0].length || 0), text: '_{' + (sub?.[1] || '') + digit + '}',
            extendIndex: Boolean(sub)};
    }

    function decorate(input) {
        const name = suffix.exec(input)?.[0];
        if (!name) return;
        const base = input.slice(0, -name.length);
        // Keep simple indices and powers outside the decoration. In x_i
        // the intended variable is x, not the last letter of the subscript.
        const scripts = /(?:[_^](?:\{[^{}]*\}|\\[a-zA-Z]+|[a-zA-Z0-9])){1,2}$/.exec(base);
        const symbol = scripts ? base.slice(0, scripts.index) : base;
        const start = variable(symbol);
        if (start < 0) return;
        return {remove: input.length - start - 1,
            text: '\\' + accents[name] + '{' + symbol.slice(start).trimEnd() + '}' + (scripts?.[0] || '')};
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

    // Keep text shortcuts outside code, math, escaped commands and English words.
    function enterMath(before, key, after) {
        const pair = before.at(-1) + key;
        if (pair !== 'mk' && pair !== 'dm') return;
        const prefix = before.slice(0, -1);
        if (/[A-Za-z0-9_\\]$/.test(prefix)) return;
        if (pair === 'mk') return {remove: 1, text: '$$', back: 1};
        const line = /\S/.test(prefix.slice(prefix.lastIndexOf('\n') + 1)) ? '\n' : '';
        const end = after.startsWith('\n') ? '' : '\n';
        return {remove: 1, text: line + '$$\n\n$$' + end, back: 3 + end.length};
    }

    // A Chinese IME may commit the yen signs together or one at a time.
    // Reuse the same scope as mk/dm, including unfinished code and math.
    function matchYen(before, after, prior = null) {
        if (!tables) configure();
        if (!options.entry) return;
        const count = /[¥￥]+$/.exec(before.slice(-5))?.[0].length;
        if (!count || count === 3 || count > 4) return;
        const prefix = before.slice(0, -count);
        const scope = inputScope(prefix, prior, after);
        if (!scope) {
            if (count < 2 || prefix.endsWith('\\')) return;
            return {remove: count, text: '$'.repeat(count), caret: count / 2};
        }
        if (count > 2 || scope.comment || scope.textDepth || !['n', 'M'].includes(scope.mode)) return;
        const empty = scope.start > 0 && scope.start === prefix.length;
        if (scope.mode === 'n' && after.startsWith('$')) {
            if (!empty) return count === 1 ? {remove: 1, text: '', caret: 1} : undefined;
            if (after[1] !== '$') return {remove: count, text: '$$', caret: 1};
        }
        if (scope.mode === 'M' && (count === 1 || empty)) {
            const end = /^[ \t]*\n?\$\$/.exec(after);
            if (end) return {remove: count, text: '', caret: empty ? 0 : end[0].length};
        }
    }

    function tabout(before, after, mode) {
        if (!['n','M','T','inline','display'].includes(mode)) return;
        const close = /^[ \t]*(?:\}(?:\^?\{)?|\\(?:right\s*)?(?:[)\]]|\\?\}|\\?(?:rangle|rvert|rVert|rceil|rfloor|rbrack)\b|\|)|[)\]])/.exec(after);
        if (close) return {jump: close[0].length};
        if (mode === 'inline' && after.startsWith('`')) return {jump: 1};
        if (mode === 'M') {
            const end = /^[ \t]*\n?\$\$(?:\n)?/.exec(after);
            if (end) return {jump: end[0].length};
        }
        if (mode === 'n' && after.startsWith('$')) {
            if (/\\[a-zA-Z]+ $/.test(before)) return {remove: 1, text: '', back: -1};
            return {jump: 1};
        }
        if (mode === 'display') {
            const end = /^[ \t]*\$/.exec(after);
            if (end) return {jump: end[0].length};
        }
    }

    const large = /\\(?:[dt]?frac|sum|prod|i{1,3}nt|oint|lim|sqrt)(?![a-zA-Z])/;
    // Positions refer to the unmodified document. Never generate an unmatched
    // left/right pair, or resize an optional argument like the index of a root.
    function enlarge(before, after, edit, bounds, closing = '') {
        if (!closing && !large.test(edit.text)) return [];
        const left = before.slice(0, before.length - edit.remove);
        const stack = [], inserts = [];
        if (!['n','M'].includes(bounds.mode)) return [];
        const open = left.slice(bounds.start);
        for (let i = 0; i < open.length; i++) {
            const ch = open[i];
            if (ch === '\\') { i++; continue; }
            if ('(['.includes(ch)) stack.push({ch, index: i});
            else if (ch === ')' || ch === ']') {
                if (stack.at(-1)?.ch === pairs[ch]) stack.pop();
                else stack.length = 0;
            }
        }
        if (!stack.length) return [];
        const right = closing || after;
        for (let i = 0; i < right.length && stack.length; i++) {
            const ch = right[i];
            if (ch === '$') break;
            if (ch === '\\') { i++; continue; }
            if (ch === '(' || ch === '[') stack.push({ch});
            if (ch !== ')' && ch !== ']') continue;
            const start = stack.pop();
            if (start.ch !== pairs[ch]) break;
            if (start.index === undefined) continue;
            const prefix = open.slice(0, start.index);
            if (/\\(?:left|big[gG]?[lr]?|Bigg?[lr]?)\s*$/.test(prefix) ||
                (start.ch === '[' && /\\[A-Za-z]+\s*$/.test(prefix)) ||
                /\\right\s*$/.test(right.slice(0,i))) continue;
            if (closing && !large.test(open.slice(start.index))) continue;
            inserts.push({from: bounds.start + start.index, insert: '\\left'});
            if (closing) edit.text = '\\right' + closing;
            else inserts.push({from: before.length + i, insert: '\\right'});
        }
        return inserts;
    }

    function accepts(key) {
        if (!tables) configure();
        return /[0-9/$km)\]]/.test(key) || suffixEndings.has(key) ||
            tables.latex.endings.has(key) || tables.typst.endings.has(key) ||
            tables.latex.endings.has(null) || tables.typst.endings.has(null);
    }
    const suffixEndings = new Set(Object.keys(accents).map(name => name.at(-1)));

    function expand(before, key, after, selected, bounds) {
        const {mode, start} = bounds;
        if (selected && key !== '/') return;
        if (options.entry && mode === 't' && (key === 'k' || key === 'm')) {
            const entry = enterMath(before, key, after);
            if (entry) return entry;
        }
        if (mode === 't' || mode === 'code') return;
        const math = before.slice(start);
        if (mode === 'n' && /^\d+(?:[.,]\d+)*\s/.test(math) && !after.includes('$')) return;
        if (!key || /\d/.test(key)) {
            const partial = /(?:^|[^a-zA-Z\\])par$/.test(before);
            if (partial && ['display','inline'].includes(mode)) {
                const order = key ? '^(' + key + ')' : '';
                return {remove: 3, ...fill('frac(partial' + order + ' ${0:y}, partial ${1:x}' + order + ')$2')};
            }
            if (partial && ['n','M'].includes(mode) && !bounds.textDepth) {
                const order = key ? '^{' + key + '}' : '';
                return {remove: 3, ...fill('\\frac{\\partial' + order + ' ${0:y}}{\\partial ${1:x}' + order + '}$2')};
            }
            if (!key) return options.tabout ? tabout(before, after, mode) : undefined;
        }
        // A separator after a control word must not invalidate the closing $.
        if (key === '$' && /\\[a-zA-Z]+ $/.test(before) && mode === 'n') {
            return {remove: 1, text: '$'};
        }
        const smart = key === '/' ? options.fraction : /[0-9]/.test(key) ? options.subscript :
            options.accents && suffix.test(math.slice(-5) + key);
        const table = ['n','M'].includes(mode) ? tables.latex :
            ['inline','display'].includes(mode) ? tables.typst : null;
        if (!table) return;
        if (!(table.endings.has(key) || table.endings.has(null) || (table === tables.latex && smart))) return;
        if (selected) return options.fraction && table === tables.latex ? fraction(selected, true) : undefined;
        const tail = math.slice(-192);
        for (const {regex, template, ending} of table.patterns) {
            if (ending && ending !== key) continue;
            const found = regex.exec(tail + key);
            if (found?.[0]) return {remove: found[0].length - 1, ...fill(template, found)};
        }
        if (table === tables.latex && smart) {
            const edit = key === '/' ? fraction(math, false) :
                /[0-9]/.test(key) ? subscript(tail, key) : decorate(tail + key);
            if (edit) return edit;
        }
        if (!table.endings.has(key)) return;
        const input = math.slice(-31) + key;
        for (let i = 0; i < input.length; i++) {
            const trigger = input.slice(i);
            const rule = table.rules.get(trigger);
            if (!rule) continue;
            const prefix = before.slice(0, before.length + 1 - trigger.length);
            if (options.accents && trigger === 'til' && table === tables.latex && variable(prefix.slice(-192)) >= 0) return;
            if (/^[a-zA-Z]/.test(trigger)) {
                if (/\\[a-zA-Z]*$/.test(prefix)) return;
                if (!['sr','cb','rd'].includes(trigger) && /[a-zA-Z]$/.test(prefix)) return;
            }
            if (mode === 'n' && after.startsWith('$') && /\\[a-zA-Z]+ $/.test(rule.text) && !rule.stops.length) {
                return {remove: trigger.length - 1, text: rule.text.trimEnd(), separate: true};
            }
            if (table === tables.latex && /^[_^]/.test(rule.text) && /\\[a-zA-Z]+ $/.test(prefix))
                return {remove: trigger.length, ...rule};
            return {remove: trigger.length - 1, ...rule};
        }
    }
    function match(before, key, after = '', selected = '', prior = null) {
        if (!tables) configure();
        if (key && !accepts(key)) return;
        // The editor passes just the current line. Also support plain string
        // callers such as rule tests without changing their offset convention.
        let offset = 0;
        for (let end; (end = before.indexOf('\n', offset)) >= 0; offset = end + 1)
            prior = advance(prior, before.slice(offset, end));
        const bounds = inputScope(before.slice(offset), prior, key + after) || {mode: 't', start: 0};
        if (bounds.mode === 'code' || bounds.comment || (bounds.textDepth && key) ||
            (bounds.powerDepth && key === '/')) return;
        bounds.start += offset;
        if (options.sizing && !selected && (key === ')' || key === ']') && large.test(before)) {
            const edit = {remove: 0, text: key};
            const extra = enlarge(before, after, edit, bounds, key);
            if (extra.length) return {...edit, extra};
        }
        const edit = expand(before, key, after, selected, bounds);
        if (!options.sizing || !edit || edit.jump || !large.test(edit.text)) return edit;
        // A selected numerator lies after the prefix, not at its tail.
        const extra = enlarge(before, after, selected ? {...edit, remove: 0} : edit, bounds);
        return extra.length ? {...edit, extra} : edit;
    }
    return {match, matchYen, accepts, configure, builtins, compile, advance, mathAt, reference, readSettings};
})();
