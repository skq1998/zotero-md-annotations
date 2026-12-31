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

const typst = require('./support/templates.cjs').samples('typst');
for (const [name, source] of typst) {
    assert.doesNotThrow(() => renders('$ ' + source + ' $'), name + ' produced ' + source);
}
console.log(typst.size + ' Typst shortcuts expanded and rendered with packaged WASM');

// Build two small Universe-style packages locally, without relying on network access.
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'typst-packages-'));
function archive(name, body) {
    fs.writeFileSync(path.join(temp, 'typst.toml'),
        '[package]\nname = "' + name + '"\nversion = "1.0.0"\nentrypoint = "lib.typ"\n');
    fs.writeFileSync(path.join(temp, 'lib.typ'), body);
    return execFileSync('tar', ['-czf', '-', '-C', temp, 'typst.toml', 'lib.typ']);
}

async function testPackages() {
    const source = '#import "@preview/outer:1.0.0": formula\n#formula';
    const outer = archive('outer', '#import "@preview/inner:1.0.0": value\n#let formula = value');
    const inner = archive('inner', '#let value = $ sqrt(3) $');
    const outerSpec = compile(source).missing;
    assert.equal(outerSpec, '@preview/outer:1.0.0');
    await self.onmessage({data: {spec: outerSpec, bytes: inner}});
    assert.match(result.invalid, /mismatch/);
    await self.onmessage({data: {spec: outerSpec, bytes: outer}});
    assert.equal(result.installed, outerSpec);
    const innerSpec = compile(source).missing;
    assert.equal(innerSpec, '@preview/inner:1.0.0');
    await self.onmessage({data: {spec: innerSpec, bytes: inner}});
    assert.equal(result.installed, innerSpec);
    renders(source);
    assert.equal(compile('#import "@preview/inner:1.0.1"').missing, '@preview/inner:1.0.1');
    assert.equal(compile('#import "@local/inner:1.0.0"').missing, undefined);
    console.log('Transitive imports, manifest checks and version isolation passed');
}
testPackages().finally(() => fs.rmSync(temp, { recursive: true }));

// Identical annotations share bounded preview output. Oversized results bypass it.
const sandbox = {};
vm.runInNewContext(fs.readFileSync(path.join(root, '../../bootstrap.js'), 'utf8'), sandbox);
const cache = sandbox.previewCache(6);
cache.put('a', '12');
cache.put('b', '34');
assert.equal(cache.get('a'), '12');
cache.put('c', '56');
assert.equal(cache.get('b'), undefined);
cache.put('huge', '123456789');
assert.equal(cache.get('huge'), undefined);
assert.equal(cache.get('a'), '12');
