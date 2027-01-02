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
    if (!text || !/[$`]/.test(text)) return '';
    // Consume escapes and literal code before testing dollar pairs. A closing
    // dollar cannot precede a digit (prices) or belong to an unmatched pair.
    const token = /\\[\\$`]|~~~[^\n]*\n[\s\S]*?(?:\n~~~|$)|(`+)([^`]*)\1|\$\$((?:\\[\s\S]|[^$\\])+)\$\$|\$\$|\$(?!\s)((?:\\[^\n]|[^$\\\n])+)(?<!\s)\$(?!\d)/g;
    const tokens = Array.from(text.matchAll(token));
    if (!tokens.some(([, ticks, code, display, inline]) =>
        inline || display?.trim() || (ticks === '`' && /^typst:\s*\S/.test(code)))) return '';
    // Zotero stores its own formatting in the text as these four tags.
    const format = part => part
        .replace(/<(sub|sup)>([^<$]+)<\/\1>/gi, (_, tag, value) =>
            '$' + (/sub/i.test(tag) ? '_' : '^') + '{' + value.trim() + '}$')
        .replace(/<(b|i)>(\s*)([^<]*?)(\s*)<\/\1>/gi, (_, tag, before, value, after) => {
            const mark = value && (/b/i.test(tag) ? '**' : '*');
            return before + mark + value + mark + after;
        });
    let result = '', offset = 0;
    for (const {0: part, index} of tokens) {
        result += format(text.slice(offset, index)) + part;
        offset = index + part.length;
    }
    return result + format(text.slice(offset));
}

// Even incomplete formulas and literal code must survive range adjustments.
// Keep the original text protection independent of preview eligibility.
function protectedQuote(text) {
    return !text || /\$\$[^$]+\$\$|\$(?!\s)[^$]*[^$\s]\$(?!\d)|`typst:[^`]+`/.test(text) || !!quoteMarkdown(text);
}

const isMark = type => type === 'highlight' || type === 'underline';

// Zotero captures the text again whenever a highlight changes its range. Leave an
// empty text empty, and never replace typed formulas.
function guardTypedText(manager, {waive, define}) {
    const {updateAnnotations} = manager;
    define(manager, 'updateAnnotations', annotations => {
        for (const change of waive(annotations)) {
            // Only a new range carries text and position together.
            if (change.text === undefined || !change.position) continue;
            const current = manager._getAnnotationByID(change.id);
            if (isMark(current?.type) && protectedQuote(current.text)) delete change.text;
        }
        return updateAnnotations.call(manager, annotations);
    });
    // The original lives on the prototype.
    return () => { delete manager.updateAnnotations; };
}

// Rebuild the visual lines of a PDF page from character positions. Every line gets a
// band of the same proportions around its baseline, whatever formulas it contains.
function textRows(chars) {
    const segments = [];
    let current = null, last = null;
    for (const char of chars) {
        if (char.rotation || char.diagonal) { current = null; continue; }
        const [left, , right] = char.rect;
        // Margin notes and the next column may follow without a line break.
        const space = current && left - last.rect[2];
        if (!current || last.lineBreakAfter || space > 3 * char.fontSize || right < last.rect[0] - char.fontSize ||
            (space > char.fontSize && (Math.abs(char.baseline - last.baseline) > 0.3 ||
                Math.abs(char.fontSize - last.fontSize) > 0.5))) {
            segments.push(current = []);
        }
        const wordStart = !current.length || last.spaceAfter || last.wordBreakAfter;
        current.push({left, right, wordStart, wordEnd: Boolean(char.spaceAfter || char.wordBreakAfter || char.lineBreakAfter),
            size: char.fontSize, baseline: char.baseline, cjk: /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(char.c)});
        last = char;
    }
    const rows = segments.map(glyphs => {
        const widths = new Map();
        let main;
        for (const glyph of glyphs) {
            const key = Math.round(glyph.baseline * 2) + '/' + Math.round(glyph.size * 2);
            const sum = widths.get(key) || {width: 0, glyph};
            sum.width += glyph.right - glyph.left;
            widths.set(key, sum);
            if (!main || sum.width > main.width) main = sum;
        }
        const {baseline, size} = main.glyph;
        // Full-size characters at another height belong to a displayed fraction. Exponents
        // and inline fractions are smaller, and must not make the line taller.
        const shifted = glyphs.filter(g => g.size > 0.85 * size && Math.abs(g.baseline - baseline) > 0.3 * size);
        const tall = shifted.length > 0.1 * glyphs.length;
        const heights = [baseline, ...tall ? shifted.map(g => g.baseline) : []];
        // Chinese, Japanese and Korean characters are taller than Latin letters.
        const height = (glyphs.some(g => g.cjk) ? 0.92 : 0.76) * size;
        return {glyphs, baseline, size, tall, bottom: Math.min(...heights) - 0.24 * size, top: Math.max(...heights) + height,
            left: Math.min(...glyphs.map(g => g.left)), right: Math.max(...glyphs.map(g => g.right))};
    }).sort((a, b) => (b.right - b.left) - (a.right - a.left));
    // Fractions and limits split a line. Return the pieces to the widest part.
    const merged = [];
    for (const row of rows) {
        const middle = (row.top + row.bottom) / 2;
        const host = merged.find(r => middle > r.bottom && middle < r.top && row.size <= r.size * 1.2 &&
            Math.max(row.left - r.right, r.left - row.right) < 0.7 * r.size);
        if (!host) { merged.push(row); continue; }
        host.glyphs.push(...row.glyphs);
        host.left = Math.min(host.left, row.left);
        host.right = Math.max(host.right, row.right);
    }
    // What remains side by side at different heights is a displayed formula.
    for (const a of merged) {
        a.tall ||= merged.some(b => Math.abs(a.baseline - b.baseline) > 0.3 * Math.min(a.size, b.size) &&
            Math.max(a.left - b.right, b.left - a.right) < 0.7 * a.size &&
            Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) > 0.15 * Math.min(a.size, b.size));
    }
    // Join its levels and limits into one tall line.
    const parts = merged.filter(row => row.tall).sort((a, b) => a.left - b.left);
    const others = merged.filter(row => !row.tall);
    const formulas = [];
    const touches = (a, b) => Math.max(a.left - b.right, b.left - a.right) < 1.2 * a.size &&
        Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) > -0.35 * Math.min(a.size, b.size);
    const absorb = (target, row) => {
        target.glyphs.push(...row.glyphs);
        for (const side of ['left', 'bottom']) target[side] = Math.min(target[side], row[side]);
        for (const side of ['right', 'top']) target[side] = Math.max(target[side], row[side]);
    };
    for (const part of parts) {
        const host = {...part, glyphs: [...part.glyphs]};
        for (let i = formulas.length - 1; i >= 0; i--) {
            if (touches(host, formulas[i])) absorb(host, formulas.splice(i, 1)[0]);
        }
        formulas.push(host);
    }
    const lines = others.filter(row => {
        const host = formulas.find(formula => touches(formula, row) && (row.size < 0.85 * formula.size ||
            Math.min(row.top, formula.top) - Math.max(row.bottom, formula.bottom) > 0.15 * row.size));
        if (host) absorb(host, row);
        return !host;
    });
    return [...lines, ...formulas].sort((a, b) => (b.top + b.bottom) - (a.top + a.bottom) || a.left - b.left);
}

function rowAt(rows, [x, y]) {
    let best, distance = Infinity;
    for (const row of rows) {
        if (x < row.left - 1.5 * row.size || x > row.right + 1.5 * row.size) continue;
        const gap = Math.max(row.bottom - y, y - row.top, 0);
        if (gap <= 0.25 * row.size && gap < distance) { best = row; distance = gap; }
    }
    return best;
}

// Prefer the edge of a word unless a letter edge is clearly closer. An edge that was
// chosen before stays where it is.
function nearestEdge(row, x, first) {
    const side = first ? 'left' : 'right', word = first ? 'wordStart' : 'wordEnd';
    return row.glyphs.reduce((best, glyph) => {
        const distance = Math.abs(glyph[side] - x);
        const cost = distance + (glyph[word] || distance < 0.01 ? 0 : 0.3 * row.size);
        return cost < best.cost ? {cost, x: glyph[side]} : best;
    }, {cost: Infinity});
}

// The lines of the column around a row, with an equation and its number joined.
// rowsOf returns immutable page rows. Keep only the most recent anchor per
// page so repeated pointer moves do not sort and rebuild the same column.
const lastColumn = new WeakMap();
function columnLines(rows, first) {
    const cached = lastColumn.get(rows);
    if (cached?.first === first) return cached.lines;
    // The line may be short. Take the column from the typical wide line around it, so
    // that centered formulas count and a title across two columns does not.
    const beside = (row, column) => Math.min(row.right, column.right) - Math.max(row.left, column.left) >=
        0.5 * Math.min(row.right - row.left, column.right - column.left);
    const wide = rows.filter(row => beside(row, first)).sort((a, b) => (b.right - b.left) - (a.right - a.left));
    wide.length = Math.ceil(wide.length / 2);
    const middle = side => wide.map(row => row[side]).sort((a, b) => a - b)[wide.length >> 1];
    const column = {left: Math.min(first.left, middle('left')), right: Math.max(first.right, middle('right'))};
    const lines = [];
    for (const row of rows) {
        if (row !== first && !beside(row, column)) continue;
        const line = lines.at(-1);
        // An equation and its number are one line.
        if (line && Math.min(line.top, row.top) - Math.max(line.bottom, row.bottom) > 0.15 * Math.min(line.size, row.size)) {
            line.top = Math.max(line.top, row.top);
            line.bottom = Math.min(line.bottom, row.bottom);
            line.glyphs = line.glyphs.concat(row.glyphs);
            line.rows.push(row);
            line.left = Math.min(line.left, row.left);
            line.right = Math.max(line.right, row.right);
        } else {
            lines.push({...row, rows: [row]});
        }
    }
    lastColumn.set(rows, {first, lines});
    return lines;
}

// One rectangle for each line between two ends. A free end isn't moved to a letter.
function markedLines(lines, start, end) {
    if (end.index < start.index || (end.index === start.index && end.x < start.x)) [start, end] = [end, start];
    const marked = lines.slice(start.index, end.index + 1);
    const left = Math.min(...marked.map(line => line.left)), right = Math.max(...marked.map(line => line.right));
    const edge = (line, point, first) => point.free ? Math.min(Math.max(point.x, line.left), line.right) :
        nearestEdge(line, point.x, first).x;
    return marked.map((line, i) => {
        let x1 = i ? line.left : edge(line, start, true);
        let x2 = i < marked.length - 1 ? line.right : edge(line, end, false);
        // Share the edges of the passage unless a line is indented or ends early.
        if (x1 === line.left && x1 - left < (i ? 1.2 : 0.3) * line.size) x1 = left;
        if (x2 === line.right && right - x2 < (i < marked.length - 1 ? 2 : 1.2) * line.size) x2 = right;
        return [x1, line.bottom, x2, line.top];
    });
}

// Follow the lines from one point to another like a text marker. While dragging,
// the moving end follows the pointer instead of jumping between letters.
function flowRects(rows, from, to, dragging = false) {
    const first = rowAt(rows, from);
    if (!first || first.tall) return null;
    const lines = columnLines(rows, first);
    const index = lines.findIndex(line => line.rows.includes(first));
    const gap = line => Math.max(line.bottom - to[1], to[1] - line.top, 0);
    return markedLines(lines, {index, x: from[0]},
        {index: lines.reduce((best, line, i) => gap(line) < gap(lines[best]) ? i : best, index), x: to[0], free: dragging})
        .filter(rect => rect[2] > rect[0]);
}

// A region is one solid block whose first line may start late and whose last line may
// end early. It is stored as up to three touching rectangles, which any Zotero shows.
function regionRects({left, bottom, right, top, start, end}) {
    const upper = start ? start[1] : top, lower = end ? end[1] : bottom;
    return [
        start && [start[0], upper, right, top],
        // Cuts that meet leave nothing in between, apart from rounding.
        upper - lower > 0.01 && [left, lower, right, upper],
        end && [left, bottom, end[0], lower]
    ].filter(Boolean);
}

function regionOf(rects) {
    if (!rects?.length || rects.length > 3) return null;
    const first = rects[0], last = rects[rects.length - 1];
    const region = {
        left: Math.min(...rects.map(r => r[0])), bottom: Math.min(...rects.map(r => r[1])),
        right: Math.max(...rects.map(r => r[2])), top: Math.max(...rects.map(r => r[3])), start: null, end: null
    };
    if (first[0] > region.left) region.start = [first[0], first[1]];
    if (last[2] < region.right) region.end = [last[2], last[3]];
    return sameRects(regionRects(region), rects, 0.01) ? region : null;
}

function sameRects(a, b, tolerance) {
    return a.length === b.length && a.every((rect, i) => rect.every((value, j) => Math.abs(value - b[i][j]) <= tolerance));
}

// Close the gaps between the lines of a marked passage.
function solidRegion(lines) {
    const first = lines[0], last = lines[lines.length - 1];
    const between = (a, b) => (a[1] + b[3]) / 2;
    return {
        left: Math.min(...lines.map(r => r[0])), right: Math.max(...lines.map(r => r[2])), top: first[3], bottom: last[1],
        start: [first[0], between(first, lines[1])], end: [last[2], between(lines[lines.length - 2], last)]
    };
}

function solidRects(lines) {
    if (lines.length < 2) return lines;
    const {start, end, ...box} = solidRegion(lines);
    return regionRects({...box, start: start[0] > box.left ? start : null, end: end[0] < box.right ? end : null});
}

// A shape part of the way from one region to another. Cuts without an area disappear.
function blendRegions(a, b, t) {
    const mix = (from, to) => from + (to - from) * t;
    const corner = {start: ({left, top}) => [left, top], end: ({right, bottom}) => [right, bottom]};
    const cut = name => (a[name] || b[name]) && [0, 1].map(i => mix((a[name] || corner[name](a))[i], (b[name] || corner[name](b))[i]));
    const next = {start: cut('start'), end: cut('end')};
    for (const side of ['left', 'bottom', 'right', 'top']) next[side] = mix(a[side], b[side]);
    const {start, end} = next, tiny = 0.05;
    if (start && start[0] > next.right - tiny) next.top = start[1];
    if (start && (start[0] < next.left + tiny || start[1] > next.top - tiny)) next.start = null;
    if (end && end[0] < next.left + tiny) next.bottom = end[1];
    if (end && (end[0] > next.right - tiny || end[1] < next.bottom + tiny)) next.end = null;
    return next;
}

const contour = ({left, bottom, right, top, start, end}) => [
    ...start ? [[left, start[1]], start, [start[0], top]] : [[left, top]], [right, top],
    ...end ? [[right, end[1]], end, [end[0], bottom]] : [[right, bottom]], [left, bottom]
];

const insideRows = ({left, bottom, right, top}, rows) => rows.filter(row => row.left < right && row.right > left &&
    (row.top + row.bottom) / 2 < top && (row.top + row.bottom) / 2 > bottom);
const isOneLine = (region, rows) => {
    const inside = insideRows(region, rows);
    return inside.length > 0 && region.top - region.bottom < 1.6 * Math.max(...inside.map(row => row.size));
};

// Squares set the box. Circles cut the first and last line inside it, so a single
// line has none.
function regionHandles(region, rows) {
    const {left, bottom, right, top, start, end} = region;
    return {
        ...start || end || !isOneLine(region, rows) ? {start: start || [left, top], end: end || [right, bottom]} : {},
        left: [left, (top + bottom) / 2], right: [right, (top + bottom) / 2],
        top: [(left + right) / 2, top], bottom: [(left + right) / 2, bottom]
    };
}

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

// The places where a cut falls between two lines. The line that the cut shortens is
// above the start and below the end, and at least one line stays on its other side.
function cutLevels(region, handle, rows) {
    const first = handle === 'start';
    const inside = insideRows(region, rows);
    return inside.flatMap(row => {
        const beyond = inside.filter(other => first ? other.top < row.top - 0.5 * row.size : other.bottom > row.bottom + 0.5 * row.size)
            .map(other => first ? other.top : other.bottom);
        const edge = first ? row.bottom : row.top;
        return beyond.length ? [{row, edge, y: (edge + (first ? Math.max(...beyond) : Math.min(...beyond))) / 2}] : [];
    });
}

// Where a circle can go: inside the box, and not past the other circle. Next to the
// upper or lower side it cuts the whole line there, so that it can be moved sideways
// from its corner. A free cut can also be lower than a line.
function cutPoint(region, handle, [x, y], rows, free) {
    const {left, bottom, right, top, start, end} = region;
    const first = handle === 'start';
    let low = first ? end ? end[1] : bottom : bottom, high = first ? top : start ? start[1] : top;
    if (!free || !region[handle]) {
        const levels = cutLevels(region, handle, rows).filter(({row}) =>
            Math.abs(first ? top - row.top : row.bottom - bottom) < 0.7 * row.size).map(level => level.y);
        if (levels.length && first) high = Math.max(Math.min(...levels), low);
        else if (levels.length) low = Math.min(Math.max(...levels), high);
    }
    return [clamp(x, left, right), clamp(y, low, high)];
}

// Close to text, cuts fall between lines and at words.
function snapCut(region, handle, [x, y], rows) {
    let best;
    for (const level of cutLevels(region, handle, rows)) {
        const cost = Math.abs(level.edge - y);
        if (cost < 1.2 * level.row.size && (!best || cost < best.cost)) best = {...level, cost};
    }
    if (!best) return [x, y];
    const near = nearestEdge(best.row, x, handle === 'start');
    return [near.cost < 1.5 * best.row.size ? near.x : x, best.y];
}

// Move one handle of a region. It follows the pointer while it is dragged and settles
// at the text when it is released, unless it is free.
function moveRegion(region, handle, point, rows, dragging = false, free = false, minimum = 3) {
    const next = {...region};
    const {left, bottom, right, top, start, end} = region;
    if (handle === 'left' || handle === 'right') {
        const first = handle === 'left';
        let [x] = point;
        const inside = dragging || free ? [] : insideRows({...region, [handle]: x}, rows);
        if (inside.length) {
            const size = Math.max(...inside.map(row => row.size));
            const column = first ? Math.min(...inside.map(row => row.left)) : Math.max(...inside.map(row => row.right));
            const near = isOneLine(region, rows) ? nearestEdge(inside.find(row => x > row.left && x < row.right) || inside[0], x, first).x : column;
            if (Math.abs(near - x) < size) x = near;
        }
        const others = [first ? right : left, start?.[0], end?.[0]].filter(v => v !== undefined);
        next[handle] = first ? Math.min(x, ...others.map(v => v - minimum)) : Math.max(x, ...others.map(v => v + minimum));
        return next;
    }
    if (handle === 'top' || handle === 'bottom') {
        const upper = handle === 'top', sign = upper ? 1 : -1;
        let [, y] = point;
        if (!dragging && !free) {
            const edges = rows.filter(row => row.left < right && row.right > left)
                .map(row => ({edge: row[handle], cost: Math.abs(row[handle] - y) / row.size}));
            const near = edges.reduce((a, b) => b.cost < a.cost ? b : a, {cost: 0.7});
            if (near.edge !== undefined) y = near.edge;
        }
        const own = upper ? 'start' : 'end', other = upper ? end : start;
        const opposite = upper ? bottom : top;
        next[handle] = y = upper ? Math.max(y, opposite + minimum) : Math.min(y, opposite - minimum);
        // Beyond the other cut, only the line that it shortens is left.
        if (other && sign * (y - other[1]) < (dragging ? 0.05 : minimum)) {
            next[upper ? 'right' : 'left'] = other[0];
            next.start = next.end = null;
            return next;
        }
        // The cut at this side keeps its distance, so that it stays in the last line.
        const cut = region[own];
        if (cut) {
            const limit = other ? other[1] : opposite;
            const level = y + cut[1] - region[handle];
            next[own] = [cut[0], upper ? Math.max(level, limit) : Math.min(level, limit)];
            if (!dragging && !free && y !== region[handle]) next[own] = settled(next, own, next[own], rows, minimum);
        }
        return next;
    }
    const at = cutPoint(region, handle, point, rows, free);
    next[handle] = dragging ? at : settled(region, handle, at, free ? [] : rows, minimum);
    const cut = next[handle], tiny = 0.05;
    // Keep a shape that can be stored at the sides of the box.
    if (cut && dragging) {
        const first = handle === 'start';
        const [x, y] = [first ? Math.min(cut[0], right - tiny) : Math.max(cut[0], left + tiny),
            first ? Math.max(cut[1], bottom + tiny) : Math.min(cut[1], top - tiny)];
        next[handle] = (first ? x < left + tiny || y > top - tiny : x > right - tiny || y < bottom + tiny) ? null : [x, y];
    }
    return next;
}

// The place of a released cut, or nothing if it is back at its corner.
function settled(region, handle, point, rows, minimum) {
    const {left, bottom, right, top} = region;
    const away = ([x, y]) => handle === 'start' ? x < left + minimum || y > top - minimum : x > right - minimum || y < bottom + minimum;
    if (away(point)) return null;
    const [x, y] = cutPoint(region, handle, snapCut(region, handle, point, rows), rows);
    if (away([x, y])) return null;
    return handle === 'start' ? [Math.min(x, right - minimum), Math.max(y, bottom + minimum)] : [Math.max(x, left + minimum), Math.min(y, top - minimum)];
}

// Draw a highlight or underline without selecting text: along the lines when the
// pointer starts on text, as a rectangle otherwise. Highlights are solid regions.
// The result is an ordinary Zotero annotation without captured text.
function installFreeHighlight(view, enabled, {waive, define, make}) {
    const {getActionAtPosition, getSelectedAnnotationAction, updateCursor, _getPageAnnotations, _onAddAnnotation} = view;
    const own = (object, values) => Object.assign(make({}), object, values);
    const round = value => Math.round(value * 1000) / 1000;
    const minimum = 3;
    const cache = new WeakMap();
    const rowsOf = pageIndex => {
        const chars = view._pdfPages?.[pageIndex]?.chars;
        if (!chars) return [];
        if (!cache.has(chars)) cache.set(chars, textRows(chars));
        return cache.get(chars);
    };
    const pointOf = position => position.rects[0].slice(0, 2);
    const untouched = annotation => protectedQuote(annotation.text);
    // Copying coordinates out of the reader is slow, and every redraw asks for all
    // annotations of a page. Zotero replaces a position instead of changing it.
    const regions = new WeakMap();
    const regionIn = annotation => {
        if (annotation.type !== 'highlight') return null;
        const {position} = annotation;
        let region = regions.get(position);
        if (region === undefined) {
            const {rects} = position;
            region = rects && rects.length <= 3 && !position.nextPageRects ?
                regionOf(Array.from(rects, rect => Array.from(rect))) : null;
            regions.set(position, region);
        }
        return region && untouched(annotation) ? region : null;
    };
    const cursors = {left: 'ew-resize', right: 'ew-resize', top: 'ns-resize', bottom: 'ns-resize', start: 'move', end: 'move'};

    define(view, 'getActionAtPosition', (position, event) => {
        const result = waive(getActionAtPosition.call(view, position, event));
        if (enabled() && !view._readOnly && !event.altKey && isMark(view._tool.type) && result.action?.type === 'selectText') {
            const {pageIndex} = position;
            const from = Array.from(pointOf(waive(position)));
            const row = rowAt(rowsOf(pageIndex), from);
            // Formulas with several levels are marked as a whole.
            result.action = make({type: 'mdFree', pageIndex, from, flow: Boolean(row && !row.tall)});
        }
        return result;
    });
    define(view, 'updateCursor', action => {
        updateCursor.call(view, action);
        const current = action && waive(action);
        if (current?.type === 'mdFree') {
            view._iframeWindow.document.getElementById('viewerContainer').style.cursor =
                current.handle ? cursors[current.handle] : current.id ? 'ew-resize' : current.flow ? 'text' : 'crosshair';
        }
    });
    define(view, 'getSelectedAnnotationAction', (selected, position) => {
        const annotation = waive(selected);
        const {rects, nextPageRects, pageIndex} = annotation.position;
        const region = regionIn(annotation);
        if (region && !view._readOnly && !annotation.readOnly) {
            const pointer = waive(position);
            if (pointer.pageIndex !== pageIndex) return null;
            const at = pointOf(pointer);
            const [px, py] = view.getViewPoint(make(at), pageIndex);
            // With the tool still active, the next passage may start right beside a handle.
            const reach = (isMark(view._tool.type) ? 5 : 7) * (view._iframeWindow.devicePixelRatio || 1);
            const points = regionHandles(region, rowsOf(pageIndex));
            let handle, nearest = reach;
            for (const name of Object.keys(points)) {
                const [hx, hy] = view.getViewPoint(make(points[name]), pageIndex);
                const distance = Math.hypot(hx - px, hy - py);
                if (distance < nearest) { handle = name; nearest = distance; }
            }
            if (!handle) return null;
            const target = points[handle];
            return make({type: 'mdFree', id: annotation.id, pageIndex, handle, flow: false,
                from: target, grab: [target[0] - at[0], target[1] - at[1]], origin: Array.from(at),
                rects: regionRects(region)});
        }
        const free = isMark(annotation.type) && rects?.length && !nextPageRects && untouched(annotation);
        if (!free) return getSelectedAnnotationAction.call(view, selected, position);
        const middle = rect => [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2];
        const row = rowAt(rowsOf(pageIndex), middle(rects[0]));
        const lines = row && !row.tall;
        // A rectangle offers the handles of Zotero's area tool.
        if (rects.length === 1 && !(lines && rects[0][3] - rects[0][1] < 1.4 * row.size)) {
            return getSelectedAnnotationAction.call(view, own(annotation, {type: 'image'}), position);
        }
        const action = waive(getSelectedAnnotationAction.call(view, selected, position));
        if (action?.type !== 'updateAnnotationRange' || !lines) return action;
        // Hold the other end in place, just inside its last letter.
        const head = rects[0], tail = rects[rects.length - 1];
        const starts = [head[0], middle(head)[1]], ends = [tail[2], middle(tail)[1]];
        const [x, y] = pointOf(waive(position));
        const away = point => Math.hypot(point[0] - x, point[1] - y);
        return make({type: 'mdFree', id: annotation.id, pageIndex, flow: true,
            from: Array.from(away(starts) < away(ends) ? ends : starts)});
    });
    // Zotero draws from this list. Show the color itself while drawing or resizing.
    const pages = new WeakSet();
    const drawHandles = page => {
        if (!page || pages.has(page) || !page._pushSelectedOutlines || !page._pushRangeGrippers) return;
        pages.add(page);
        const painted = new WeakMap();
        const native = {outlines: page._pushSelectedOutlines, grippers: page._pushRangeGrippers,
            highlight: page._pushHighlight, element: page._createRectElement};
        // Rounding could leave a hairline between touching rectangles at some zoom
        // levels. Draw the box of the region once and cut its corners out.
        define(page, '_pushHighlight', (items, annotation) => {
            const {position} = waive(annotation);
            const region = regionIn(waive(annotation));
            if (!region || (!region.start && !region.end)) return native.highlight.call(page, items, annotation);
            const list = waive(items);
            const look = [page._transform, annotation.color, view._themeColorScheme].join();
            const known = painted.get(position);
            if (known?.look === look) return list.push(known.item);
            const index = list.length;
            native.highlight.call(page, items, annotation);
            const rects = Array.from(list).slice(index).map(item => Array.from(item.rect));
            const box = [0, 1, 2, 3].map(i => Math[i < 2 ? 'min' : 'max'](...rects.map(rect => rect[i])));
            const clip = contour(region).map(point => Array.from(page._getViewPoint(make(point))).map((value, i) =>
                Math.round((value - box[i]) / (box[i + 2] - box[i]) * 100000) / 1000 + '%').join(' '));
            const item = list[index];
            item.rect = make(box);
            item.clip = `polygon(${clip.join(', ')})`;
            list.length = index + 1;
            painted.set(position, {look, item});
        });
        define(page, '_createRectElement', (doc, item) => {
            const element = native.element.call(page, doc, item);
            const {clip} = waive(item);
            if (clip) element.style.clipPath = clip;
            return element;
        });
        const selection = annotations => {
            const selected = Array.from(waive(view._selectedAnnotationIDs));
            const chosen = [];
            if (selected.length) for (const annotation of waive(annotations)) {
                if (selected.includes(annotation.id) && regionIn(annotation)) chosen.push(annotation);
            }
            return {selected, chosen};
        };
        const others = (annotations, chosen) => {
            if (!chosen.length) return annotations;
            const list = make([]);
            for (const annotation of waive(annotations)) if (!chosen.includes(annotation)) list.push(annotation);
            return list;
        };
        define(page, '_pushRangeGrippers', (items, annotations) =>
            native.grippers.call(page, items, others(annotations, selection(annotations).chosen)));
        define(page, '_pushSelectedOutlines', (items, annotations) => {
            const {selected, chosen} = selection(annotations);
            native.outlines.call(page, items, others(annotations, chosen));
            const list = waive(items);
            const path = (points, style) => list.push(make({kind: 'path', d: 'M' + points.map(point =>
                Array.from(page._getViewPoint(make(point))).map(value => Math.round(value * 100) / 100).join(' ')).join('L') + 'Z', ...style}));
            for (const annotation of chosen) {
                const region = regionIn(annotation);
                const {left, bottom, right, top} = region;
                path([[left, bottom], [right, bottom], [right, top], [left, top]], {stroke: '#6d95e0', strokeWidth: 1, dash: '4 3'});
                path(contour(region), {stroke: '#6d95e0', strokeWidth: 1.5});
                if (selected.length > 1 || view._readOnly || annotation.readOnly) continue;
                const points = regionHandles(region, rowsOf(annotation.position.pageIndex));
                // A dragged circle stays at the pointer when its cut has no area.
                const {action} = view;
                if (action?.type === 'mdFree' && action.triggered && action.id === annotation.id && action.circle) points[action.handle] = Array.from(action.circle);
                for (const [name, point] of Object.entries(points)) {
                    const [x, y] = page._getViewPoint(make(point));
                    const style = {fill: '#4072e5', stroke: '#ffffff', strokeWidth: 1};
                    if (name === 'start' || name === 'end') list.push(make({kind: 'circle', cx: x, cy: y, r: 5, ...style}));
                    else list.push(make({kind: 'path', d: `M${x - 4} ${y - 4}h8v8h-8Z`, ...style}));
                }
            }
        });
    };
    let sliding = null;
    define(view, '_getPageAnnotations', pageIndex => {
        for (const page of view._pages || []) if (page.pageIndex === pageIndex) drawHandles(page);
        const annotations = _getPageAnnotations.call(view, pageIndex);
        const {action} = view;
        // The slide also covers the moment before Zotero has saved the new position.
        if (sliding?.pageIndex === pageIndex && action?.type !== 'mdFree') {
            const index = annotations.findIndex(a => a.id === sliding.id);
            if (index >= 0) annotations[index] = own(annotations[index], {position: sliding.position});
            return annotations;
        }
        if (!action?.triggered || !action.position || !['mdFree', 'resize'].includes(action.type)) return annotations;
        const id = action.id || action.annotation?.id;
        if (id) {
            const index = annotations.findIndex(a => a.id === id && isMark(a.type));
            if (index >= 0) annotations[index] = own(annotations[index], {position: action.position});
        } else if (action.pageIndex === pageIndex) {
            const list = make([]);
            for (const annotation of annotations) list.push(annotation);
            list.push(own({}, {type: view._tool.type, color: view._tool.color, position: action.position}));
            return list;
        }
        return annotations;
    });
    // Hold Ctrl or Cmd to leave a handle exactly where it is released. Input methods
    // use Shift to switch languages.
    const move = (event, dragging) => {
        const {action} = view;
        if (action?.type !== 'mdFree') return;
        const {pageIndex, from} = action;
        const at = view.pointerEventToAltPosition(event, pageIndex);
        if (!at) return;
        const viewBox = view._iframeWindow.PDFViewerApplication.pdfViewer._pages[pageIndex].viewport.viewBox;
        const [x, y] = pointOf(waive(at)).map((value, i) => Math.min(Math.max(value, viewBox[i]), viewBox[i + 2]));
        const origin = action.origin || from;
        if (!action.triggered && Math.hypot(x - origin[0], y - origin[1]) < (action.id ? 1 : minimum)) return;
        const to = action.grab ? [x + action.grab[0], y + action.grab[1]] : [x, y];
        const free = event.ctrlKey || event.metaKey;
        const before = action.handle && regionOf(Array.from(action.rects, rect => Array.from(rect)));
        if (['start', 'end'].includes(action.handle)) action.circle = make(cutPoint(before, action.handle, to, rowsOf(pageIndex), free));
        const lines = action.flow && flowRects(rowsOf(pageIndex), Array.from(from), to, dragging);
        const rects = before ? regionRects(moveRegion(before, action.handle, to, rowsOf(pageIndex), dragging, free)) :
            action.flow ? (!action.id && view._tool.type === 'highlight' ? lines && solidRects(lines) : lines) :
            [[Math.min(from[0], x), Math.min(from[1], y), Math.max(from[0], x), Math.max(from[1], y)]];
        if (!rects?.length) return;
        action.position = make({pageIndex, rects: rects.map(rect => rect.map(round))});
        action.triggered = true;
        view._render(make([pageIndex]));
    };
    // Draw at most once per frame. A mouse may report several moves in between.
    let latest, pending = null;
    const follow = event => {
        if (view.action?.type !== 'mdFree') return;
        latest = event;
        pending ??= view._iframeWindow.requestAnimationFrame(() => {
            pending = null;
            move(latest, true);
        });
    };
    const settle = () => {
        if (pending !== null) view._iframeWindow?.cancelAnimationFrame(pending);
        pending = null;
    };
    // Let a released end slide to the line and word it is saved at.
    const slide = (id, pageIndex, from, to) => {
        const win = view._iframeWindow;
        if (!from || !to || sameRects(regionRects(from), regionRects(to), 0.5) ||
            win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const started = win.performance.now(), run = sliding = {id, pageIndex};
        const step = () => {
            if (sliding !== run) return;
            const t = (win.performance.now() - started) / 120;
            if (t >= 1 || (view.action?.type === 'mdFree' && view.action.triggered)) sliding = null;
            else {
                run.position = make({pageIndex, rects: regionRects(blendRegions(from, to, 1 - (1 - t) ** 3)).map(rect => rect.map(round))});
                win.requestAnimationFrame(step);
            }
            view._render(make([pageIndex]));
        };
        step();
    };
    let drawn;
    // Hand the shape to Zotero's own pointerup handler, which sorts and saves it.
    const release = event => {
        settle();
        const shown = view.action?.type === 'mdFree' && view.action.handle && view.action.position;
        move(event, false);
        const {action} = view;
        if (action?.type !== 'mdFree' || !action.triggered) return;
        if (action.id) {
            const regionAt = position => regionOf(Array.from(waive(position).rects, rect => Array.from(rect)));
            action.type = 'resize';
            action.annotation = make({id: action.id, type: 'highlight'});
            if (shown) slide(action.id, action.pageIndex, regionAt(shown), regionAt(action.position));
            return;
        }
        const {pageIndex} = action;
        const [left, bottom, right, top] = action.position.rects[0];
        if (!action.flow && (right - left < minimum || top - bottom < minimum)) return;
        drawn = action.position;
        action.type = 'image';
        // Zotero discards areas below 10 pt, which is higher than a line of small text.
        action.annotation = make({type: 'image', color: view._tool.color, pageLabel: view._getPageLabel(pageIndex, true),
            position: {pageIndex, rects: [[left, bottom, Math.max(right, left + 10), Math.max(top, bottom + 10)]]}});
    };
    view._iframeWindow.addEventListener('pointermove', follow);
    view._iframeWindow.addEventListener('pointerup', release, true);
    define(view, '_onAddAnnotation', (added, select) => {
        if (!drawn) return _onAddAnnotation.call(view, added, select);
        Object.assign(waive(added), {type: view._tool.type, text: '', position: drawn});
        drawn = null;
        const annotation = _onAddAnnotation.call(view, added, select);
        // Show the handles at once. Given a key event, Zotero keeps the focus in the page.
        if (annotation) view._onSelectAnnotations(make([waive(annotation).id]), make({key: ''}));
        return annotation;
    });
    return () => {
        settle();
        sliding = null;
        view._iframeWindow?.removeEventListener('pointermove', follow);
        view._iframeWindow?.removeEventListener('pointerup', release, true);
        for (const name of ['getActionAtPosition', 'updateCursor', 'getSelectedAnnotationAction', '_getPageAnnotations']) delete view[name];
        view._onAddAnnotation = _onAddAnnotation;
        for (const page of view._pages || []) {
            for (const name of ['_pushHighlight', '_createRectElement', '_pushSelectedOutlines', '_pushRangeGrippers']) delete page[name];
        }
    };
}

// Enter opens the popup of the selected annotation, if it isn't open. Continue in its
// comment, or in its card when the sidebar takes the place of the popup.
function installEnterToComment(view, outer, {waive}, editCard) {
    const frame = view._iframeWindow;
    const onKey = event => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key !== 'Enter' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const ids = Array.from(waive(view._selectedAnnotationIDs));
        if (ids.length !== 1) return;
        outer.defaultView.setTimeout(() => {
            if (outer.activeElement?.nodeName !== 'IFRAME' || waive(view._selectedAnnotationIDs)[0] !== ids[0]) return;
            const card = outer.querySelector(`.annotation-popup, [data-sidebar-annotation-id="${ids[0]}"]`);
            const fields = Array.from(card?.querySelectorAll('.cm-content, .comment .content[contenteditable="true"]:not(.my-markdown-rendered-view)') || []);
            const content = fields.find(element => element.getClientRects().length);
            if (!content) { fields.forEach(editCard); return; }
            content.focus();
            if (content.matches('.cm-content')) return;
            outer.getSelection().selectAllChildren(content);
            outer.getSelection().collapseToEnd();
        }, 60);
    };
    frame.addEventListener('keydown', onKey, true);
    return () => view._iframeWindow?.removeEventListener('keydown', onKey, true);
}

// Zotero converts the pointer to coordinates of the page where a drag began, so a note
// stops at its edge. Use the page under the pointer and leave the rest to Zotero.
function installNoteMoves(view, {waive, define, make}) {
    const {pointerEventToAltPosition, _handlePointerUp, _onUpdateAnnotations} = view;
    const moving = () => {
        const {action} = view;
        return action?.type === 'moveAndDrag' && action.annotation?.type === 'note' ? action : null;
    };
    define(view, 'pointerEventToAltPosition', (event, pageIndex, action) => {
        const at = moving() && view.pointerEventToPosition(event);
        return pointerEventToAltPosition.call(view, event, at ? waive(at).pageIndex : pageIndex, action);
    });
    // The last move may have been skipped, as Zotero limits their rate and ignores them while scrolling.
    define(view, '_handlePointerUp', (event, ...rest) => {
        const action = event.type === 'drop' && moving();
        const at = action && view.pointerEventToPosition(event);
        if (at) {
            const {pageIndex, rects: [[px, py]]} = waive(at);
            const {viewBox} = view._iframeWindow.PDFViewerApplication.pdfViewer._pages[pageIndex].viewport;
            const inside = (value, i) => Math.min(Math.max(value, viewBox[i] + 5), viewBox[i + 2] - 5);
            const [left, bottom, right, top] = action.annotation.position.rects[0];
            const x = inside(px, 0) - action.x, y = inside(py, 1) - action.y;
            action.position = make({pageIndex, rects: [[x, y, x + right - left, y + top - bottom]]});
            action.triggered = true;
        }
        return _handlePointerUp.call(view, event, ...rest);
    });
    define(view, '_onUpdateAnnotations', updates => {
        const action = moving();
        for (const update of action ? waive(updates) : []) {
            if (update.id === action.annotation.id && update.position &&
                update.position.pageIndex !== action.annotation.position.pageIndex) {
                update.pageLabel = view._getPageLabel(update.position.pageIndex, true);
            }
        }
        return _onUpdateAnnotations.call(view, updates);
    });
    // Show the dashed outline on the page that receives the note.
    const {_render} = view, pages = new Set();
    define(view, '_render', indexes => {
        if (moving()) for (const page of view._pages || []) {
            if (pages.has(page) || !page._pushAction) continue;
            pages.add(page);
            const native = page._pushAction;
            define(page, '_pushAction', items => {
                const action = moving();
                if (!action?.triggered || !action.position ||
                    action.position.pageIndex === action.annotation.position.pageIndex) return native.call(page, items);
                if (action.position.pageIndex !== page.pageIndex) return undefined;
                const {annotation} = action;
                action.annotation = Object.assign(make({}), annotation, {position: action.position});
                try { return native.call(page, items); } finally { action.annotation = annotation; }
            });
        }
        return _render.call(view, indexes);
    });
    // Pages rarely fit the window. Scroll while the pointer rests near its upper or lower edge.
    const frame = view._iframeWindow, edge = 48;
    let speed = 0, seen = 0, timer = null;
    const scroll = () => {
        timer = null;
        if (!speed || !moving() || Date.now() - seen > 600) return;
        frame.document.getElementById('viewerContainer').scrollTop += speed;
        timer = frame.requestAnimationFrame(scroll);
    };
    const over = event => {
        if (!moving()) return;
        const {top, bottom} = frame.document.getElementById('viewerContainer').getBoundingClientRect();
        const near = Math.max(top + edge - event.clientY, 0) || Math.min(bottom - edge - event.clientY, 0);
        speed = -Math.sign(near) * Math.ceil(Math.min(Math.abs(near), edge) / 4);
        seen = Date.now();
        if (speed) timer ??= frame.requestAnimationFrame(scroll);
    };
    frame.addEventListener('dragover', over);
    return () => {
        speed = 0;
        view._iframeWindow?.removeEventListener('dragover', over);
        for (const name of ['pointerEventToAltPosition', '_handlePointerUp', '_render']) delete view[name];
        view._onUpdateAnnotations = _onUpdateAnnotations;
        for (const page of pages) delete page._pushAction;
    };
}

// Untagged annotations use Zotero's native text editor.
const onTag = '#md', offTag = '#md-off';
function markdownOn(tags) {
    return Array.from(tags || []).some(tag => (tag.name ?? tag.tag) === onTag);
}
function isSwitchTag(name) { return name === onTag || name === offTag; }
function itemMarkdownOn(item) { return markdownOn(item.getTags()); }
function markdownTags(tags, comment, enabled) {
    const rest = Array.from(tags || [], tag => ({...tag})).filter(tag => ![onTag, offTag].includes(tag.name));
    // Keep an explicit opt-out for devices still running 1.1.0.
    rest.push({name: enabled ? onTag : offTag});
    return rest;
}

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
                !(item.hasTag('#md-note') || itemMarkdownOn(item))) return cell;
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
