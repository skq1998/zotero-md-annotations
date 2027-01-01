const {strict: assert} = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const runtime = {};
vm.runInNewContext(fs.readFileSync(path.join(process.argv[2] || '.', 'lib/input-method.js'), 'utf8'), runtime);
const {inputService, platformInput} = runtime;
const fail = error => { throw error; };
const tick = () => new Promise(resolve => setImmediate(resolve));

async function ownership() {
    const log = [], a = {}, b = {};
    let query, write;
    const service = inputService(() => ({
        async enter(valid) {
            log.push('read');
            await new Promise(resolve => { query = resolve; });
            if (!valid()) return;
            log.push('write');
            await new Promise(resolve => { write = resolve; });
            return () => { log.push('restore'); };
        },
        close() { log.push('close'); }
    }), fail);

    service.set(a, true);
    await service.set(a, false);
    assert.deepEqual(log, [], 'No write on a transient focus event');
    service.set(a, true);
    await tick();
    const blurred = service.set(a, false);
    query();
    await blurred;
    assert.deepEqual(log, ['read'], 'Blur cancelled the late read');
    service.set(a, true);
    await tick();
    const composing = service.set(a, null);
    query();
    await composing;
    assert.deepEqual(log, ['read','read']);
    service.set(a, true);
    await tick();
    query();
    await tick();
    const pending = service.set(b, true);
    service.set(a, false);
    write();
    await pending;
    await service.set(b, null);
    await service.set(b, true);
    assert.deepEqual(log, ['read','read','read','write']);
    await service.set(b, false);
    assert.equal(log.at(-1), 'restore');
    service.set(a, true);
    await tick();
    query();
    await tick();
    const closing = service.close();
    write();
    await closing;
    await service.set(a, true);
    assert.deepEqual(log.slice(-4), ['read','write','restore','close']);
    const errors = [];
    const broken = inputService(() => { throw Error('disabled'); }, error => errors.push(error.message));
    await broken.set(a, true);
    await broken.set(a, true);
    await broken.close();
    assert.deepEqual(errors, ['disabled']);
    console.log('Late queries, rapid focus transfer, IME pause, shutdown and adapter failures passed');
}

async function linux(name) {
    const ibus = name === 'ibus';
    const initial = ibus ? 'libpinyin' : '2', latin = ibus ? 'xkb:us::eng' : '1';
    let engine = initial, killed = 0, pendingRead, block = false, failSet = false;
    const calls = [];
    const driver = platformInput('Linux', module => {
        if (module === 'Timer') return {setTimeout: fn => setTimeout(fn, 30), clearTimeout};
        assert.equal(module, 'Subprocess');
        return {Subprocess: {
            getEnvironment: () => ({}),
            async pathSearch(bin) {
                if (bin === name) return '/usr/bin/' + name;
                throw Error('not installed');
            },
            async call({command, arguments: args}) {
                assert.equal(command, '/usr/bin/' + name);
                calls.push([...args]);
                let output = '';
                if (!args.length || ibus && args.length === 1) output = engine;
                else if (ibus && args[0] === 'engine') engine = args[1];
                else if (!ibus && args[0] === '-c') engine = latin;
                else if (!ibus && args[0] === '-o') engine = initial;
                else assert.fail('Unexpected arguments');
                return {
                    stdout: {async readString() {
                        if (block) {
                            block = false;
                            return new Promise(resolve => { pendingRead = resolve; });
                        }
                        const text = output;
                        output = '';
                        return text;
                    }},
                    wait: async () => ({exitCode: failSet && args.length === 2 ? 1 : 0}),
                    kill: () => { killed++; pendingRead(''); }
                };
            }
        }};
    });
    const owner = {};
    const service = inputService(() => driver, fail);
    await service.set(owner, true);
    assert.equal(engine, latin);
    await service.set(owner, true);
    assert.equal(calls.length, 2);
    await service.set(owner, false);
    assert.equal(engine, initial);
    assert.equal(calls.length, 4);
    engine = latin;
    await service.set(owner, true);
    await service.set(owner, false);
    assert.equal(calls.length, 5);
    engine = initial;
    await service.set(owner, true);
    engine = ibus ? 'anthy' : '2';
    await service.set(owner, false);
    assert.equal(calls.length, 8, 'Respect manual changes');
    engine = initial;
    await service.set(owner, true);
    block = true;
    service.set(owner, false);
    await tick();
    const returned = service.set(owner, true);
    pendingRead(latin);
    await returned;
    assert.equal(engine, latin, 'Cancelled restore does not override new owner');
    await service.set(owner, false);
    assert.equal(engine, initial);
    if (ibus) {
        engine = 'xkb:ru::rus';
        failSet = true;
        await service.set(owner, true);
        assert.equal(engine, latin);
        await service.set(owner, false);
        assert.equal(engine, 'xkb:ru::rus', 'A setxkbmap failure must not lose the old engine');
        failSet = false;
        engine = initial;
    }
    block = true;
    await service.set(owner, true);
    assert.equal(killed, 1, 'Timeout terminates a hung helper');
    await service.set(owner, false);
    engine = ibus ? '--bad-option' : '0';
    const start = calls.length;
    await service.set(owner, true);
    await service.close();
    assert.equal(calls.length, start+1, 'Unknown states and invalid engine names do not trigger commands');
    console.log(name, 'entry, exit, manual choice, cancellation, timeout and invalid states passed');
}

const ptr = value => ({value, isNull: () => value === 0});
function mockOS(os, api) {
    const pointer = {array: n => () => {
        const elements = Array(n);
        elements.addressOfElement = () => elements;
        return elements;
    }};
    let open = 0;
    const driver = platformInput(os, name => {
        assert.equal(name, 'ctypes');
        return {ctypes: {
            voidptr_t: pointer, cast: p => p, uint32_t: () => ({value: 0, address() { return this; }}),
            open() {
                open++;
                return {declare(name) {
                    assert.ok(api[name], name);
                    return api[name];
                }, close() { open--; }};
            }
        }};
    });
    return inputService(() => ({...driver, close() { driver.close(); assert.equal(open, 0); }}), fail);
}

async function windows() {
    const zh = ptr(0xe0200804), en = ptr(0x08090809), manual = ptr(0x04070407);
    let layouts = [zh, en], current = zh, active = true, held = 0, context = ptr(34), conversion = 0x419;
    const service = mockOS('WINNT', {
        GetKeyboardLayout: () => current,
        GetKeyboardLayoutList(n, target) {
            if (n) layouts.forEach((value,i) => { target[i] = value; });
            return layouts.length;
        },
        ActivateKeyboardLayout(layout, flags) {
            assert.equal(flags, 0);
            const old = current;
            current = layout;
            return old;
        },
        GetFocus: () => ptr(15),
        ImmGetContext() { held++; return context; },
        ImmReleaseContext() { held--; },
        ImmGetOpenStatus: () => active,
        ImmGetConversionStatus(h,m,s) { m.value = conversion; s.value = 8; return conversion !== null; },
        ImmSetConversionStatus(h,m,s) { assert.equal(s, 8); conversion = m; return true; },
        ImmSetOpenStatus(h, enabled) { active = !!enabled; return true; }
    });
    const a = {};
    await service.set(a, true);
    assert.equal(current, en);
    await service.set(a, false);
    assert.equal(current, zh);
    await service.set(a, true);
    current = manual;
    await service.set(a, false);
    assert.equal(current, manual);
    current = zh;
    layouts = [zh];
    await service.set(a, true);
    assert.equal(conversion, 0x10);
    await service.set(a, false);
    assert.equal(conversion, 0x419);
    await service.set(a, true);
    conversion = 0x11;
    await service.set(a, false);
    assert.equal(conversion, 0x11);
    conversion = null;
    await service.set(a, true);
    assert.equal(active, false);
    await service.set(a, false);
    assert.equal(active, true);
    await service.set(a, true);
    context = ptr(56);
    await service.close();
    assert.equal(active, false, 'Never set a replacement input context');
    assert.equal(held, 0);
    console.log('Windows layout, manual selection, IMM fallback and context ownership passed');
}

async function mac() {
    const chinese = ptr(4), abc = ptr(6), manual = ptr(8);
    let current = chinese, retained = 0, failed = false;
    const service = mockOS('Darwin', {
        TISCopyCurrentKeyboardInputSource() { retained++; return ptr(current.value); },
        TISCopyCurrentASCIICapableKeyboardInputSource() { retained++; return abc; },
        TISSelectInputSource(target) {
            if (failed) return -1;
            current = target;
            return 0;
        },
        CFEqual: (a,b) => a.value === b.value,
        CFRelease() { retained--; }
    });
    const a = {};
    await service.set(a, true);
    assert.equal(current, abc);
    await service.set(a, false);
    assert.equal(current.value, chinese.value);
    await service.set(a, true);
    current = manual;
    await service.set(a, false);
    assert.equal(current, manual);
    failed = true;
    await service.set(a, true);
    await service.set(a, false);
    assert.equal(retained, 0);
    assert.equal(current, manual);
    failed = false;
    current = abc;
    await service.set(a, true);
    await service.close();
    assert.equal(retained, 0);
    console.log('macOS TIS switching, manual selection, refusal and CF ownership passed');
}

(async () => {
    await ownership();
    for (const name of ['fcitx5-remote', 'fcitx-remote', 'ibus']) await linux(name);
    await windows();
    await mac();
})().catch(error => { console.error(error); process.exitCode = 1; });
