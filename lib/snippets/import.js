// Read data nodes from Acorn's syntax tree. Never import or execute a user's module.
var SnippetImport = (() => {
    const fail = message => { throw new Error(message); };
    function literal(node) {
        if (node.type === 'Literal') return node.regex ? { regex: node.regex } : node.value;
        if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
        if (node.type === 'UnaryExpression' && node.operator === '-' &&
            typeof node.argument.value === 'number') return -node.argument.value;
        if (node.type !== 'ObjectExpression') fail('需要静态值，已跳过函数或表达式');
        const result = Object.create(null);
        for (const prop of node.properties) {
            if (prop.type !== 'Property' || prop.computed || prop.kind !== 'init') fail('不支持动态属性');
            result[prop.key.name ?? prop.key.value] = literal(prop.value);
        }
        return result;
    }

    function parse(source) {
        const input = source.trim();
        const program = acorn.parse(input.startsWith('{') ? '(' + input + ')' : input,
            { ecmaVersion: 2024, sourceType: 'module' });
        const statement = program.body.find(n => n.type === 'ExportDefaultDeclaration') || program.body[0];
        return statement?.declaration || statement?.expression;
    }

    function checkPattern(pattern, flags) {
        // Restrict expensive backtracking on the editor thread, even with short input.
        const atoms = pattern.replace(/\\[^\d]|\[(?:\\.|[^\]\\])*\]/g, 'x').replace(/\(\?:/g, '(');
        if (!/^[iu]*$/.test(flags) || /\\\d|\(\?|\)[*+?{]|\{\d/.test(atoms) ||
            (atoms.match(/[+*?]/g) || []).length > 1) fail('正则超出支持范围');
        const re = new RegExp('(?:' + pattern + ')$', flags);
        if (re.test('')) fail('正则可匹配空串');
    }

    function normalize(item, variables, typst) {
        if (!item || typeof item !== 'object') fail('需要规则对象');
        if (typst) {
            if (item.script !== false || typeof item.content !== 'string') fail('脚本片段');
            if (!['inline', 'display', 'codeblock'].includes(item.kind) ||
                typeof item.name !== 'string' || !item.name.trim()) fail('缺少名称或类型');
            if (item.content.length > 8192 || item.name.length > 128) fail('片段过长');
            return { kind: item.kind, trigger: item.name + '@', replacement: item.content, options: 'A', priority: 0 };
        }
        const { replacement, options, priority = 0 } = item;
        if (typeof replacement !== 'string' || replacement.length > 8192) fail('需要字符串替换');
        if (!Number.isFinite(priority)) fail('无效优先级');
        if (typeof options !== 'string' || /[^tmMnTAwrU]/.test(options) ||
            !/[tmMnT]/.test(options)) fail('不支持的选项 ' + String(options));
        for (const name of Object.keys(item)) {
            if (!['trigger','replacement','options','priority','description','flags','name'].includes(name)) {
                fail('暂不支持属性 ' + name);
            }
        }
        const literalRegex = item.trigger?.regex;
        let trigger = literalRegex?.pattern ?? item.trigger;
        if (typeof trigger !== 'string' || !trigger) fail('缺少触发词');
        trigger = trigger.replace(/\$\{(\w+)\}/g, (token, key) => {
            const value = variables[token] ?? variables[key];
            if (typeof value !== 'string') fail('缺少变量 ' + key);
            return value;
        });
        if (trigger.length > 1024) fail('触发词过长');
        const regex = !!literalRegex || options.includes('r');
        const flags = item.flags ?? literalRegex?.flags ?? '';
        if (typeof flags !== 'string') fail('无效的正则标志');
        if (regex) checkPattern(trigger, flags);
        const stops = new Set();
        for (const m of replacement.matchAll(/\$(?:\{(\d+):[^{}]*\}|(\d+))/g)) {
            const id = m[1] ?? m[2];
            if (stops.has(id)) fail('重复的联动占位符');
            stops.add(id);
        }
        if (/\$\{\d+:/.test(replacement.replace(/\$\{\d+:[^{}]*\}/g,''))) fail('嵌套占位符');
        return { trigger, replacement, options, priority, regex, flags };
    }

    function read(source) {
        if (source.length > 1024 * 1024) fail('文件超过 1 MiB');
        source = source.replace(/^\uFEFF/, '');
        let data;
        try { data = JSON.parse(source); } catch { /* Snippet module */ }
        let variables = Object.create(null);
        if (data?.snippetVariables) {
            const v = data.snippetVariables;
            variables = Object.assign(Object.create(null), typeof v === 'string' ? literal(parse(v)) : v);
        }
        const raw = data?.snippets ?? data ?? source;
        let entries;
        if (Array.isArray(raw)) entries = raw.map(item => () => item);
        else {
            if (typeof raw !== 'string') fail('请选择 snippets 文件或含 snippets 的 data.json');
            const node = parse(raw);
            if (node?.type !== 'ArrayExpression') fail('需要数组或 export default 数组');
            entries = node.elements.map(element => () => literal(element));
        }
        if (!entries.length || entries.length > 2000) fail('请提供 1 至 2000 条规则');
        const rules = [], skipped = [];
        let typst;
        entries.forEach((get, index) => {
            try {
                const item = get();
                const mate = !!item && typeof item === 'object' && 'kind' in item && 'content' in item;
                if (typst !== undefined && mate !== typst) fail('请分开导入两种格式');
                const rule = normalize(item, variables, mate);
                typst = mate;
                rules.push(rule);
            } catch (e) { skipped.push('#' + (index + 1) + '  ' + e.message); }
        });
        if (JSON.stringify(rules).length > 100000) fail('有效规则过大，请精简后重试');
        return { type: typst ? 'typst' : 'latex', rules, skipped };
    }
    return { read };
})();
