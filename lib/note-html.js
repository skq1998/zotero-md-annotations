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
// Other Typst becomes a picture, if there is one for its code, or stays as source.
let pictures = {}, missing;
function picture(code, source) {
    missing?.add(code);
    const image = Object.hasOwn(pictures, code) && pictures[code];
    return image && `<img data-attachment-key="${md.utils.escapeHtml(image.key)}" width="${image.width}" height="${image.height}" alt="${md.utils.escapeHtml(source.startsWith('typst:') ? source : 'typst:\n' + source)}">`;
}
const {rules: noteRules} = md.renderer;
const {code_inline: plainCode, fence: plainFence} = noteRules;
noteRules.math_inline = (tokens, i, options, env) => formula(physicsToTex(tokens[i].content, env.macros));
noteRules.math_block = (tokens, i, options, env) => formula(physicsToTex(tokens[i].content, env.macros), true);
noteRules.code_inline = (tokens, i, ...args) => {
    const source = /^typst:\s*([\s\S]+)$/.exec(tokens[i].content)?.[1];
    const tex = source && typstToTex(source);
    if (tex) return formula(tex);
    return source ? picture('$' + source + '$', tokens[i].content) || '<code>' + md.utils.escapeHtml(tokens[i].content) + '</code>' : plainCode(tokens, i, ...args);
};
noteRules.fence = (tokens, i, ...args) => {
    const {info, content} = tokens[i];
    if (info.trim() !== 'typst') return '<pre>' + md.utils.escapeHtml(content.replace(/\n$/, '')) + '</pre>';
    // A block is a whole document. Only convert it if it is nothing but one formula.
    const source = /^\s*\$\s([^$]+)\s\$\s*$/.exec(content)?.[1];
    const tex = source && typstToTex(source);
    if (tex) return formula(tex, true);
    const image = picture(content, content.trim());
    return image ? '<p>' + image + '</p>' : '<pre>' + md.utils.escapeHtml(content.replace(/\n$/, '')) + '</pre>';
};
noteRules.code_block = noteRules.fence;
// Notes store pictures as attachments. Do not load them from elsewhere.
noteRules.image = (tokens, i) => md.utils.escapeHtml('![' + tokens[i].content + '](' + tokens[i].attrGet('src') + ')');
self.noteHTML = (text, images = '{}', macros = '') => {
    pictures = JSON.parse(images);
    return md.render(text, {macros});
};
// The Typst code in a text that needs pictures.
self.noteTypst = text => {
    pictures = {};
    missing = new Set();
    try {
        md.render(text);
        return JSON.stringify([...missing]);
    } finally {
        missing = null;
    }
};
