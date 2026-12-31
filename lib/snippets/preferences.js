(() => {
    const base = 'extensions.zotero.mdAnnotations.completion.';
    const get = name => document.getElementById('md-' + name);
    const types = ['latex', 'typst'];
    const flags = ['entry', 'tabout', 'subscript', 'fraction', 'accents', 'sizing'];
    function setup() {
        translateDocument(get('snippets'));
        const enabled = get('enabled'), report = get('report');
        enabled.checked = Services.prefs.getBoolPref(base + 'enabled', false);
        enabled.onchange = () => Services.prefs.setBoolPref(base + 'enabled', enabled.checked);
        let saved;
        try {
            saved = JSON.parse(Services.prefs.getStringPref(base + 'rules', '{}'));
        } catch {
            report.textContent = tr('无法读取规则，请检查后重新保存');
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
            input.value = saved?.[type] ?? LatexSuite.builtins[type];
            input.oninput = () => { report.textContent = tr('规则尚未保存'); };
            get('reset-' + type).onclick = () => {
                input.value = LatexSuite.builtins[type];
                input.oninput();
            };
        }
        get('apply').onclick = () => {
            const rules = {};
            for (const type of types) {
                const input = get(type);
                try { LatexSuite.compile(input.value); }
                catch (error) {
                    const prefix = type === 'latex' ? 'LaTeX ' : 'Typst ';
                    report.textContent = prefix + tr('第 %s 行', error.line) + ' · ' + tr(error.reason);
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
            report.textContent = tr('规则已保存');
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
