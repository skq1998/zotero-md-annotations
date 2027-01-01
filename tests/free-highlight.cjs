const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');
const ui = {logToFile: assert.fail};
vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/annotation-ui.js'), 'utf8'), ui);
const access = {
    waive: value => value,
    define: (target, name, method) => { target[name] = method; },
    make: value => value
};
const plain = value => JSON.parse(JSON.stringify(value));

// A new range neither fills an empty highlight nor replaces a typed formula.
class Manager {
    items = new Map();
    updateAnnotations(changes) { for (const change of changes) Object.assign(this.items.get(change.id), change); }
    _getAnnotationByID(id) { return this.items.get(id); }
}
const manager = new Manager();
const releaseText = ui.guardTypedText(manager, access);
for (const [text, expected] of [['', ''], ['typed $x^2$', 'typed $x^2$'], ['\\$x\\$', '\\$x\\$'], ['captured', 'again']]) {
    manager.items.set('A', {id: 'A', type: 'highlight', text});
    manager.updateAnnotations([{id: 'A', text: 'again', position: {}, sortIndex: '1'}]);
    assert.equal(manager.items.get('A').text, expected);
    assert.equal(manager.items.get('A').sortIndex, '1');
}
manager.updateAnnotations([{id: 'A', text: ''}]);
assert.equal(manager.items.get('A').text, '');
releaseText();
assert.equal(manager.updateAnnotations, Manager.prototype.updateAnnotations);

// Two justified lines with a small exponent, a margin note, and a short last line.
const glyphs = (text, x, baseline, size = 10) => [...text].flatMap((c, i) => c === ' ' ? [] : [{
    c, fontSize: size, baseline, rotation: 0, spaceAfter: text[i + 1] === ' ',
    rect: [x + i * 5, baseline - 2, x + i * 5 + 5, baseline + 7]
}]);
const line = (...parts) => { const all = parts.flat(); all.at(-1).lineBreakAfter = true; return all; };
const chars = [
    ...line(glyphs('note', 20, 99.5, 8)),
    ...line(glyphs('aaaa bbbb cccc', 100, 100)),
    ...line(glyphs('dd', 100, 88), glyphs('2', 110, 92, 6), glyphs(' eeee ffff', 115, 88)),
    ...line(glyphs('ggg', 100, 76))
];
const rows = ui.textRows(chars);
assert.deepEqual(plain(rows.map(r => [r.left, r.right, r.baseline])),
    [[100, 170, 100], [20, 40, 99.5], [100, 165, 88], [100, 115, 76]]);
const band = baseline => [baseline - 2.4, baseline + 7.6];
const flow = (from, to) => plain(ui.flowRects(rows, from, to));
// The first line starts at the word, full lines share both edges, heights are equal.
const expected = [
    [125, band(100)[0], 170, band(100)[1]], [100, band(88)[0], 170, band(88)[1]], [100, band(76)[0], 115, band(76)[1]]
];
assert.deepEqual(flow([126.5, 102], [113, 78]), expected);
assert.deepEqual(flow([113, 78], [126.5, 102]), expected);
assert.deepEqual(flow([124, 102], [146, 101]), [[125, band(100)[0], 145, band(100)[1]]]);
// Letters inside a word can be reached, and an edge that was chosen is kept.
assert.deepEqual(flow([125, 102], [135.4, 101]), [[125, band(100)[0], 135, band(100)[1]]]);
assert.deepEqual(flow([130, 102], [145, 101]), [[130, band(100)[0], 145, band(100)[1]]]);
assert.equal(ui.flowRects(rows, [300, 100], [310, 80]), null);
assert.equal(ui.flowRects(rows, [120, 60], [310, 80]), null);

// A displayed fraction starts a rectangle, and a passage across it covers all levels.
const formula = ui.textRows([
    ...line(glyphs('aaaa bbbb cccc', 100, 200)), ...line(glyphs('nn', 120, 183)), ...line(glyphs('= xyz', 135, 176)),
    ...line(glyphs('mm', 120, 169)), ...line(glyphs('dddd eeee', 100, 150))
]);
assert.deepEqual(plain(formula.map(r => r.tall)), [false, true, false]);
assert.equal(ui.flowRects(formula, [121, 185], [140, 172]), null);
assert.deepEqual(plain(ui.flowRects(formula, [101, 202], [119, 152])),
    [[100, band(200)[0], 170, band(200)[1]], [120, band(169)[0], 170, band(183)[1]], [100, band(150)[0], 120, band(150)[1]]]);

// PDF text often runs a denominator into the rest of the formula.
const mixed = ui.textRows([...line(glyphs('nn', 120, 183)), ...line(glyphs('N', 155, 186)), ...line(glyphs('mm', 120, 169), glyphs('[1]=', 132, 176))]);
assert.deepEqual(plain(mixed.map(r => [r.tall, r.left, r.right, r.bottom, r.top])), [[true, 120, 160, band(169)[0], band(186)[1]]]);

// A short line and a centered formula share a column, another column does not.
const page = ui.textRows([
    ...[200, 188, 176].flatMap(y => line(glyphs('aaaa bbbb cccc dddd eeee', 100, y))), ...line(glyphs('as', 100, 164)),
    ...line(glyphs('x = y', 150, 148)), ...line(glyphs('aaaa bbbb cccc dddd eeee', 100, 132)),
    ...[200, 188, 176, 164, 148, 132].flatMap(y => line(glyphs('ffff gggg hhhh iiii jjjj', 240, y)))
]);
assert.deepEqual(plain(ui.flowRects(page, [101, 166], [119, 134])).map(r => [r[0], r[2]]), [[100, 110], [150, 175], [100, 120]]);

// While an end is dragged, a small move of the pointer changes the shape a little.
{
    const text = ui.textRows([200, 188, 176, 164, 152, 140].flatMap((y, i) =>
        line(glyphs(['aaaa bbbb cccc dddd eeee', 'aaaa bbbb cccc dddd eeee', 'aaaa bbbb cccc'][i % 3], 100, y))));
    assert.equal(ui.columnLines(text, text[0]), ui.columnLines(text, text[0]));
    assert.notEqual(ui.columnLines(text, text[0]), ui.columnLines(text, text[1]));
    const glide = (from, to) => plain(ui.glideRects(text, from, to));
    const span = (rects, y) => rects.filter(r => r[1] < y && y <= r[3]).map(r => [r[0], r[2]])[0] || [0, 0];
    const change = (a, b) => {
        let area = 0;
        for (let y = 120.03; y < 220; y += 0.1) {
            const [l1, r1] = span(a, y), [l2, r2] = span(b, y);
            area += 0.1 * (r1 - l1 + r2 - l2 - 2 * Math.max(0, Math.min(r1, r2) - Math.max(l1, l2)));
        }
        return area;
    };
    const lowest = rects => Math.min(...rects.map(r => r[1])), highest = rects => Math.max(...rects.map(r => r[3]));
    for (const [from, x, first, last] of [[[101, 202], 140, 186, 130], [[101, 202], 99, 186, 130], [[218, 154], 130, 170, 215]]) {
        const sign = Math.sign(last - first);
        let before = glide(from, [x, first]);
        for (let y = first; sign * (last - y) > 0; y += sign * 0.25) {
            const now = glide(from, [x, y]);
            assert.ok(now.length && now.every(r => r[2] > r[0] && r[3] > r[1]), JSON.stringify([y, now]));
            assert.ok(ui.regionOf(now), 'not a region at ' + y + ' ' + JSON.stringify(now));
            assert.ok(change(before, now) < 130, 'jump of ' + change(before, now) + ' at ' + y);
            before = now;
        }
    }
    // It moves between the lines, and rests on the shape that will be saved.
    const saved = y => plain(ui.solidRects(ui.flowRects(text, [101, 202], [144.9, y])));
    assert.deepEqual(glide([101, 202], [145, 178.6]), saved(178.6));
    assert.deepEqual(glide([101, 202], [145, 179.8]), saved(178.6));
    const half = lowest(glide([101, 202], [145, 172.6]));
    assert.ok(half < lowest(saved(178.6)) - 4 && half > lowest(saved(166.6)) + 4);
    assert.ok(highest(glide([218, 154], [130, 172.6])) > highest(glide([218, 154], [130, 166.6])) + 4);
    // On the line that is held, it is a single rectangle. Headings of formulas have none.
    assert.equal(glide([101, 202], [145, 203]).length, 1);
    assert.equal(ui.glideRects(formula, [121, 185], [140, 172]), null);
    // A free cut follows the pointer and falls between lines when it is released.
    const box = {left: 100, bottom: 148, right: 220, top: 208, start: null, end: null};
    assert.deepEqual(plain(ui.moveRegion(box, 'end', [150, 171], text, true).end), [150, 171]);
    assert.notEqual(ui.moveRegion(box, 'end', [150, 171], text).end[1], 171);
}

const container = {style: {}};
const listeners = {};
let frames = [], renders = [];
const nextFrame = () => { for (const callback of frames.splice(0)) callback?.(); };
const saved = [];
class View {
    _tool = {type: 'highlight', color: '#ffd400'};
    _annotations = [];
    _pdfPages = {2: {chars}};
    action = null;
    _iframeWindow = {
        PDFViewerApplication: {pdfViewer: {_pages: {2: {viewport: {viewBox: [0, 0, 600, 800]}}}}},
        document: {getElementById: () => container},
        requestAnimationFrame: callback => frames.push(callback),
        cancelAnimationFrame(id) { frames[id - 1] = null; },
        addEventListener(name, listener) { listeners[name] = listener; },
        removeEventListener(name) { delete listeners[name]; }
    };
    getActionAtPosition() { return {action: {type: 'selectText'}, selectAnnotations: []}; }
    updateCursor() { container.style.cursor = 'default'; }
    getSelectedAnnotationAction({type}) { return {type: type === 'image' ? 'resize' : 'updateAnnotationRange'}; }
    pointerEventToAltPosition({at}) { return {rects: [[...at, ...at]]}; }
    _getPageAnnotations() { return this._annotations.slice(); }
    _getPageLabel() { return 'iii'; }
    _render(pages) { renders.push(plain(pages)); }
    getViewPoint([x, y]) { return [x, 800 - y]; }
    _pages = [2].map(pageIndex => Object.assign(Object.create({ native: [],
        _getViewPoint: ([x, y]) => [x, 800 - y],
        _pushHighlight(items, {position}) { for (const [a, b, c, d] of position.rects) items.push({kind: 'rect', rect: [a, 800 - d, c, 800 - b]}); },
        _createRectElement: () => ({style: {}}),
        _pushSelectedOutlines() {}, _pushRangeGrippers(items, list) { this.native = list; }}), {pageIndex}));
    _selectedAnnotationIDs = ['A'];
}
const view = new View();
const save = annotation => { saved.push(annotation); return annotation; };
view._onAddAnnotation = save;
let enabled = false;
const restore = ui.installFreeHighlight(view, () => enabled, access);
const actionFor = (at, event = {}) => view.getActionAtPosition({pageIndex: 2, rects: [[...at, ...at]]}, event).action;
assert.equal(actionFor([300, 300]).type, 'selectText');

enabled = true;
assert.equal(actionFor([300, 300], {altKey: true}).type, 'selectText');
view._tool.type = 'pointer';
assert.equal(actionFor([300, 300]).type, 'selectText');
view._tool.type = 'underline';

function draw(from, to) {
    view.action = actionFor(from);
    view.updateCursor(view.action);
    listeners.pointermove({at: from});
    listeners.pointermove({at: to});
    assert.equal(frames.length, 1);
    renders = [];
    nextFrame();
    assert.ok(renders.length <= 1 && renders.every(pages => pages.join() === '2'));
    if (view.action.triggered) {
        assert.equal(view._getPageAnnotations(2)[0].type, view._tool.type);
        assert.equal(view._getPageAnnotations(1).length, 0);
    }
    listeners.pointerup({at: to});
    const area = view.action.type === 'image' && view.action.annotation;
    if (area) {
        // Zotero's own check in its pointerup handler.
        const [left, bottom, right, top] = area.position.rects[0];
        assert.ok(right - left >= 10 && top - bottom >= 10);
        view._onAddAnnotation(area);
    }
    view.action = null;
    return saved.pop();
}
const box = draw([300, 320], [360, 326]);
assert.equal(container.style.cursor, 'crosshair');
assert.deepEqual(plain(box), {type: 'underline', color: '#ffd400', pageLabel: 'iii', text: '', position: {pageIndex: 2, rects: [[300, 320, 360, 326]]}});
assert.equal(draw([300, 320], [301, 321]), undefined);
assert.equal(draw([300, 320], [301, 360]), undefined);
assert.deepEqual(plain(draw([590, 790], [700, 900]).position.rects[0]), [590, 790, 600, 800]);
assert.deepEqual(plain(draw([126.5, 102], [113, 78]).position.rects), expected);
assert.equal(container.style.cursor, 'text');
// Annotations made in any other way pass unchanged.
view._onAddAnnotation({type: 'image'});
assert.equal(saved.pop().type, 'image');

// Without captured text, both ends of a marked passage follow the lines again.
enabled = false;
const mark = {id: 'A', type: 'underline', text: '', position: {pageIndex: 2, rects: expected}};
const actionOf = (annotation, at = [0, 0]) => view.getSelectedAnnotationAction(annotation, {pageIndex: 2, rects: [[...at, ...at]]});
view._annotations = [mark];
for (const [handle, to, rects, [index, side, x]] of [
    [[115, 78], [146, 90], [expected[0], [100, band(88)[0], 140, band(88)[1]]], [1, 2, 146]],
    [[125, 102], [101, 90], [[100, band(88)[0], 165, band(88)[1]], expected[2]], [0, 0, 101]]
]) {
    view.action = actionOf(mark, handle);
    listeners.pointermove({at: to});
    nextFrame();
    // The end follows the pointer and finds the letters when it is released.
    const dragged = rects.map(rect => [...rect]);
    dragged[index][side] = x;
    assert.deepEqual(plain(view._getPageAnnotations(2)[0].position.rects), dragged);
    listeners.pointerup({at: to});
    assert.equal(view.action.type, 'resize');
    assert.equal(view.action.annotation.id, 'A');
    assert.deepEqual(plain(view.action.position.rects), rects);
    view.action = null;
}
assert.equal(actionOf({...mark, text: 'captured'}).type, 'updateAnnotationRange');
// An underlined rectangle keeps the handles of an area.
const area = {...mark, position: {pageIndex: 2, rects: [[300, 300, 400, 380]]}};
assert.equal(actionOf(area).type, 'resize');
assert.equal(actionOf({...area, text: 'captured'}).type, 'updateAnnotationRange');

// A highlight along the lines is one solid region: touching, without gaps.
enabled = true;
view._tool.type = 'highlight';
view._annotations = [];
const solid = plain(draw([126.5, 102], [113, 78]).position.rects);
assert.deepEqual(solid, [[125, 96.6, 170, 107.6], [100, 84.6, 170, 96.6], [100, 73.6, 115, 84.6]]);
assert.deepEqual(plain(ui.regionRects(ui.regionOf(solid))), solid);
assert.equal(ui.regionOf(expected), null);
enabled = false;

// Handles of a region.
const region = {id: 'A', type: 'highlight', text: '', position: {pageIndex: 2, rects: [[300, 300, 400, 380]]}};
view._annotations = [region];
function pull(from, to) {
    view.action = actionOf(region, from);
    if (!view.action) return null;
    listeners.pointermove({at: to});
    listeners.pointerup({at: to});
    assert.equal(view.action.type, 'resize');
    region.position = plain(view.action.position);
    view.action = null;
    return region.position.rects;
}
assert.equal(pull([350, 340], [360, 340]), null);
assert.deepEqual(pull([401, 340], [451, 345]), [[300, 300, 450, 380]]);
assert.deepEqual(pull([300, 380], [330, 360]), [[330, 360, 450, 380], [300, 300, 450, 360]]);
assert.deepEqual(pull([450, 300], [400, 320]), [[330, 360, 450, 380], [300, 320, 450, 360], [300, 300, 400, 320]]);
// The sides stop at the cuts, and a cut never passes the other one.
assert.deepEqual(pull([300, 340], [440, 340]), [[330, 360, 450, 380], [327, 320, 450, 360], [327, 300, 400, 320]]);
assert.deepEqual(pull([330, 360], [340, 200]), [[340, 320, 450, 380], [327, 300, 400, 320]]);
assert.deepEqual(pull([340, 320], [320, 390]), [[327, 320, 450, 380], [327, 300, 400, 320]]);

// A released cut slides to its place. A new drag or unchanged shape doesn't.
{
    const win = view._iframeWindow;
    let time = 0;
    win.performance = {now: () => time};
    win.matchMedia = () => ({matches: false});
    frames = [];
    const shape = () => plain(view._getPageAnnotations(2).find(a => a.id === 'A').position.rects);
    region.position = {pageIndex: 2, rects: [[90, 60, 190, 112]]};
    view.action = actionOf(region, [190, 60]);
    listeners.pointermove({at: [140, 81]});
    nextFrame();
    const dragged = plain(view.action.position.rects);
    listeners.pointerup({at: [140, 81]});
    // Not even one frame shows the final place first.
    assert.deepEqual(shape(), dragged);
    region.position = plain(view.action.position);
    view.action = null;
    assert.notDeepEqual(region.position.rects, dragged);
    assert.deepEqual(shape(), dragged);
    time = 40; nextFrame();
    assert.notDeepEqual(shape(), dragged);
    assert.notDeepEqual(shape(), region.position.rects);
    time = 130; nextFrame();
    assert.deepEqual(shape(), region.position.rects);
    assert.equal(frames.filter(Boolean).length, 0);
    const savedPosition = plain(region.position);
    win.matchMedia = () => ({matches: true});
    region.position = {pageIndex: 2, rects: [[90, 60, 190, 112]]};
    view.action = actionOf(region, [190, 60]);
    listeners.pointermove({at: [140, 81]});
    nextFrame();
    listeners.pointerup({at: [140, 81]});
    assert.deepEqual(plain(view.action.position), savedPosition);
    region.position = savedPosition;
    assert.equal(frames.filter(Boolean).length, 0);
    view.action = null;
}

// It is painted as one element with its corners cut out, and has six handles.
const [paper] = view._pages, items = [];
region.position.rects = [[330, 360, 450, 380], [300, 320, 450, 360], [300, 300, 400, 320]];
paper._pushHighlight(items, region);
assert.deepEqual(plain(items), [{kind: 'rect', rect: [300, 420, 450, 500],
    clip: 'polygon(0% 25%, 20% 25%, 20% 0%, 100% 0%, 100% 75%, 66.667% 75%, 66.667% 100%, 0% 100%)'}]);
// Redraws reuse the shape instead of reading all coordinates again.
const [first] = items;
Object.defineProperty(region.position, 'rects', {configurable: true, get: assert.fail});
paper._pushHighlight(items, region);
assert.equal(items[1], first);
Object.defineProperty(region.position, 'rects', {value: [[330, 360, 450, 380], [300, 320, 450, 360], [300, 300, 400, 320]]});
// Another color or zoom level is painted anew.
paper._pushHighlight(items, {...region, color: '#ff6666'});
assert.notEqual(items[2], first);
items.length = 1;
assert.equal(paper._createRectElement(null, items[0]).style.clipPath, items[0].clip);
items.length = 0;
paper._pushSelectedOutlines(items, [region]);
assert.deepEqual([items.filter(i => i.kind === 'circle').length, items.filter(i => i.d?.includes('h8')).length], [2, 4]);
paper._pushRangeGrippers(items, [region, mark]);
assert.deepEqual(plain(paper.native.map(a => a.type)), ['underline']);

listeners.pointermove({at: [0, 0]});
restore();
assert.ok(!frames.some(Boolean));
assert.equal(Object.hasOwn(paper, '_pushHighlight'), false);
assert.deepEqual(listeners, {});
assert.equal(view.getActionAtPosition, View.prototype.getActionAtPosition);
assert.equal(view._getPageAnnotations, View.prototype._getPageAnnotations);
assert.equal(view._onAddAnnotation, save);
console.log('Free highlights and typed text passed');

// Dragged notes follow the pointer onto other pages.
{
    const viewBox = [0, 0, 600, 800], heard = {}, updates = [], drops = [], drawn = [];
    const container = {scrollTop: 100, getBoundingClientRect: () => ({top: 0, bottom: 600})};
    let queue = [];
    class Notes {
        action = null;
        _iframeWindow = {
            PDFViewerApplication: {pdfViewer: {_pages: [0, 1].map(() => ({viewport: {viewBox}}))}},
            document: {getElementById: () => container},
            requestAnimationFrame: callback => queue.push(callback),
            addEventListener(name, listener) { heard[name] = listener; },
            removeEventListener(name) { delete heard[name]; }
        };
        _pages = [0, 1].map(pageIndex => Object.assign(Object.create({
            _pushAction() { drawn.push([pageIndex, notes.action.annotation.position.pageIndex]); }
        }), {pageIndex}));
        pointerEventToPosition({page, at}) { return page === undefined ? null : {pageIndex: page, rects: [[...at, ...at]]}; }
        pointerEventToAltPosition({at}, pageIndex) { return {pageIndex, rects: [[...at, ...at]]}; }
        _handlePointerUp(event) { drops.push(event.type); }
        _render() { for (const page of this._pages) page._pushAction([]); }
        _getPageLabel(pageIndex) { return 'p' + pageIndex; }
    }
    const notes = new Notes();
    const update = changes => updates.push(...changes);
    notes._onUpdateAnnotations = update;
    const undo = ui.installNoteMoves(notes, access);
    const drag = (type, position) => {
        notes.action = {type: 'moveAndDrag', triggered: true, x: 4, y: 6, position,
            annotation: {id: 'A', type, position: {pageIndex: 0, rects: [[100, 100, 122, 122]]}}};
    };
    const over = {page: 1, at: [50, 700], type: 'drop'};
    assert.equal(notes.pointerEventToAltPosition(over, 0).pageIndex, 0);
    drag('ink');
    assert.equal(notes.pointerEventToAltPosition(over, 0).pageIndex, 0);
    drag('note');
    assert.equal(notes.pointerEventToAltPosition(over, 0).pageIndex, 1);
    assert.equal(notes.pointerEventToAltPosition({at: [1, 1]}, 0).pageIndex, 0);
    // The drop itself decides, also past the edge of a page.
    notes._handlePointerUp(over);
    assert.deepEqual(plain(notes.action.position), {pageIndex: 1, rects: [[46, 694, 68, 716]]});
    notes._handlePointerUp({...over, at: [900, -20]});
    assert.deepEqual(plain(notes.action.position.rects), [[591, -1, 613, 21]]);
    assert.deepEqual(drops, ['drop', 'drop']);
    // Only the receiving page shows the outline.
    notes._render();
    assert.deepEqual(drawn.splice(0), [[1, 1]]);
    assert.equal(notes.action.annotation.position.pageIndex, 0);
    notes.action.position = notes.action.annotation.position;
    notes._render();
    assert.deepEqual(drawn.splice(0), [[0, 0], [1, 0]]);
    // The label changes with the page only.
    notes._onUpdateAnnotations([{id: 'A', position: {pageIndex: 1}}, {id: 'A', position: {pageIndex: 0}}, {id: 'B', position: {pageIndex: 1}}]);
    assert.deepEqual(updates.map(u => u.pageLabel), ['p1', undefined, undefined]);
    // The view scrolls while the pointer rests at its edge.
    const step = () => { for (const callback of queue.splice(0)) callback(); };
    heard.dragover({clientY: 300});
    assert.equal(queue.length, 0);
    heard.dragover({clientY: 590});
    step();
    assert.ok(container.scrollTop > 100);
    heard.dragover({clientY: 10});
    step();
    step();
    assert.ok(container.scrollTop < 110);
    notes.action = null;
    step();
    assert.equal(queue.length, 0);
    undo();
    assert.deepEqual(heard, {});
    for (const name of ['pointerEventToAltPosition', '_handlePointerUp', '_render']) assert.equal(notes[name], Notes.prototype[name]);
    assert.equal(notes._onUpdateAnnotations, update);
    assert.ok(notes._pages.every(page => !Object.hasOwn(page, '_pushAction')));
    console.log('Notes dragged to other pages passed');
}
