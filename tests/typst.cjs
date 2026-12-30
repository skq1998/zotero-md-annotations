// Run the packaged worker in Node with read-only local substitutes for Gecko I/O.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const root = path.resolve(process.argv[2], 'lib/typst');
let result;
global.self = {
    location: pathToFileURL(path.join(root, 'worker.js')),
    postMessage(data) { result = data; },
};
global.XMLHttpRequest = class {
    open(method, url) {
        this.url = new URL(url);
        assert.equal(this.url.protocol, 'file:');
    }
    send() {
        this.response = fs.readFileSync(this.url, this.responseType === 'text' ? 'utf8' : null);
    }
};
global.importScripts = name => vm.runInThisContext(fs.readFileSync(path.join(root, name), 'utf8'));
importScripts('worker.js');

function compile(data) {
    result = null;
    self.onmessage({ data });
    assert.ok(result);
    return result;
}
function renders(source) {
    const { svg, error } = compile(source);
    assert.match(svg || '', /^<svg /, error);
    assert.match(svg, /<path /);
}
renders('$ mat(1,2;3,4) $');
renders('#import "@preview/physica:0.9.5": *\n$ pdv(f,x,y,[1,2]) $');
renders('#import "@preview/mitex:0.2.8": *\n#mitex(`\\frac{1}{2}`)');
assert.match(compile('#import "@preview/missing:1.0.0": *').error, /package not found/);
assert.ok(compile('$ sqrt( $').error);
renders('$alpha^2$');
console.log('Typst, package imports and error recovery passed');
