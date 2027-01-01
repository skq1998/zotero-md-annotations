// KaTeX and Zotero notes do not know the LaTeX package physics. Rewrite its usual
// commands as standard LaTeX. The syntax follows physics and physics-patch.
// Commands that KaTeX has already keep their meaning, except \braket{a}{b}.
// The user's own commands from the settings are expanded in the same way.
var {physicsToTex, readMacros} = (() => {
    const LIMIT = 200000;
    let spent = 0;
    const spend = n => {
        if ((spent += n) > LIMIT) throw new RangeError('Formula too long');
    };
    const closing = {'(': ')', '[': ']', '{': '}', '|': '|'};

    // The position of the delimiter that closes the one at `start`, or -1.
    function close(tex, start) {
        const open = tex[start], end = closing[open];
        let depth = 0, i = start + 1;
        for (; i < tex.length; i++) {
            const c = tex[i];
            if (c === '\\') i++;
            else if (c === end && !depth) break;
            else if (c === end) depth--;
            else if (c === open) depth++;
            else if (c === '{') {
                i = close(tex, i);
                if (i < 0) return -1;
            } else if (c === '}') return -1;
        }
        spend(i - start);
        return i < tex.length ? i : -1;
    }

    // Put parts together, with a space only where a command would run into a letter.
    const join = (...parts) => parts.reduce((out, part) =>
        out + (/\\[a-zA-Z]+$/.test(out.slice(-40)) && /^[a-zA-Z]/.test(part) ? ' ' : '') + part);

    // Reads the arguments that follow a command.
    class Reader {
        constructor(tex, pos) { Object.assign(this, {tex, pos, begin: pos}); }
        skip() {
            let i = this.pos;
            while (/\s/.test(this.tex[i] || '')) i++;
            return i;
        }
        star() {
            const i = this.skip();
            if (this.tex[i] !== '*') return false;
            this.pos = i + 1;
            return true;
        }
        // An optional argument in the given delimiters, without expanding it.
        raw(open) {
            const i = this.skip();
            if (this.tex[i] !== open) return null;
            const end = close(this.tex, i);
            if (end < 0) throw new SyntaxError('Unfinished argument');
            this.pos = end + 1;
            return this.tex.slice(i + 1, end);
        }
        optional(open = '{') {
            const text = this.raw(open);
            return text === null ? null : expand(text);
        }
        required() { return expand(this.argument()); }
        // Without braces, the argument is one character or command, as in LaTeX.
        argument() {
            const group = this.raw('{');
            if (group !== null) return group;
            const i = this.skip();
            const token = /^(?:\\[a-zA-Z]+|\\[^a-zA-Z]|[^\\{}&^_#%~$])/u.exec(this.tex.slice(i, i + 64))?.[0];
            if (!token || /^\\(?:\\|right|middle|end)$/.test(token)) throw new SyntaxError('Missing argument');
            this.pos = i + token.length;
            return token;
        }
        // A star keeps the size, \big and the like set it.
        size() {
            if (this.star()) return 'fixed';
            const i = this.skip();
            const size = /^\\([bB]igg?)(?![a-zA-Z])/.exec(this.tex.slice(i, i + 8));
            if (!size) return '';
            this.pos = i + size[0].length;
            return size[1];
        }
    }

    const around = (left, right, text, size) => size === 'fixed' ? join(left, text, right) :
        size ? join(`\\${size}l${left}`, text, `\\${size}r${right}`) : join(`\\left${left}`, text, `\\right${right}`);
    const fenced = (left, right) => r => {
        const size = r.size();
        return around(left, right, r.required(), size);
    };
    const pair = (left, right) => r => {
        const size = r.size();
        return around(left, right, r.required() + ',' + r.required(), size);
    };
    const power = n => n ? `^{${n}}` : '';
    const raised = (text, n) => n && text.includes('^') ? `{${text}}${power(n)}` : text + power(n);

    const differential = d => r => {
        const n = power(r.optional('['));
        const text = r.optional();
        if (text !== null) return `\\mathinner{${join(d + n, text)}}`;
        const long = r.optional('(');
        return long === null ? d + n : `\\mathinner{${d}${n}\\left(${long}\\right)}`;
    };
    const derivative = (d, mixed) => r => {
        const flat = r.star();
        const n = r.optional('[');
        const fraction = (top, bottom) => flat ? `{\\left.${top}\\middle/${bottom}\\right.}` : `\\frac{${top}}{${bottom}}`;
        const first = r.required();
        const second = r.optional();
        if (second === null) {
            const operator = fraction(d + power(n), join(d, raised(first, n)));
            const long = r.optional('(');
            return long === null ? operator : `${operator}\\left(${long}\\right)`;
        }
        const third = mixed ? r.optional() : null;
        if (third !== null) return fraction(d + power(n || 2) + first, join(d, second, d, third));
        return fraction(join(d + power(n), first), join(d, raised(second, n)));
    };
    const quantity = r => {
        const size = r.size();
        for (const [open, left, right] of [['(', '(', ')'], ['[', '[', ']'], ['|', '\\lvert', '\\rvert'], ['{', '\\{', '\\}']]) {
            const text = r.optional(open);
            if (text !== null) return around(left, right, text, size);
        }
        throw new SyntaxError('Missing argument');
    };
    const evaluated = r => {
        const size = r.size();
        let left = '.', text = r.optional();
        for (const open of ['(', '[']) {
            const i = r.skip();
            if (text !== null || r.tex[i] !== open) continue;
            // \eval(x| and \eval[x| end at the bar.
            const end = close('|' + r.tex.slice(i + 1), 0);
            if (end < 0) throw new SyntaxError('Unfinished argument');
            left = open;
            text = expand(r.tex.slice(i + 1, i + end));
            r.pos = i + end + 1;
        }
        if (text === null) throw new SyntaxError('Missing argument');
        return size === 'fixed' ? `${left === '.' ? '' : left}${text}\\rvert` : `\\left${left}${text}\\vphantom{\\int}\\right\\rvert`;
    };
    const operator = symbol => r => {
        const text = r.optional();
        if (text !== null) return `${symbol.trimEnd()}{${text}}`;
        for (const open of ['(', '[']) {
            const long = r.optional(open);
            if (long !== null) return `${symbol}\\left${open}${long}\\right${closing[open]}`;
        }
        return symbol;
    };
    const bold = accent => r => {
        const font = r.star() ? '\\boldsymbol' : '\\mathbf';
        const text = `${font}{${r.required()}}`;
        return accent ? `${accent}{${text}}` : text;
    };
    const inner = r => {
        r.star();
        const a = r.required(), b = r.optional();
        return join('\\left\\langle', a, '\\middle\\vert', b ?? a, '\\right\\rangle');
    };
    const outer = r => {
        r.star();
        const a = r.required(), b = r.optional();
        return join('\\left\\lvert', a, '\\middle\\rangle\\middle\\langle', b ?? a, '\\right\\rvert');
    };
    const element = (a, operator, b) => join('\\left\\langle', a, '\\middle\\vert', operator, '\\middle\\vert', b, '\\right\\rangle');
    const expectation = r => {
        r.star() && r.star();
        const text = r.required(), state = r.optional();
        return state === null ? around('\\langle', '\\rangle', text) : element(state, text, state);
    };
    const matrix = (kind, text) => `\\begin{${kind}}${text}\\end{${kind}}`;
    const grid = kind => r => matrix(kind, r.required());
    const smallGrid = (left, right) => r => around(left, right, matrix('smallmatrix', r.required()));
    const anyMatrix = small => r => {
        const star = r.star();
        const kind = small ? 'smallmatrix' : 'matrix';
        const plain = r.optional();
        if (plain !== null) return matrix(kind, plain);
        for (const [open, left, right] of [['(', star ? '\\lgroup' : '(', star ? '\\rgroup' : ')'], ['[', '[', ']'], ['|', '\\lvert', '\\rvert']]) {
            const text = r.optional(open);
            if (text !== null) return around(left, right, matrix(kind, text));
        }
        throw new SyntaxError('Missing argument');
    };
    const words = text => r => `${r.star() ? '' : '\\quad'}\\text{${text}}\\quad `;
    const name = text => () => `\\operatorname{${text}}`;
    const symbol = text => () => text;

    const commands = new Map();
    const add = (names, command) => names.split(' ').forEach(n => commands.set(n, command));
    add('dd differential', differential('\\mathrm{d}'));
    add('var variation', differential('\\delta'));
    add('dv derivative', derivative('\\mathrm{d}'));
    add('pdv pderivative partialderivative', derivative('\\partial', true));
    add('fdv fderivative functionalderivative', derivative('\\delta'));
    add('qty quantity', quantity);
    add('pqty', fenced('(', ')'));
    add('bqty', fenced('[', ']'));
    add('Bqty', fenced('\\{', '\\}'));
    add('vqty abs absolutevalue', fenced('\\lvert', '\\rvert'));
    add('norm', fenced('\\lVert', '\\rVert'));
    add('order', r => '\\mathcal{O}' + fenced('(', ')')(r));
    add('eval evaluated', evaluated);
    add('comm commutator', pair('[', ']'));
    add('acomm acommutator anticommutator pb poissonbracket', pair('\\{', '\\}'));
    add('vb vectorbold', bold(''));
    add('va vectorarrow', bold('\\vec'));
    add('vu vectorunit', bold('\\hat'));
    add('vdot dotproduct', symbol('\\cdot '));
    add('cross cp crossproduct', symbol('\\times '));
    add('grad gradient', operator('\\boldsymbol{\\nabla}'));
    add('divg divergence', operator('\\boldsymbol{\\nabla}\\cdot '));
    add('curl', operator('\\boldsymbol{\\nabla}\\times '));
    add('laplacian', operator('\\nabla^{2}'));
    add('ip innerproduct', inner);
    add('braket', r => {
        r.star();
        // KaTeX has \braket{a|b} itself.
        if (r.raw('{')?.includes('|') !== false || r.tex[r.skip()] !== '{') return null;
        r.pos = r.begin;
        return inner(r);
    });
    add('ketbra dyad op outerproduct', outer);
    add('ev expval expectationvalue', expectation);
    add('vev', r => element('0', r.required(), '0'));
    add('mel matrixel matrixelement', r => {
        r.star() && r.star();
        return element(r.required(), r.required(), r.required());
    });
    add('mqty matrixquantity', anyMatrix(false));
    add('smqty smallmatrixquantity', anyMatrix(true));
    add('pmqty', grid('pmatrix'));
    add('bmqty', grid('bmatrix'));
    add('vmqty mdet matrixdeterminant', grid('vmatrix'));
    add('spmqty', smallGrid('(', ')'));
    add('sbmqty', smallGrid('[', ']'));
    add('svmqty smdet smallmatrixdeterminant', smallGrid('\\lvert', '\\rvert'));
    for (const text of ['tr', 'Tr', 'rank', 'erf', 'Res']) add(text, name(text));
    add('pv principalvalue', symbol('\\mathcal{P}'));
    add('PV', symbol('\\mathrm{P.V.}'));
    add('qq qqtext', r => {
        const star = r.star(), text = r.raw('{');
        if (text === null) throw new SyntaxError('Missing argument');
        return `${star ? '' : '\\quad'}\\text{${text}}\\quad `;
    });
    add('qc qcomma', symbol(',\\quad '));
    for (const text of ['if', 'then', 'else', 'otherwise', 'unless', 'given', 'using', 'assume', 'since', 'let', 'for', 'all', 'and', 'or', 'as', 'in'])
        add('q' + text, words(text));

    // Lets definitions with \ensuremath work.
    add('ensuremath', r => `{${r.required()}}`);

    // Reads \newcommand and the like. Stops at the first line it cannot use.
    const reserved = new Set(['begin', 'end', 'left', 'right', 'middle', 'newcommand', 'renewcommand', 'providecommand',
        'def', 'gdef', 'edef', 'xdef', 'let', 'DeclareMathOperator', 'ensuremath']);
    function readMacros(source) {
        const macros = new Map();
        const text = source.replace(/(^|[^\\])%.*/gm, '$1');
        let pos = 0, start = 0;
        const take = pattern => {
            pattern.lastIndex = pos;
            const match = pattern.exec(text);
            if (match) pos = pattern.lastIndex;
            return match;
        };
        const fail = reason => { throw new SyntaxError(reason); };
        const target = () => {
            const match = take(/\s*(?:\{\s*\\([a-zA-Z]+)\s*\}|\\([a-zA-Z]+))/y);
            const name = match?.[1] || match?.[2] || fail('命令名只能由字母组成，例如 \\Hil');
            return reserved.has(name) ? fail('这个命令不能改写') : name;
        };
        const group = open => {
            const reader = new Reader(text, pos);
            let value = null;
            try { value = reader.raw(open); } catch (e) { fail('括号没有配对'); }
            pos = reader.pos;
            return value;
        };
        try {
            while (take(/\s*/y) && pos < text.length) {
                start = pos;
                const kind = take(/\\(newcommand|renewcommand|providecommand|DeclareMathOperator|def|gdef|let)(?![a-zA-Z])\s*(\*?)/y);
                if (!kind) fail('无法识别，请用 \\newcommand{\\名称}{内容}');
                const name = target();
                let count = 0, fallback = null;
                if (kind[1] === 'let') {
                    const other = take(/\s*=?\s*(\\[a-zA-Z]+)/y)?.[1] || fail('缺少定义内容');
                    macros.set(name, macros.get(other.slice(1)) || {count, fallback, body: other, fixed: !commands.has(other.slice(1))});
                    continue;
                }
                if (kind[1].endsWith('def')) count = take(/\s*((?:#\d)*)/y)[1].length / 2;
                else if (kind[1] !== 'DeclareMathOperator') {
                    count = Number(take(/\s*\[\s*(\d)\s*\]/y)?.[1] || 0);
                    if (count) fallback = group('[');
                }
                let body = group('{') ?? fail('缺少定义内容');
                if ([...body.matchAll(/#(\d)/g)].some(m => m[1] < 1 || m[1] > count)) fail('参数编号超出声明的个数');
                body = body.replace(/\\xspace(?![a-zA-Z])/g, '').trim();
                if (kind[1] === 'DeclareMathOperator') body = `\\operatorname${kind[2]}{${body}}`;
                macros.set(name, {count, fallback, body});
            }
        } catch (e) {
            return {macros, line: text.slice(0, start).split('\n').length, reason: e.message};
        }
        return {macros};
    }
    const call = ({count, fallback, body, fixed}) => r => {
        const args = [];
        if (fallback !== null) args.push(r.raw('[') ?? fallback);
        while (args.length < count) args.push(r.argument());
        const text = join(...body.split(/#(\d)/).map((part, i) => i % 2 ? args[part - 1] : part));
        spend(text.length);
        return fixed ? text : expand(text);
    };

    let own = new Set(), global = new Map(), globalSource = '';
    // Definitions in the formula itself win, then the user's own commands.
    const find = name => own.has(name) ? null : global.get(name) || commands.get(name);
    const uses = tex => [...tex.matchAll(/\\([a-zA-Z]+)/g)].some(m => find(m[1]));

    // LaTeX takes a command as a whole argument, as in \hat\psi or x^\psi.
    const takes = new Map([['frac', 2], ['dfrac', 2], ['tfrac', 2], ['cfrac', 2], ['binom', 2], ['dbinom', 2], ['tbinom', 2],
        ...['sqrt', 'hat', 'widehat', 'bar', 'vec', 'dot', 'ddot', 'tilde', 'widetilde', 'check', 'breve', 'acute', 'grave',
            'mathring', 'overline', 'underline', 'boxed', 'mathbf', 'mathrm', 'mathit', 'mathsf', 'mathtt', 'mathcal', 'mathbb',
            'mathfrak', 'mathscr', 'boldsymbol', 'bm'].map(n => [n, 1])]);

    function expand(tex) {
        if (!uses(tex)) return tex;
        let out = '', open = 0, last = '';
        for (let i = 0; i < tex.length;) {
            const c = tex[i];
            if (c !== '\\') {
                const root = c === '[' && last === 'sqrt';
                const end = open && (c === '{' || root) ? close(tex, i) : -1;
                if (end > 0) {
                    out += c + expand(tex.slice(i + 1, end)) + closing[c];
                    i = end + 1;
                    if (!root) open--;
                } else {
                    out += c;
                    i++;
                    if (c === '^' || c === '_') open = 1;
                    else if (open && !/\s/.test(c)) open--;
                }
                if (!/\s/.test(c)) last = '';
                continue;
            }
            const word = /^\\(?:[a-zA-Z]+|[^])/.exec(tex.slice(i, i + 64))?.[0] || '\\';
            last = word.slice(1);
            const command = find(last);
            i += word.length;
            let result;
            if (command) {
                const reader = new Reader(tex, i);
                try {
                    result = command(reader);
                    if (typeof result === 'string') i = reader.pos;
                } catch (e) {
                    // Leave unfinished commands for KaTeX to mark.
                    if (!(e instanceof SyntaxError)) throw e;
                }
            }
            if (typeof result === 'string') {
                spend(result.length);
                if (open) {
                    open--;
                    result = `{${result}}`;
                }
                // Text right after a command would become part of its name.
                out = join(out, result);
                if (/[a-zA-Z]/.test(tex[i] || '') && join(out, 'a') !== out + 'a') out += ' ';
                continue;
            }
            out += word;
            open = takes.get(last) || Math.max(0, open - 1);
        }
        return out;
    }

    function physicsToTex(tex, source = '') {
        if (source !== globalSource) {
            global = new Map([...readMacros(source).macros].map(([name, macro]) => [name, call(macro)]));
            globalSource = source;
        }
        own = new Set();
        if (!uses(tex)) return tex;
        spent = 0;
        own = new Set([...tex.matchAll(/\\(?:(?:re)?newcommand|providecommand|[gex]?def|let)\s*\*?\s*\{?\s*\\([a-zA-Z]+)/g)].map(m => m[1]));
        try {
            return expand(tex);
        } catch (e) {
            return tex;
        }
    }
    return {physicsToTex, readMacros};
})();
