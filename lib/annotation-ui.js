// Zotero.Item strips outer whitespace and normalizes Unicode on assignment.
// Keep the original draft in CodeMirror, including any unfinished last line.
function sameComment(a, b) {
    const left = a || '', right = b || '';
    return left === right || left.trim().normalize() === right.trim().normalize();
}

// One deadline per typing burst. A new keystroke only moves the idle timer.
function draftSchedule(clock, commit, markPending) {
    let idle, deadline, composing = false, deferred = false;
    function auto() {
        if (composing) { deferred = true; return; }
        return flush();
    }
    function watch(host) {
        host.addEventListener('compositionstart', () => {
            composing = true;
            clock.clearTimeout(idle);
        }, true);
        host.addEventListener('compositionend', () => {
            composing = false;
            // The final input event may follow compositionend. Resume the idle
            // period, or finish a deferred deadline/blur after DOM reconciliation.
            if (deadline != null) {
                clock.clearTimeout(idle);
                idle = clock.setTimeout(auto, deferred ? 50 : 2000);
            }
            deferred = false;
        }, true);
    }
    function cancel() {
        clock.clearTimeout(idle);
        clock.clearTimeout(deadline);
        idle = deadline = null;
        deferred = false;
    }
    function flush() {
        cancel();
        return commit();
    }
    function changed() {
        if (deadline == null) {
            markPending();
            deadline = clock.setTimeout(auto, 10000);
        }
        clock.clearTimeout(idle);
        if (!composing) idle = clock.setTimeout(auto, 2000);
    }
    return {changed, cancel, flush, auto, watch, composing: () => composing, pending: () => deadline != null};
}

// Text captured from a PDF may contain any Markdown character by accident. Treat it
// as Markdown only once the user has written a formula into it.
function quoteMarkdown(text) {
    // A closing $ follows no space and precedes no digit, so "$5 and $10" is plain text.
    const formula = /(\$\$[^$]+\$\$|\$(?!\s)[^$]*[^$\s]\$(?!\d)|`typst:[^`]+`)/;
    if (!formula.test(text || '')) return '';
    // Zotero stores its own formatting in the text as these four tags.
    return text.split(formula).map((part, i) => i % 2 ? part : part
        .replace(/<(sub|sup)>([^<$]+)<\/\1>/gi, (_, tag, value) =>
            '$' + (/sub/i.test(tag) ? '_' : '^') + '{' + value.trim() + '}$')
        .replace(/<(b|i)>(\s*)([^<]*?)(\s*)<\/\1>/gi, (_, tag, before, value, after) => {
            const mark = value && (/b/i.test(tag) ? '**' : '*');
            return before + mark + value + mark + after;
        })).join('');
}

// Only format visible library cells. Do not edit the item's title, comment or tag list.
function noteTitle(source) {
    let first = '', fence = '', math = false;
    for (const raw of source.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        if (fence) {
            if (line.startsWith(fence) && !line.slice(fence.length).replaceAll(fence[0], '')) fence = '';
            continue;
        }
        const start = line.match(/^`{3,}|^~{3,}/);
        if (start) { fence = start[0]; continue; }
        if (line.startsWith('$$')) {
            if (line === '$$' || !line.endsWith('$$')) math = !math;
            continue;
        }
        if (math) continue;
        const heading = line.match(/^#{1,6}\s+(.+)/);
        if (heading) {
            first = heading[1].replace(/\s+#+$/, '');
            break;
        }
        if (!first) first = line;
    }
    return first.replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/(\*\*|__|`|~~)(.+?)\1/g, '$2').replace(/\s+/g, ' ').trim();
}

function installNoteTitles(tree, decode) {
    const original = tree._renderCell;
    let active = true;
    function render(index, data, column, first) {
        const cell = original.apply(this, arguments);
        if (!active || !first || column?.dataKey !== 'title') return cell;
        try {
            const item = this.getRow(index)?.ref;
            if (!item?.isAnnotation?.() || item.annotationType !== 'note' ||
                !(item.hasTag('#md') || item.hasTag('#md-note'))) return cell;
            const label = cell.querySelector('.cell-text');
            if (!label || !item.annotationComment) return cell;
            const title = noteTitle(decode(item.annotationComment));
            if (!title) return cell;
            label.textContent = title;
            const page = item.annotationPageLabel;
            if (page) {
                const suffix = cell.ownerDocument.createElementNS('http://www.w3.org/1999/xhtml', 'span');
                suffix.textContent = '  ·  p. ' + page;
                suffix.style.opacity = '0.72';
                suffix.style.fontSize = '0.9em';
                label.appendChild(suffix);
            }
        } catch (error) {
            logToFile('Note title: ' + error.message);
        }
        return cell;
    }
    tree._renderCell = render;
    tree.tree?.invalidate();
    return () => {
        active = false;
        if (tree._renderCell === render) tree._renderCell = original;
        tree.tree?.invalidate();
    };
}
