import {StateEffect, StateField} from '@codemirror/state';
import {Decoration, EditorView, WidgetType, ViewPlugin} from '@codemirror/view';
import {parser, Strikethrough} from '@lezer/markdown';
import {TreeFragment} from '@lezer/common';
import {labels} from './labels.js';

const markdown = parser.configure([Strikethrough, {
    defineNodes: ['Formula'],
    parseInline: [{
        name: 'Formula', before: 'Emphasis',
        parse(cx, char, start) {
            if (char !== 36) return -1;
            const size = cx.char(start + 1) === 36 ? 2 : 1;
            if (size === 1 && cx.char(start + 1) === 32) return -1;
            for (let i = start + size; i < cx.end; i++) {
                if (cx.char(i) === 92) { i++; continue; }
                if (cx.char(i) !== 36 || (size === 2 && cx.char(i + 1) !== 36)) continue;
                if (i === start + size || (size === 1 && (cx.char(i - 1) === 32 ||
                    (cx.char(i + 1) >= 48 && cx.char(i + 1) <= 57)))) return -1;
                return cx.addElement(cx.elt('Formula', start, i + size));
            }
            return -1;
        }
    }]
}]);

// Source mode omits the tree and live decorations can lag behind typing.
// Parse only on demand for a possible list command, without rendering widgets.
export function commandTree(state, field) {
    const value = state.field(field, false);
    if (value?.tree && !value.changes) return value.tree;
    return markdown.parse(state.doc.toString());
}

// CodeMirror keeps mounted widgets via eq(). Keep a small per-view pool for
// completed widgets temporarily removed by selection or viewport changes.
const pools = new WeakMap(), owners = new WeakMap();
export const forgetFormulas = view => pools.get(view)?.clear();
class Formula extends WidgetType {
    get key() { return (this.block ? 'B' : 'I') + this.source; }
    destroy(element) {
        const pool = owners.get(element);
        if (!pool || this.source.length > 4096 || !element.querySelector('.katex, .md-typst img')) return;
        pool.delete(this.key);
        pool.set(this.key, element);
        if (pool.size > 16) pool.delete(pool.keys().next().value);
    }
    constructor(source, block, render) {
        super();
        Object.assign(this, {source, block, render});
    }
    eq(other) { return this.source === other.source && this.block === other.block; }
    get offset() {
        return this.source.startsWith('$$') ? 2 :
            /^(?:\x60{3}|~{3})/.test(this.source) ? this.source.indexOf('\n') + 1 :
            this.source.startsWith('\x60typst:') ? 7 : 1;
    }
    toDOM(view) {
        let pool = pools.get(view);
        if (!pool) pools.set(view, pool = new Map());
        const cached = pool.get(this.key);
        if (cached) {
            pool.delete(this.key);
            if (!cached.isConnected) return cached;
        }
        const element = view.dom.ownerDocument.createElement(this.block ? 'div' : 'span');
        owners.set(element, pool);
        element.className = 'cm-md-formula';
        element.title = labels.edit;
        element.addEventListener('mousedown', event => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const pos = view.posAtDOM(element);
            view.dispatch({selection: {anchor: pos + this.offset}, effects: refresh.of(null), scrollIntoView: true});
            view.focus();
        });
        this.render(element, this.source);
        return element;
    }
}

class Bullet extends WidgetType {
    eq() { return true; }
    toDOM(view) {
        const element = view.dom.ownerDocument.createElement('span');
        element.className = 'cm-md-bullet';
        element.textContent = '•';
        return element;
    }
}
const bullet = Decoration.replace({widget: new Bullet()});

const styles = {StrongEmphasis: 'bold', Emphasis: 'italic', Strikethrough: 'strike', InlineCode: 'code'};
export const sourceMode = StateEffect.define();

function decorate(tree, state, render, start, end, active = true) {
    const ranges = [], doc = state.doc;
    // Before the editor is used, its initial selection does not reveal any markup.
    const selected = active ? state.selection.ranges : [];
    const hide = (from, to) => {
        if (to > from) ranges.push(Decoration.replace({}).range(from, to));
    };
    const mark = (from, to, style) => {
        if (to > from) ranges.push(Decoration.mark({class: 'cm-md-' + style}).range(from, to));
    };
    tree.iterate({from: start, to: end, enter(ref) {
        const {from, to, name} = ref;
        if (to <= start || from >= end) return false;
        const editing = selected.some(r => r.from < to && r.to > from);
        if (name === 'Formula' || name === 'InlineCode' || name === 'FencedCode') {
            const source = doc.sliceString(from, to);
            const typst = /^\x60typst:\s*\S/.test(source) ||
                /^(\x60{3,}|~{3,})typst\s*\n[\s\S]*\n\1$/.test(source);
            if (typst || name === 'Formula') {
                const block = source.includes('\n') && doc.lineAt(from).from === from && doc.lineAt(to).to === to;
                const atEdge = block && selected.some(r => r.empty && (r.head === from || r.head === to));
                if (!editing && !atEdge) {
                    const widget = new Formula(source, block, render);
                    ranges.push(Decoration.replace({widget, block, inclusive: block}).range(from, to));
                }
                return false;
            }
            if (name === 'FencedCode') return false;
        }
        if (name.startsWith('ATXHeading')) {
            // Keep the marker visible on the active line, including an empty heading.
            const line = doc.lineAt(from);
            const active = selected.some(r => r.from <= line.to && r.to >= line.from);
            const start = ref.node.firstChild.to;
            const body = start + (doc.sliceString(start, start + 1) === ' ' ? 1 : 0);
            if (active || body >= to) {
                mark(from, start, 'heading-marker');
                mark(from, to, 'h' + name.at(-1));
            } else {
                hide(from, body);
                mark(body, to, 'h' + name.at(-1));
            }
            return;
        }
        if (name === 'ListMark') {
            // Show the character while the caret touches it, so that it can be edited.
            if (ref.node.parent.parent?.name === 'BulletList' && !selected.some(r => r.from <= to && r.to >= from)) {
                ranges.push(bullet.range(from, to));
            }
            return;
        }
        if (editing) return;
        const node = ref.node;
        if (styles[name]) {
            hide(from, node.firstChild.to);
            hide(node.lastChild.from, to);
            mark(node.firstChild.to, node.lastChild.from, styles[name]);
        } else if (name === 'Link' && node.getChild('URL')) {
            const marks = node.getChildren('LinkMark');
            hide(from, marks[0].to);
            mark(marks[0].to, marks[1].from, 'link');
            hide(marks[1].from, to);
        }
    }});
    return ranges;
}

// Compare all decorations, including overlapping heading marks. A mapped
// range that already matches needs no DOM change or height invalidation.
function unchanged(set, from, to, add) {
    const cursor = set.iter(from);
    let i = 0;
    while (cursor.value && cursor.from < to) {
        if (cursor.to > from) {
            const range = add[i++];
            if (!range || cursor.from !== range.from || cursor.to !== range.to ||
                !cursor.value.eq(range.value)) return false;
        }
        cursor.next();
    }
    return i === add.length;
}

// Use a reused top-level block on either side as a safe boundary. A change
// to a fence, list or paragraph break may change many subsequent blocks.
function refreshRanges(value, tree, state, render, changes, edits, mapped) {
    const full = () => Decoration.set(decorate(tree, state, render, 0, tree.length), true);
    if (!value.tree || !value.active) return full();
    const root = tree.topNode, prior = value.tree.topNode;
    const windows = [];
    const back = changes?.invertedDesc;
    function shared(node) {
        if (!node.tree) return false;
        const pos = back.mapPos(node.from, 1);
        const old = prior.childAfter(pos);
        return old?.from === pos && old.tree === node.tree;
    }
    for (const {fromB, toB} of edits) {
        let left = root.childBefore(fromB), right = root.childAfter(toB);
        while (left && (left.to >= fromB || !shared(left))) left = left.prevSibling;
        while (right && (right.from <= toB || !shared(right))) right = right.nextSibling;
        windows.push({from: left?.to ?? 0, to: right?.from ?? tree.length});
    }
    // A moved caret may expose one block and hide syntax in another. Keep
    // these separate even for jumps between opposite ends of a long note.
    const previous = changes ? value.selection.map(changes) : value.selection;
    if (!previous.eq(state.selection)) {
        for (const {from, to} of [...previous.ranges, ...state.selection.ranges]) {
            const first = root.childAfter(from - 1), last = root.childBefore(to + 1);
            if (first && last && first.from < last.to) windows.push({from: first.from, to: last.to});
        }
    }
    windows.sort((a, b) => a.from - b.from);
    let result = mapped;
    for (let i = 0; i < windows.length; i++) {
        let {from, to} = windows[i];
        while (i + 1 < windows.length && windows[i + 1].from <= to)
            to = Math.max(to, windows[++i].to);
        const add = decorate(tree, state, render, from, to);
        add.sort((a, b) => a.from - b.from || a.value.startSide - b.value.startSide);
        if (!unchanged(result, from, to, add)) {
            result = result.update({filterFrom: from, filterTo: to,
                filter: (a, b) => b <= from || a >= to, add});
        }
    }
    return result;
}

// Keep input transactions cheap. Until the next refresh, map the previous
// decorations and accumulate only the changes since the last parsed document.
export const refresh = StateEffect.define();
const activate = StateEffect.define();
export function preview(render) {
    return StateField.define({
        create(state) {
            const tree = markdown.parse(state.doc.toString());
            return {tree, selection: state.selection, source: false, active: false,
                ranges: Decoration.set(decorate(tree, state, render, 0, tree.length, false), true)};
        },
        update(value, tr) {
            const mode = tr.effects.find(e => e.is(sourceMode));
            // Reveal hidden markup in the same selection transaction, before
            // Gecko places the native caret. Keep typing and IME work deferred.
            const navigation = tr.selection && !tr.docChanged && !value.changes && !tr.isUserEvent('input');
            const now = navigation || mode || tr.effects.some(e => e.is(refresh) || e.is(activate));
            if (!now && !tr.docChanged && !tr.selection) return value;
            if (mode ? mode.value : value.source) return {source: true, active: true, ranges: Decoration.none};
            let changes = value.changes;
            if (tr.docChanged) changes = changes ? changes.composeDesc(tr.changes) : tr.changes.desc;
            const ranges = tr.docChanged ? value.ranges.map(tr.changes) : value.ranges;
            if (!now) {
                return {tree: value.tree, selection: value.selection, changes, ranges, dirty: true, source: false, active: value.active};
            }
            let tree = value.tree;
            const edits = [];
            if (!tree || changes) {
                changes?.iterChangedRanges((fromA, toA, fromB, toB) => edits.push({fromA, toA, fromB, toB}));
                const fragments = tree ? TreeFragment.applyChanges(TreeFragment.addTree(tree), edits) : [];
                tree = markdown.parse(tr.newDoc.toString(), fragments);
            }
            return {tree, selection: tr.state.selection, source: false, active: true,
                ranges: refreshRanges(value, tree, tr.state, render, changes, edits, ranges)};
        },
        provide: field => EditorView.decorations.from(field, v => v.ranges)
    });
}

export function schedulePreview(field, probe) {
    return ViewPlugin.fromClass(class {
        constructor(view) {
            this.view = view;
            this.clock = view.dom.ownerDocument.defaultView;
            this.start = () => {
                this.composing = true;
                this.clock.clearTimeout(this.timer);
            };
            this.focus = () => {
                if (view.state.field(field, false)?.active === false) view.dispatch({effects: activate.of(null)});
            };
            view.contentDOM.addEventListener('focus', this.focus);
            this.end = () => {
                this.composing = false;
                this.schedule(0);
            };
            view.contentDOM.addEventListener('compositionstart', this.start, true);
            view.contentDOM.addEventListener('compositionend', this.end, true);
        }
        schedule(delay) {
            this.clock.clearTimeout(this.timer);
            if (this.composing) return;
            this.timer = this.clock.setTimeout(() => {
                if (!this.composing && this.view.state.field(field, false)?.dirty) {
                    const finish = probe?.begin?.();
                    this.view.dispatch({effects: refresh.of(null)});
                    finish?.('preview');
                }
            }, delay);
        }
        update(update) {
            if ((!update.docChanged && !update.selectionSet) || !update.state.field(field).dirty) return;
            // Delimiters, line breaks and navigation should reveal the result promptly.
            let delay = update.docChanged ? 65 : 0;
            update.changes.iterChanges((a,b,c,d,text) => {
                if (text.lines > 1 || (text.length <= 4 && /[$#`]/.test(text.toString()))) delay = 0;
            });
            this.schedule(delay);
        }
        destroy() {
            this.clock.clearTimeout(this.timer);
            this.view.contentDOM.removeEventListener('focus', this.focus);
            this.view.contentDOM.removeEventListener('compositionstart', this.start, true);
            this.view.contentDOM.removeEventListener('compositionend', this.end, true);
        }
    });
}
