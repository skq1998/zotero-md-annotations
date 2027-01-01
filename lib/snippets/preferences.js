(() => {
    const base = 'extensions.zotero.mdAnnotations.completion.';
    const inputPref = 'extensions.zotero.mdAnnotations.mathInput';
    const get = name => document.getElementById('md-' + name);
    const types = ['latex', 'typst'];
    const flags = ['entry', 'tabout', 'subscript', 'fraction', 'accents', 'sizing'];
    const names = {latex: 'LaTeX', typst: 'Typst'};
    // Each rule comes with what to type and the text it produces.
    const examples = {
        latex: [
            ['Var \\operatorname{Var}', 'Var → \\operatorname{Var}'],
            ['context "math()"\nsnippet evl "evaluated at" wA\n\\left.$1\\right|_{$2}$0\nendsnippet', 'evl → \\left.\\right|_{}'],
            ['context "math()"\nsnippet dnn "derivative" wA\n\\frac{d^{${1:n}} ${2:y}}{d ${3:x}^{$1}}$0\nendsnippet', 'dnn → \\frac{d^{n} y}{d x^{n}}'],
            ['context "math()"\nsnippet lr( "wrap the selection" i\n\\left( ${1:${VISUAL}} \\right)$0\nendsnippet', 'lr( + Tab → \\left(  \\right)'],
            ['priority 10\ncontext "math()"\nsnippet \'([a-z])check\' "check" riA\n\\check{`!p snip.rv = match.group(1)`}\nendsnippet', 'xcheck → \\check{x}']
        ],
        typst: [
            ['Var op("Var")', 'Var → op("Var")'],
            ['context "math()"\nsnippet evl "evaluated at" wA\nlr($1 |)_($2)$0\nendsnippet', 'evl → lr( |)_()'],
            ['context "math()"\nsnippet dnn "derivative" wA\nfrac(dif^(${1:n}) ${2:y}, dif ${3:x}^($1))$0\nendsnippet', 'dnn → frac(dif^(n) y, dif x^(n))'],
            ['context "math()"\nsnippet lr( "wrap the selection" i\nlr(( ${1:${VISUAL}} ))$0\nendsnippet', 'lr( + Tab → lr((  ))'],
            ['priority 10\ncontext "math()"\nsnippet \'([a-z])check\' "check" riA\ncaron(`!p snip.rv = match.group(1)`)\nendsnippet', 'xcheck → caron(x)']
        ]
    };
    function setupMacros() {
        const pref = 'extensions.zotero.mdAnnotations.macros';
        const input = get('macros'), state = get('macros-state'), report = get('macros-report');
        const stored = () => Services.prefs.getStringPref(pref, '');
        function show(text, failed = false) {
            const changed = input.value !== stored();
            const count = readMacros(stored()).macros.size;
            state.textContent = changed ? tr('命令尚未保存') : count ? tr('%s 条', count) : '';
            get('macros-discard').disabled = !changed;
            report.textContent = text || tr(changed ? '命令尚未保存' : '设置仅保存在本机');
            report.classList.toggle('md-error', failed);
            if (failed) input.setAttribute('aria-invalid', 'true');
            else input.removeAttribute('aria-invalid');
        }
        input.value = stored();
        input.oninput = () => show();
        get('macros-discard').onclick = () => {
            input.value = stored();
            show();
            input.focus();
        };
        get('macros-apply').onclick = () => {
            const {line, reason} = readMacros(input.value);
            if (reason) {
                show(tr('未保存，请修正：') + tr('第 %s 行', line) + ' · ' + tr(reason), true);
                selectLine(input, line);
                return;
            }
            Services.prefs.setStringPref(pref, input.value);
            show(tr('命令已保存'));
        };
        show();
    }
    function selectLine(input, number, count = 1) {
        const lines = input.value.split('\n');
        const offset = lines.slice(0, number - 1).reduce((n, line) => n + line.length + 1, 0);
        input.focus();
        input.setSelectionRange(offset, offset + lines.slice(number - 1, number - 1 + count).join('\n').length);
        input.scrollTop = input.scrollHeight * (number - 1) / lines.length - input.clientHeight / 2;
    }
    function setup() {
        translateDocument(get('snippets'));
        setupMacros();
        const enabled = get('enabled'), report = get('report');
        const input = get('math-input');
        input.checked = Services.prefs.getBoolPref(inputPref, true);
        input.onchange = () => Services.prefs.setBoolPref(inputPref, input.checked);
        // The features keep their own state while the main switch is off.
        function showFeatures() {
            enabled.checked = Services.prefs.getBoolPref(base + 'enabled', false);
            get('features').disabled = !enabled.checked;
            get('features-note').hidden = enabled.checked;
        }
        showFeatures();
        // Editors also have a switch. Refresh only the on/off state so an
        // open settings pane never loses an in-progress rule edit.
        Services.prefs.addObserver(base + 'enabled', showFeatures);
        // Zotero notifies the pane before tearing down its script sandbox.
        get('snippets').addEventListener('unload', () =>
            Services.prefs.removeObserver(base + 'enabled', showFeatures), {once: true});
        enabled.onchange = () => Services.prefs.setBoolPref(base + 'enabled', enabled.checked);
        const errors = {};
        function say(text, failed = false) {
            report.textContent = text;
            report.classList.toggle('md-error', failed);
        }
        let saved, unreadable = false;
        try {
            saved = LatexSuite.readSettings(Services.prefs.getStringPref(base + 'rules', '{}'));
        } catch {
            unreadable = get('rules').open = true;
            say(tr('无法读取规则，请检查后重新保存'), true);
        }
        // Only the user's own rules. The defaults stay active underneath.
        const stored = type => saved?.[type] ?? '';
        const edited = type => get(type).value !== stored(type);
        const custom = type => stored(type) !== '';
        // Each language has its own state. The heading sums them up while the rules are folded.
        function showRules() {
            for (const type of types) {
                const input = get(type), state = get(type + '-state'), error = errors[type];
                state.textContent = error || tr(edited(type) ? '规则尚未保存' : custom(type) ? '已自定义' : '使用默认规则');
                state.classList.toggle('md-error', Boolean(error));
                if (error) {
                    input.setAttribute('aria-invalid', 'true');
                    input.setAttribute('aria-describedby', state.id);
                } else {
                    input.removeAttribute('aria-invalid');
                    input.removeAttribute('aria-describedby');
                }
                get('discard-' + type).disabled = !edited(type);
                get('reset-' + type).disabled = !input.value;
            }
            const changed = types.some(edited);
            get('rules-state').textContent = tr(unreadable || changed ? '规则尚未保存' :
                types.some(custom) ? '已自定义' : '使用默认规则');
            return changed;
        }
        // A checkbox takes effect immediately without saving unfinished rule edits.
        const options = {};
        function write(rules) {
            Services.prefs.setStringPref(base + 'rules', JSON.stringify({...rules, version: 2, options}));
            saved = rules;
        }
        for (const flag of flags) {
            const box = get(flag);
            options[flag] = box.checked = saved?.options?.[flag] !== false;
            box.onchange = () => {
                options[flag] = box.checked;
                // Changing an option should never replace unreadable user
                // rules with defaults. Only an explicit save repairs them.
                if (!unreadable) write(saved);
            };
        }
        for (const type of types) {
            const input = get(type);
            input.value = stored(type);
            input.oninput = () => {
                delete errors[type];
                say(tr(showRules() || unreadable ? '规则尚未保存' : '设置仅保存在本机'));
            };
            const fill = text => {
                input.value = text;
                input.oninput();
                input.focus();
            };
            get('reset-' + type).onclick = () => fill('');
            get(type + '-defaults').value = LatexSuite.defaultRules[type];
            get('discard-' + type).onclick = () => fill(stored(type));
            for (const [rule, result] of examples[type]) {
                const row = document.createElementNS('http://www.w3.org/1999/xhtml', 'li');
                const cell = row.appendChild(document.createElementNS(row.namespaceURI, 'div'));
                for (const text of [rule, result])
                    cell.appendChild(document.createElementNS(row.namespaceURI, 'code')).textContent = text;
                const add = row.appendChild(document.createElementNS(row.namespaceURI, 'button'));
                const header = /^snippet (\S+)/m.exec(rule);
                const trigger = header?.[1] || rule.split(' ', 1)[0];
                add.type = 'button';
                add.textContent = tr('加入');
                add.setAttribute('aria-label', tr('加入') + ' ' + names[type] + ' ' + trigger);
                // Adding only edits the draft. An existing trigger is shown instead of duplicated.
                add.onclick = () => {
                    const find = () => input.value.split('\n').findIndex(line =>
                        (header ? line.replace(/^snippet\s+/, '') : line).split(/[ \t]/, 1)[0] === trigger) + 1;
                    const present = find();
                    if (!present) {
                        // Spaces at the end of a rule are part of it.
                        const draft = input.value.replace(/\n+$/, '');
                        input.value = draft + (draft && '\n') + rule;
                        input.oninput();
                    }
                    const size = rule.split('\n').length;
                    if (present) selectLine(input, present);
                    else selectLine(input, input.value.split('\n').length - size + 1, size);
                    say(present ? tr('已有触发词 %s', trigger) : tr('已加入草稿，保存后生效'));
                };
                get(type + '-examples').appendChild(row);
            }
        }
        showRules();
        get('apply').onclick = () => {
            const rules = {};
            const skipped = [];
            let first;
            for (const type of types) {
                const input = get(type);
                delete errors[type];
                try {
                    const lines = LatexSuite.compile(input.value).skipped;
                    if (lines.length) skipped.push(names[type] + ' ' + lines.join(', '));
                }
                catch (error) {
                    errors[type] = tr('第 %s 行', error.line) + ' · ' + tr(error.reason);
                    first ||= {type, line: error.line};
                }
                if (input.value) rules[type] = input.value;
            }
            if (first) {
                showRules();
                say(tr('未保存，请修正：') + types.filter(type => errors[type])
                    .map(type => names[type] + ' ' + errors[type]).join('; '), true);
                selectLine(get(first.type), first.line);
                return;
            }
            write(rules);
            unreadable = false;
            showRules();
            say(skipped.length ? tr('规则已保存。已跳过含代码或不支持的规则，行号：%s', skipped.join('; ')) : tr('规则已保存'));
        };
    }
    // Zotero loads scripts before inserting the pane's XHTML fragment.
    const observer = new MutationObserver(() => {
        if (!get('snippets')) return;
        observer.disconnect();
        setup();
    });
    observer.observe(document.documentElement, {childList: true, subtree: true});
})();
