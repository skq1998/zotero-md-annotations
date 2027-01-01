import {ViewPlugin} from '@codemirror/view';
import {contextIndex} from './snippets.js';

// Use the completion engine's incremental line cache, also in source mode
// and when completion itself is disabled. Never send text to the OS.
export function mathSelection(state, index, syntax) {
    const {doc, selection: {main, ranges}} = state;
    if (state.readOnly || ranges.length !== 1) return false;
    const line = doc.lineAt(main.from);
    if (main.to > line.to) return false;
    const prior = index.before(doc, line, syntax);
    const inside = pos => syntax.mathAt(line.text, pos - line.from, prior, line.to === doc.length);
    // A selected snippet field still owns the keyboard.
    return inside(main.from) && (main.empty || inside(main.to));
}

export class InputTracker {
    constructor(view, service) {
        this.view = view;
        this.service = service;
        this.owner = {};
        this.status = false;
        this.win = view.dom.ownerDocument.defaultView;
        this.focus = () => this.sync();
        this.blur = () => this.set(false);
        this.start = () => {
            this.win.clearTimeout(this.timer);
            this.composing = true;
            if (this.status) this.set(null);
        };
        this.end = () => {
            // Gecko may commit the DOM edit after compositionend. In
            // particular, ¥¥ can become a pair of dollars at this point.
            this.win.clearTimeout(this.timer);
            this.timer = this.win.setTimeout(() => {
                this.composing = false;
                this.sync();
            }, 0);
        };
        this.listen('addEventListener');
        this.sync();
    }
    listen(method) {
        const target = this.view.contentDOM;
        target[method]('focus', this.focus);
        target[method]('blur', this.blur);
        target[method]('compositionstart', this.start, true);
        target[method]('compositionend', this.end, true);
        this.win[method]('focus', this.focus);
        this.win[method]('blur', this.blur);
        this.win[method]('pagehide', this.blur);
    }
    set(status) {
        if (status === this.status) return;
        this.status = status;
        this.service.set(this.owner, status);
    }
    sync() {
        const view = this.view;
        if (!view.hasFocus) return this.set(false);
        if (this.composing || view.compositionStarted) return;
        this.set(mathSelection(view.state, view.plugin(contextIndex), this.service));
    }
    update(update) {
        if (update.selectionSet || update.docChanged || update.focusChanged || update.startState.readOnly !== update.state.readOnly)
            this.sync();
    }
    destroy() {
        this.win.clearTimeout(this.timer);
        this.listen('removeEventListener');
        this.set(false);
    }
}

export function trackInput(service) {
    return service ? [contextIndex, ViewPlugin.define(view => new InputTracker(view, service))] : [];
}
