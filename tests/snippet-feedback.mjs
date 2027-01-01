// Run after npm ci. Exercise the marker classes and when the layer redraws.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {EditorState} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {completion, ContextIndex, snippetFields} from '../editor/snippets.js';
import {fieldClass, snippetFeedback} from '../editor/snippet-feedback.js';

const scope = {};
for (const file of ['default-rules.js', 'latex-suite.js']) runInNewContext(readFileSync('lib/' + file, 'utf8'), scope);
const index = new ContextIndex();
const view = {
    plugin: () => index,
    state: EditorState.create({doc: '$', selection: {anchor: 1}, extensions: [completion(scope.LatexSuite), snippetFeedback]}),
    dispatch(spec) {
        for (const tr of Array.isArray(spec) ? spec : [view.state.update(spec)]) {
            index.update(tr);
            view.state = tr.state;
        }
    }
};
function type(text) {
    for (const key of text) {
        const {state} = view, {from, to} = state.selection.main;
        const insert = () => state.update(state.replaceSelection(key), {userEvent: 'input.type'});
        if (!state.facet(EditorView.inputHandler).some(f => f(view, from, to, key, insert))) view.dispatch(insert());
    }
}
const classes = () => snippetFields(view.state).map(fieldClass);
assert.deepEqual(classes(), []);
type('parn');
const parts = classes();
// The order n in the numerator is active, its copy in the denominator follows along.
assert.ok(parts.includes('cm-field cm-field-active'), parts.join());
assert.ok(parts.includes('cm-field cm-field-active cm-field-mirror'));
assert.ok(parts.includes('cm-field cm-field-next'));
assert.ok(parts.includes('cm-field cm-field-next cm-field-empty'));
// Feedback never adds to the source, also after the template ends.
const source = view.state.doc.toString();
assert.equal(source, '$\\frac{\\partial^{n} y}{\\partial x^{n}}');
view.dispatch({selection: {anchor: 0}, userEvent: 'select.pointer'});
assert.deepEqual(classes(), []);
assert.equal(view.state.doc.toString(), source);
console.log('Snippet feedback marks active, linked, pending and empty fields');
