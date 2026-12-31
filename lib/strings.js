// Interface text. The Chinese source string is the key; other locales use English.
const english = {
    '公式补全': 'Math completion',
    '在 Markdown 批注中启用公式补全': 'Enable math completion in Markdown annotations',
    '在空行输入 mk，接着输入 x1/y，再按两次 Tab 回到正文。独立公式用 dm。': 'On a blank line, type mk followed by x1/y. Press Tab twice to return to the text. Use dm for display math.',
    '自动输入': 'Shortcuts',
    '公式入口 mk 和 dm': 'Start math with mk and dm',
    'Tab 跳出括号和公式': 'Tab out of brackets and math',
    '自动下标 x12': 'Subscripts (x12)',
    '自动分式 (a+b)/': 'Fractions ((a+b)/)',
    '后缀修饰 xhat、xvec': 'Modifiers (xhat, xvec)',
    '自动放大配对括号': 'Size paired brackets',
    '快捷词规则': 'Snippet rules',
    '每行写一个触发词，空格后写替换内容。按 Tab 从 $0 跳到 $1、$2。相同编号的占位符同步修改。': 'Write one trigger per line, followed by a space and its expansion. Tab moves from $0 to $1, $2 and so on. Matching numbers link fields.',
    '查看规则示例': 'Show examples',
    '用 re: 定义受限正则。[[0]] 代表第一个捕获组，输入 xcheck 会得到 \\check{x}。': 'Use re: for simple patterns. [[0]] refers to the first capture. Typing xcheck produces \\check{x}.',
    '填入默认 LaTeX 规则': 'Load LaTeX defaults',
    '填入默认 Typst 规则': 'Load Typst defaults',
    '保存规则': 'Save rules',
    '设置仅保存在本机': 'Settings are stored on this device only.',
    '规则尚未保存': 'Unsaved rules',
    '规则已保存': 'Rules saved',
    '开启公式补全': 'Turn on math completion',
    '关闭公式补全': 'Turn off math completion',
    '对所有 Markdown 编辑器生效': 'Applies to every Markdown editor',
    '公式补全已开启，对所有 Markdown 编辑器生效': 'Math completion is on in every Markdown editor',
    '公式补全已关闭，对所有 Markdown 编辑器生效': 'Math completion is off in every Markdown editor',
    '无法读取规则，请检查后重新保存': 'Could not load rules. Check and save them again.',
    '第 %s 行': 'Line %s',
    '不支持转义方括号': 'Escaped brackets are not supported',
    '不支持此重复模式': 'Unsupported repetition',
    '含不支持的正则语法': 'Unsupported pattern syntax',
    '正则无效或能匹配空串': 'Invalid pattern or matches empty input',
    '格式有误或触发词重复': 'Invalid rule or duplicate trigger',
    '捕获组不存在': 'Unknown capture group',
    '超出规则数量或长度限制': 'Too many rules or rule too long',
    '在右侧分栏编辑批注': 'Edit in right pane',
    '关闭分栏': 'Close split editor',
    '调整笔记宽度': 'Resize note pane',
    '待保存': 'Unsaved',
    '保存中…': 'Saving…',
    '已保存': 'Saved',
    '保存': 'Save',
    '未保存，请复制正文': 'Not saved. Copy your text.',
    '原批注已更改，未覆盖。请复制未保存的草稿：': 'The annotation changed elsewhere and was not overwritten. Copy your unsaved draft:',
    '在独立窗口编辑批注': 'Edit in a separate window',
    '只读批注': 'Read-only annotation',
    '切换到原生文本': 'Switch to plain text',
    '切换到普通文本': 'Switch to plain text',
    '启用 Markdown': 'Enable Markdown',
    '添加标签…': 'Add tags…',
    '预览': 'Preview',
    '编辑': 'Edit',
    '源码': 'Source',
    '显示方式': 'View',
    '点击编辑源码': 'Click to edit the source',
    '批注': 'Annotation',
    'Markdown 批注': 'Markdown annotation',
    'Markdown 笔记': 'Markdown note',
    'PDF 批注': 'PDF annotation',
    'PDF 位置': 'PDF location',
    '第 %s 页': 'Page %s',
    '批注所在页': 'Page of the annotation',
    '后退到批注': 'Back to the annotation',
    '前进到原阅读位置': 'Forward to where you were reading',
    '高亮原文': 'Highlighted text',
    '双击可修改原文，公式写成 $…$': 'Double-click to edit this text. Write formulas as $…$',
    '在侧栏双击高亮原文可修改，公式写成 $…$': 'Double-click this text in the PDF sidebar to edit it. Write formulas as $…$',
    '区域高亮，不选文字': 'Highlight a region, without selecting text',
    '自由下划线，不选文字': 'Underline freely, without selecting text',
    '行号': 'Line numbers',
    '显示行号': 'Show line numbers',
    '隐藏行号': 'Hide line numbers',
    '更多': 'More',
    '定位失败，请检查文献是否可用': 'Could not open the location. Check that the PDF is available.',
    '尚未确认保存，请点击保存重试': 'Not confirmed as saved. Click Save to retry.',
    '原批注已删除，请复制未保存的内容': 'The annotation was deleted. Copy your unsaved text.',
    '未保存，请定位到原批注重试或复制内容': 'Not saved. Go back to the annotation and retry, or copy your text.',
    '未确认保存': 'Not confirmed as saved',
    '尚未确认保存。关闭可能丢失更改，建议先复制内容。': 'Not confirmed as saved. Closing may lose changes, so copy your text first.',
    '继续编辑': 'Keep editing',
    '放弃未保存的更改并关闭': 'Discard changes and close',
    '立即保存 (Ctrl / ⌘ + S)': 'Save now (Ctrl / ⌘ + S)',
    '开启诊断': 'Start diagnostics',
    '停止诊断': 'Stop diagnostics',
    '重新诊断': 'Restart diagnostics',
    '导出 JSON': 'Export JSON',
    '仅在内存中记录本窗口的性能数据，不含正文。重新开始会清空上次记录。': 'Records performance data for this window in memory only, without your text. Restarting clears the last recording.',
    '停止记录并保存到本地': 'Stop recording and save to a local file',
    '记录中 · 仅本窗口': 'Recording · this window only',
    '已停止 · %s 条': 'Stopped · events: %s',
    '已导出': 'Exported',
    '已取消 · 可重新导出': 'Cancelled · you can export again',
    '导出失败，请重试': 'Export failed. Try again.',
    '导出性能诊断': 'Export performance diagnostics'
};

function tr(text, value) {
    const chinese = /^zh\b/i.test(Zotero.locale || '');
    return ((!chinese && english[text]) || text).replace('%s', () => value);
}

// Static markup is written in Chinese.
function translateDocument(doc) {
    if (tr('保存') === '保存') return;
    for (const element of doc.querySelectorAll('*')) {
        for (const name of ['title', 'aria-label']) {
            if (element.hasAttribute(name)) element.setAttribute(name, tr(element.getAttribute(name)));
        }
        if (!element.childElementCount && english[element.textContent]) {
            element.textContent = tr(element.textContent);
        }
    }
}
