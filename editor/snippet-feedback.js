import {EditorSelection} from '@codemirror/state';
import {EditorView, RectangleMarker, layer} from '@codemirror/view';
import {snippetFields} from './snippets.js';

const same = (a, b) => a.length === b.length && a.every((field, i) =>
    ['from', 'to', 'active', 'mirror'].every(name => field[name] === b[i][name]));

export function fieldClass({from, to, active, mirror}) {
    return 'cm-field cm-field-' + (active ? 'active' : 'next') +
        (mirror ? ' cm-field-mirror' : '') + (from === to ? ' cm-field-empty' : '');
}

// Boxes behind the text show the field being filled in, its linked copies and the places
// Tab still visits. They are drawn outside the edited content, so they cannot move text,
// take clicks or disturb the caret and an input method.
export const snippetFeedback = [
    layer({
        above: false,
        class: 'cm-fields',
        markers: view => snippetFields(view.state).flatMap(field =>
            RectangleMarker.forRange(view, fieldClass(field), EditorSelection.range(field.from, field.to))),
        update(update) {
            const fields = snippetFields(update.state);
            return !same(fields, snippetFields(update.startState)) ||
                fields.length > 0 && (update.docChanged || update.viewportChanged || update.geometryChanged);
        }
    }),
    EditorView.baseTheme({
        '.cm-fields': {pointerEvents: 'none', '--field': 'light-dark(#2f62d0, #8ab0ff)'},
        '.cm-field': {boxSizing: 'border-box', borderRadius: '2px'},
        '.cm-field-active': {
            background: 'color-mix(in srgb, var(--field) 18%, transparent)',
            borderBottom: '2px solid var(--field)'
        },
        // The same colour links a copy to its source. The dashes tell that it follows along.
        '.cm-field-active.cm-field-mirror': {
            background: 'color-mix(in srgb, var(--field) 9%, transparent)',
            borderBottomStyle: 'dashed'
        },
        // An outline around one letter would read as parentheses.
        '.cm-field-next': {
            background: 'color-mix(in srgb, currentColor 9%, transparent)',
            borderBottom: '2px solid color-mix(in srgb, currentColor 38%, transparent)'
        },
        '.cm-field-next.cm-field-mirror': {borderBottomStyle: 'dotted'},
        '.cm-field-empty': {width: '7px', marginInlineStart: '-3.5px'}
    })
];
