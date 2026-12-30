import {StateEffect, StateField} from '@codemirror/state';
import {Decoration, EditorView, WidgetType} from '@codemirror/view';
import {parser, Strikethrough} from '@lezer/markdown';
import {TreeFragment} from '@lezer/common';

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

class Formula extends WidgetType {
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
        const element = view.dom.ownerDocument.createElement(this.block ? 'div' : 'span');
        element.className = 'cm-md-formula';
        element.title = '点击编辑源码';
        element.addEventListener('mousedown', event => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const pos = view.posAtDOM(element);
            view.dispatch({selection: {anchor: pos + this.offset}, scrollIntoView: true});
            view.focus();
        });
        this.render(element, this.source);
        return element;
    }
}

const styles = {StrongEmphasis: 'bold', Emphasis: 'italic', Strikethrough: 'strike', InlineCode: 'code'};
export const sourceMode = StateEffect.define();

function decorate(tree, state, render) {
    const ranges = [], doc = state.doc;
    const hide = (from, to) => {
        if (to > from) ranges.push(Decoration.replace({}).range(from, to));
    };
    const mark = (from, to, style) => {
        if (to > from) ranges.push(Decoration.mark({class: 'cm-md-' + style}).range(from, to));
    };
    tree.iterate({enter(ref) {
        const {from, to, name} = ref;
        const editing = state.selection.ranges.some(r => r.from < to && r.to > from);
        if (name === 'Formula' || name === 'InlineCode' || name === 'FencedCode') {
            const source = doc.sliceString(from, to);
            const typst = /^\x60typst:\s*\S/.test(source) ||
                /^(\x60{3,}|~{3,})typst\s*\n[\s\S]*\n\1$/.test(source);
            if (typst || name === 'Formula') {
                if (!editing) {
                    const block = source.includes('\n') && doc.lineAt(from).from === from && doc.lineAt(to).to === to;
                    const widget = new Formula(source, block, render);
                    ranges.push(Decoration.replace({widget, block, inclusive: false}).range(from, to));
                }
                return false;
            }
            if (name === 'FencedCode') return false;
        }
        if (name.startsWith('ATXHeading')) {
            // Keep the marker visible on the active line, including an empty heading.
            const line = doc.lineAt(from);
            const active = state.selection.ranges.some(r => r.from <= line.to && r.to >= line.from);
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
    return Decoration.set(ranges, true);
}

export function preview(render) {
    return StateField.define({
        create(state) {
            const tree = markdown.parse(state.doc.toString());
            return {tree, source: false, ranges: decorate(tree, state, render)};
        },
        update(value, tr) {
            const mode = tr.effects.find(e => e.is(sourceMode));
            if (!mode && !tr.docChanged && !tr.selection) return value;
            const source = mode ? mode.value : value.source;
            if (source) return {source, ranges: Decoration.none};
            let tree = value.tree;
            if (!tree || tr.docChanged) {
                const edits = [];
                tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => edits.push({fromA, toA, fromB, toB}));
                const fragments = tree ? TreeFragment.applyChanges(TreeFragment.addTree(tree), edits) : [];
                tree = markdown.parse(tr.newDoc.toString(), fragments);
            }
            return {tree, source, ranges: decorate(tree, tr.state, render)};
        },
        provide: field => EditorView.decorations.from(field, v => v.ranges)
    });
}
