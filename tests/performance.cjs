// node tests/performance.cjs <unpacked XPI directory>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(process.argv[2]);
const run = (file, context) => vm.runInContext(
    fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file }
);
const plugin = vm.createContext({});
run('bootstrap.js', plugin);
assert.equal(plugin.needsPreview('普通批注'), false);
for (const text of ['**bold**', '$x$', '`typst: alpha`', 'https://example.org']) {
    assert.equal(plugin.needsPreview(text), true);
}
let result;
const worker = vm.createContext({
    importScripts(...files) { files.forEach(file => run('lib/' + file, worker)); },
    postMessage(data) { result = data; }
});
worker.self = worker;
run('lib/markdown-worker.js', worker);
worker.onmessage({ data: '**hello** $x$ `typst: alpha` <script>\n\n```typst\n$ x $\n```' });
assert.match(result.html, /<strong>hello<\/strong>/);
assert.match(result.html, /class="katex"/);
assert.match(result.html, /<code class="md-typst">alpha/);
assert.match(result.html, /<pre class="md-typst">/);
assert.doesNotMatch(result.html, /<script>/);

async function testPool() {
    const calls = [], applied = [];
    let closed = 0;
    const pool = plugin.renderPool({ performance }, [{ close() { closed++; } }],
        async (_, text) => { calls.push(text); return text; }, 32, () => {});
    const tick = async () => {
        pool.pump();
        await new Promise(resolve => setImmediate(resolve));
        for (const rank of [0, 1]) pool.paint(rank, Infinity);
    };
    let rank = Infinity;
    const apply = value => applied.push(value);
    pool.submit('card', () => rank, apply);
    pool.submit('visible', () => 1, apply);
    pool.submit('popup', () => 0, apply);
    pool.submit('popup', () => 0, apply);
    await tick();
    await tick();
    assert.deepEqual(calls, ['popup', 'visible']);
    assert.deepEqual(applied, ['popup', 'popup', 'visible']);
    rank = 1;
    pool.pump();
    rank = -1;
    await tick();
    assert.deepEqual(calls, ['popup', 'visible', 'card']);
    assert.equal(applied.length, 3);
    pool.submit('visible', () => 1, apply);
    assert.equal(pool.paint(1, 0), false);
    await tick();
    assert.equal(calls.length, 3);
    assert.equal(applied.length, 4);
    pool.submit('cancel', () => 0, apply);
    pool.pump();
    pool.dispose();
    await tick();
    assert.equal(closed, 1);
    assert.equal(applied.length, 4);
    console.log('Packaged Markdown worker, priority, coalescing, pause, stale results and cleanup passed');
}
testPool().catch(error => { console.error(error); process.exitCode = 1; });
