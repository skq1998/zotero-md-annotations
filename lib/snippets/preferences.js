(() => {
    const base = 'extensions.zotero.mdAnnotations.';
    const key = type => base + 'snippets.' + type;
    const get = name => document.getElementById('md-' + name);
    function setup() {
        const input = get('source'), report = get('report'), apply = get('apply');
        const enabled = get('enabled');
        enabled.checked = Services.prefs.getBoolPref(base + 'latexSuite', true);
        enabled.onchange = () => Services.prefs.setBoolPref(base + 'latexSuite', enabled.checked);
        let pending, checked;
        function current() {
            const count = type => JSON.parse(Services.prefs.getStringPref(key(type), '[]')).length;
            get('current').textContent = 'LaTeX · ' + (count('latex') ? count('latex') + ' 条自定义规则' : '内置规则') +
                '　 Typst · ' + count('typst') + ' 条自定义规则';
        }
        function clear(message = '') {
            pending = null;
            apply.disabled = true;
            report.textContent = message;
        }
        function inspect() {
            clear();
            try {
                checked = input.value;
                pending = SnippetImport.read(checked);
                const { type, rules, skipped } = pending;
                report.textContent = [(type === 'latex' ? 'LaTeX Suite' : 'Typst Mate') +
                    ' · 可导入 ' + rules.length + ' 条，跳过 ' + skipped.length + ' 条', ...skipped].join('\n');
                apply.disabled = !rules.length;
            } catch (e) { clear('无法导入 · ' + e.message); }
        }
        input.oninput = () => clear();
        get('file').onchange = async event => {
            const file = event.target.files[0];
            if (!file) return;
            clear();
            if (file.size > 1048576) return clear('请选择小于 1 MiB 的文件');
            try {
                input.value = await file.text();
                inspect();
            } catch (e) { clear(e.message); }
        };
        get('check').onclick = inspect;
        apply.onclick = () => {
            if (!pending || checked !== input.value) return clear('请重新检查规则');
            try {
                Services.prefs.setStringPref(key(pending.type), JSON.stringify(pending.rules));
                current();
                input.value = get('file').value = '';
                clear('已应用 ' + pending.rules.length + ' 条规则');
            } catch (e) { clear(e.message); }
        };
        for (const type of ['latex', 'typst']) {
            const button = get('reset-' + type);
            button.onclick = () => {
                if (!window.confirm(button.textContent + '？当前导入的同类规则会被清除。')) return;
                Services.prefs.clearUserPref(key(type));
                current();
                clear('已重置');
            };
        }
        current();
    }
    // Zotero loads pane scripts immediately before inserting the XHTML fragment.
    const observer = new MutationObserver(() => {
        if (!get('snippets')) return;
        observer.disconnect();
        setup();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
})();
