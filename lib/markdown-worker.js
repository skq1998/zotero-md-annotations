// Markdown, math and Typst placeholders are prepared off the UI thread.
importScripts('markdown-it.min.js', 'katex.min.js', 'physics.js');
const md = self.markdownit({ html: false, linkify: true, breaks: true, xhtmlOut: true });

function isValidDelim(state, pos) {
    let max = state.posMax, can_open = true, can_close = true;
    let prevChar = pos > 0 ? state.src.charCodeAt(pos - 1) : -1;
    let nextChar = pos + 1 <= max ? state.src.charCodeAt(pos + 1) : -1;
    if (prevChar === 0x20 || prevChar === 0x09 || (nextChar >= 0x30 && nextChar <= 0x39)) can_close = false;
    if (nextChar === 0x20 || nextChar === 0x09) can_open = false;
    return { can_open: can_open, can_close: can_close };
}
function math_inline(state, silent) {
    let start, match, token, res, pos;
    if (state.src[state.pos] !== "$") return false;

    // Support $$...$$ inline display math
    if (state.src.slice(state.pos, state.pos + 2) === "$$") {
        start = state.pos + 2;
        match = start;
        while ((match = state.src.indexOf("$$", match)) !== -1) {
            pos = match - 1;
            while (state.src[pos] === "\\") pos -= 1;
            if ((match - pos) % 2 === 1) break;
            match += 2;
        }
        if (match === -1) {
            if (!silent) state.pending += "$$";
            state.pos = start;
            return true;
        }
        if (!silent) {
            token = state.push('math_block', 'math', 0);
            token.block = true;
            token.markup = "$$";
            token.content = state.src.slice(start, match);
        }
        state.pos = match + 2;
        return true;
    }

    // Standard $...$ inline math
    res = isValidDelim(state, state.pos);
    if (!res.can_open) {
        if (!silent) state.pending += "$";
        state.pos += 1;
        return true;
    }
    start = state.pos + 1;
    match = start;
    while ((match = state.src.indexOf("$", match)) !== -1) {
        pos = match - 1;
        while (state.src[pos] === "\\") pos -= 1;
        if ((match - pos) % 2 === 1) break;
        match += 1;
    }
    if (match === -1) {
        if (!silent) state.pending += "$";
        state.pos = start;
        return true;
    }
    if (match - start === 0) {
        if (!silent) state.pending += "$$";
        state.pos = start + 1;
        return true;
    }
    res = isValidDelim(state, match);
    if (res.can_close) {
        if (!silent) {
            token = state.push('math_inline', 'math', 0);
            token.markup = "$";
            token.content = state.src.slice(start, match);
        }
        state.pos = match + 1;
        return true;
    }
    if (!silent) state.pending += "$";
    state.pos = start;
    return true;
}

function math_block(state, startLine, endLine, silent) {
    let firstLine, lastLine, nextLine, lastPos,
        haveEndMarker = false,
        pos = state.bMarks[startLine] + state.tShift[startLine],
        max = state.eMarks[startLine];

    if (pos + 2 > max) { return false; }
    if (state.src.slice(pos, pos + 2) !== '$$') { return false; }

    firstLine = state.src.slice(pos + 2, max);

    if (silent) { return true; }

    if (firstLine.trim().slice(-2) === '$$') {
        // Single line expression: $$...$$
        firstLine = firstLine.trim().slice(0, -2);
        haveEndMarker = true;
        nextLine = startLine;
    } else {
        nextLine = startLine;
        for (;;) {
            nextLine++;
            if (nextLine >= endLine) { break; }
            pos = state.bMarks[nextLine] + state.tShift[nextLine];
            max = state.eMarks[nextLine];
            if (pos < max && state.tShift[nextLine] < state.blkIndent) { break; }
            if (state.src.slice(pos, max).trim().slice(-2) === '$$') {
                lastPos = state.src.slice(0, max).lastIndexOf('$$');
                lastLine = state.src.slice(pos, lastPos);
                haveEndMarker = true;
                break;
            }
        }
    }

    state.line = nextLine + (haveEndMarker ? 1 : 0);
    let token = state.push('math_block', 'math', 0);
    token.block = true;
    token.content = (firstLine && firstLine.trim() ? firstLine + '\n' : '')
        + state.getLines(startLine + 1, nextLine, state.tShift[startLine], true)
        + (lastLine && lastLine.trim() ? lastLine : '');
    token.content = token.content.trim();
    token.map = [ startLine, state.line ];
    token.markup = '$$';
    return true;
}
md.inline.ruler.after('escape', 'math_inline', math_inline);
md.block.ruler.after('blockquote', 'math_block', math_block, {
    alt: [ 'paragraph', 'reference', 'blockquote', 'list' ]
});
md.renderer.rules.math_inline = function(tokens, idx, options, env) {
    try { return katex.renderToString(physicsToTex(tokens[idx].content, env.macros), { throwOnError: false, strict: false, displayMode: false, output: 'html' }); }
    catch (err) { return md.utils.escapeHtml(tokens[idx].content); }
};
md.renderer.rules.math_block = function(tokens, idx, options, env) {
    try { return "<p>" + katex.renderToString(physicsToTex(tokens[idx].content, env.macros), { throwOnError: false, strict: false, displayMode: true, output: 'html' }) + "</p>"; }
    catch (err) { return "<p>" + md.utils.escapeHtml(tokens[idx].content) + "</p>"; }
};

const rules = md.renderer.rules;
const fence = rules.fence;
const inline = rules.code_inline;
rules.fence = (tokens, i, ...args) => {
    if (tokens[i].info.trim() !== 'typst') return fence(tokens, i, ...args);
    return '<pre class="md-typst">' + md.utils.escapeHtml(tokens[i].content) + '</pre>\n';
};
rules.code_inline = (tokens, i, ...args) => {
    const match = /^typst:\s*([\s\S]+)$/.exec(tokens[i].content);
    if (!match) return inline(tokens, i, ...args);
    return '<code class="md-typst">' + md.utils.escapeHtml(match[1]) + '</code>';
};


// The user's own LaTeX commands come along with a text that may need them.
self.onmessage = ({ data }) => {
    try {
        self.postMessage({ html: md.render(data.text ?? data, { macros: data.macros }) });
    } catch (e) {
        self.postMessage({ error: e.message });
    }
};
