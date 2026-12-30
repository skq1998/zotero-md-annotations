// Runs after markdown-worker.js in a scope of its own, and turns Markdown into the
// HTML of Zotero notes. Formulas become Zotero's own formula nodes.
const formula = (tex, display) => display ?
    '<pre class="math">$$' + md.utils.escapeHtml(tex.trim()) + '$$</pre>' :
    '<span class="math">$' + md.utils.escapeHtml(tex.trim()) + '$</span>';
// Notes only know LaTeX. Return nothing if a Typst formula has no equivalent.
function typstToTex(source) {
    try {
        const tex = typst2tex(source.trim());
        // Typst code such as #sym.alpha comes back as text.
        if (tex.includes('\\#')) return '';
        katex.renderToString(tex, {throwOnError: true, strict: false});
        return tex;
    } catch (e) {
        return '';
    }
}
const {rules: noteRules} = md.renderer;
const {code_inline: plainCode, fence: plainFence} = noteRules;
noteRules.math_inline = (tokens, i) => formula(tokens[i].content);
noteRules.math_block = (tokens, i) => formula(tokens[i].content, true);
noteRules.code_inline = (tokens, i, ...args) => {
    const source = /^typst:\s*([\s\S]+)$/.exec(tokens[i].content)?.[1];
    const tex = source && typstToTex(source);
    if (tex) return formula(tex);
    return source ? '<code>' + md.utils.escapeHtml(tokens[i].content) + '</code>' : plainCode(tokens, i, ...args);
};
noteRules.fence = (tokens, i, ...args) => {
    const {info, content} = tokens[i];
    if (info.trim() !== 'typst') return '<pre>' + md.utils.escapeHtml(content.replace(/\n$/, '')) + '</pre>';
    // A block is a whole document. Only convert it if it is nothing but one formula.
    const source = /^\s*\$\s([^$]+)\s\$\s*$/.exec(content)?.[1];
    const tex = source && typstToTex(source);
    return tex ? formula(tex, true) : '<pre>' + md.utils.escapeHtml(content.replace(/\n$/, '')) + '</pre>';
};
noteRules.code_block = noteRules.fence;
// Notes store pictures as attachments. Do not load them from elsewhere.
noteRules.image = (tokens, i) => md.utils.escapeHtml('![' + tokens[i].content + '](' + tokens[i].attrGet('src') + ')');
self.noteHTML = text => md.render(text);
