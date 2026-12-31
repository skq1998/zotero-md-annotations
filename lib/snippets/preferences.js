(() => {
    const base = 'extensions.zotero.mdAnnotations.completion.';
    const get = name => document.getElementById('md-' + name);
    const types = ['latex', 'typst'];
    const flags = ['entry', 'tabout', 'subscript', 'fraction', 'accents', 'sizing'];
    function setup() {
        translateDocument(get('snippets'));
        const enabled = get('enabled'), report = get('report');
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
        function say(text, input) {
            report.textContent = text;
            report.classList.toggle('md-error', Boolean(input));
            for (const type of types) {
                const field = get(type);
                if (field === input) {
                    field.setAttribute('aria-invalid', 'true');
                    field.setAttribute('aria-describedby', 'md-report');
                } else {
                    field.removeAttribute('aria-invalid');
                    field.removeAttribute('aria-describedby');
                }
            }
        }
        let saved, unreadable = false;
        try {
            saved = JSON.parse(Services.prefs.getStringPref(base + 'rules', '{}'));
        } catch {
            unreadable = get('rules').open = true;
            report.textContent = tr('无法读取规则，请检查后重新保存');
            report.classList.add('md-error');
        }
        const stored = type => saved?.[type] ?? LatexSuite.builtins[type];
        // The heading also tells about unsaved text while the rules are folded.
        function showRules() {
            const changed = types.some(type => get(type).value !== stored(type));
            const custom = types.some(type => stored(type) !== LatexSuite.builtins[type]);
            get('rules-state').textContent = unreadable || changed ? tr('规则尚未保存') :
                custom ? tr('已自定义') : tr('使用默认规则');
            return changed;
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
                write(saved);
            };
        }
        for (const type of types) {
            const input = get(type);
            input.value = stored(type);
            input.oninput = () => say(tr(showRules() || unreadable ? '规则尚未保存' : '设置仅保存在本机'));
            get('reset-' + type).onclick = () => {
                input.value = LatexSuite.builtins[type];
                input.oninput();
            };
        }
        showRules();
        get('apply').onclick = () => {
            const rules = {};
            for (const type of types) {
                const input = get(type);
                try { LatexSuite.compile(input.value); }
                catch (error) {
                    const prefix = type === 'latex' ? 'LaTeX ' : 'Typst ';
                    say(prefix + tr('第 %s 行', error.line) + ' · ' + tr(error.reason), input);
                    input.focus();
                    const lines = input.value.split('\n');
                    const offset = lines.slice(0, error.line - 1).reduce((n, line) => n + line.length + 1, 0);
                    input.setSelectionRange(offset, offset + lines[error.line - 1].length);
                    return;
                }
                // Follow future shipped defaults when no rules were customized.
                if (input.value !== LatexSuite.builtins[type]) rules[type] = input.value;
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
