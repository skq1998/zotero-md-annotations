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
            ['RR \\mathbb{R}', 'RR → \\mathbb{R}'],
            ['evl \\left.$0\\right|_{$1}$2', 'evl → \\left.\\right|_{}'],
            ['dnn \\frac{d^{${0:n}} ${1:y}}{d ${2:x}^{$0}}$3', 'dnn → \\frac{d^{n} y}{d x^{n}}'],
            ['re:([a-z])check \\check{[[0]]}', 'xcheck → \\check{x}']
        ],
        typst: [
            ['grad nabla ', 'grad → nabla'],
            ['evl lr($0 |)_($1)$2', 'evl → lr( |)_()'],
            ['dnn frac(dif^(${0:n}) ${1:y}, dif ${2:x}^($0))$3', 'dnn → frac(dif^(n) y, dif x^(n))'],
            ['re:([a-z])check caron([[0]])', 'xcheck → caron(x)']
        ]
    };
    function setup() {
        translateDocument(get('snippets'));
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
        const stored = type => saved?.[type] ?? LatexSuite.builtins[type];
        const edited = type => get(type).value !== stored(type);
        const custom = type => stored(type) !== LatexSuite.builtins[type];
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
                get('reset-' + type).disabled = input.value === LatexSuite.builtins[type];
            }
            const changed = types.some(edited);
            get('rules-state').textContent = tr(unreadable || changed ? '规则尚未保存' :
                types.some(custom) ? '已自定义' : '使用默认规则');
            return changed;
        }
        function selectLine(input, number) {
            const lines = input.value.split('\n');
            const offset = lines.slice(0, number - 1).reduce((n, line) => n + line.length + 1, 0);
            input.focus();
            input.setSelectionRange(offset, offset + lines[number - 1].length);
            input.scrollTop = input.scrollHeight * (number - 1) / lines.length - input.clientHeight / 2;
        }
        // A checkbox takes effect immediately without saving unfinished rule edits.
        const options = {};
        function write(rules) {
            Services.prefs.setStringPref(base + 'rules', JSON.stringify({...rules, options}));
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
            get('reset-' + type).onclick = () => fill(LatexSuite.builtins[type]);
            get('discard-' + type).onclick = () => fill(stored(type));
            for (const [rule, result] of examples[type]) {
                const row = document.createElementNS('http://www.w3.org/1999/xhtml', 'li');
                const cell = row.appendChild(document.createElementNS(row.namespaceURI, 'div'));
                for (const text of [rule, result])
                    cell.appendChild(document.createElementNS(row.namespaceURI, 'code')).textContent = text;
                const add = row.appendChild(document.createElementNS(row.namespaceURI, 'button'));
                const trigger = rule.split(' ', 1)[0];
                add.type = 'button';
                add.textContent = tr('加入');
                add.setAttribute('aria-label', tr('加入') + ' ' + names[type] + ' ' + trigger);
                // Adding only edits the draft. An existing trigger is shown instead of duplicated.
                add.onclick = () => {
                    const find = () => input.value.split('\n').findIndex(line => line.split(/[ \t]/, 1)[0] === trigger) + 1;
                    const present = find();
                    if (!present) {
                        // Spaces at the end of a rule are part of it.
                        const draft = input.value.replace(/\n+$/, '');
                        input.value = draft + (draft && '\n') + rule;
                        input.oninput();
                    }
                    selectLine(input, find());
                    say(present ? tr('已有触发词 %s', trigger) : tr('已加入草稿，保存后生效'));
                };
                get(type + '-examples').appendChild(row);
            }
        }
        showRules();
        get('apply').onclick = () => {
            const rules = {};
            let first;
            for (const type of types) {
                const input = get(type);
                delete errors[type];
                try { LatexSuite.compile(input.value); }
                catch (error) {
                    errors[type] = tr('第 %s 行', error.line) + ' · ' + tr(error.reason);
                    first ||= {type, line: error.line};
                }
                // Follow future shipped defaults when no rules were customized.
                if (input.value !== LatexSuite.builtins[type]) rules[type] = input.value;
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
            say(tr('规则已保存'));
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
