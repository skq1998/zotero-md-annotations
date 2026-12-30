(() => {
    const base = 'extensions.zotero.mdAnnotations.';
    const key = type => base + 'rules.' + type;
    const get = name => document.getElementById('md-' + name);
    function setup() {
        const enabled = get('enabled'), report = get('report');
        enabled.checked = Services.prefs.getBoolPref(base + 'latexSuite', true);
        enabled.onchange = () => Services.prefs.setBoolPref(base + 'latexSuite', enabled.checked);
        const types = ['latex', 'typst'];
        for (const type of types) {
            const input = get(type);
            input.value = Services.prefs.getStringPref(key(type), LatexSuite.builtins[type]);
            input.oninput = () => { report.textContent = '尚未保存'; };
            get('reset-' + type).onclick = () => {
                input.value = LatexSuite.builtins[type];
                input.oninput();
            };
        }
        get('apply').onclick = () => {
            for (const type of types) {
                try { LatexSuite.compile(get(type).value); }
                catch (error) {
                    report.textContent = (type === 'latex' ? 'LaTeX ' : 'Typst ') + error.message;
                    return;
                }
            }
            for (const type of types) Services.prefs.setStringPref(key(type), get(type).value);
            report.textContent = '已保存，编辑时立即生效';
        };
    }
    // Zotero loads pane scripts immediately before inserting the XHTML fragment.
    const observer = new MutationObserver(() => {
        if (!get('snippets')) return;
        observer.disconnect();
        setup();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
})();
