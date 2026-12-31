// Privileged side of math input. One service for every main window, panel
// and popup. The editor passes an opaque owner and a tri-state intent only.
function inputService(open, report) {
    let owner = null, paused = false, closed = false, busy;
    let driver, active = false, restore;
    const wantsMath = () => !!owner && !paused;
    const wantsText = () => !owner && !paused;
    const pending = () => !paused && active !== !!owner;

    // Coalesce focus transfers and serialize asynchronous Linux operations.
    // In particular a late query must not switch after the user has left.
    function schedule() {
        if (!busy && pending()) {
            busy = Promise.resolve().then(async () => {
                while (pending()) {
                    if (owner) {
                        try {
                            driver ||= open();
                            restore = await driver.enter(wantsMath);
                        } catch (error) { report(error); }
                        // A missing backend or an already-Latin keyboard is a
                        // no-op for this visit. Don't retry on every keystroke.
                        active = !!restore || wantsMath();
                    } else {
                        try {
                            // A cancelled read keeps the previous restore token.
                            if (restore && await restore(wantsText) === false) continue;
                        } catch (error) { report(error); }
                        active = false;
                        restore = null;
                    }
                }
            }).finally(() => {
                busy = null;
                return schedule();
            });
        }
        return busy;
    }
    return {
        set(token, value) {
            if (closed) return;
            if (value === true) owner = token;
            else if (owner !== token) return;
            else if (value === false) owner = null;
            // null freezes a pending switch while Gecko owns a composition.
            paused = value === null;
            return schedule();
        },
        async close() {
            if (closed) return;
            closed = true;
            paused = false;
            owner = null;
            await schedule();
            driver?.close?.();
        }
    };
}

// Fcitx remembers the active engine when deactivated. IBus needs its
// previous engine name. Never pass any part of an annotation to a command.
function linuxInput(processes, timers) {
    const env = processes.getEnvironment();
    const fcitx = ['fcitx5-remote', 'fcitx-remote'];
    const hint = env.GTK_IM_MODULE || env.XMODIFIERS || '';
    const names = /ibus/i.test(hint) ? ['ibus', ...fcitx] : [...fcitx, 'ibus'];
    const paths = new Map();
    let preferred;
    async function run(name, args) {
        if (!paths.has(name)) paths.set(name, await processes.pathSearch(name).catch(() => null));
        const command = paths.get(name);
        if (!command) return null;
        const child = await processes.call({command, arguments: args});
        const timer = timers.setTimeout(() => child.kill(0), 750);
        try {
            let output = '';
            for (let part; (part = await child.stdout.readString());) {
                if (output.length + part.length > 512) {
                    await child.kill(0);
                    return null;
                }
                output += part;
            }
            return (await child.wait()).exitCode === 0 ? output.trim() : null;
        } finally {
            timers.clearTimeout(timer);
        }
    }
    return {
        async enter(valid) {
            for (const name of preferred ? [preferred, ...names.filter(n => n !== preferred)] : names) {
                if (!valid()) return;
                const ibus = name === 'ibus';
                const read = () => run(name, ibus ? ['engine'] : []);
                const previous = await read();
                if (ibus ? !/^[a-zA-Z0-9_][a-zA-Z0-9_:@.+/-]{0,255}$/.test(previous || '') :
                    previous !== '1' && previous !== '2') continue;
                preferred = name;
                if (!valid() || (ibus ? /^xkb:.*:eng$/.test(previous) : previous === '1')) return;
                const target = ibus ? 'xkb:us::eng' : '1';
                const result = await run(name, ibus ? ['engine', target] : ['-c']);
                // ibus may set the engine successfully and then return an
                // error from setxkbmap (e.g. on Wayland). Check before
                // discarding the original engine in that case.
                if (result === null && await read() !== target) return;
                return async stillOutside => {
                    const current = await read();
                    if (!stillOutside()) return false;
                    if (current === target) await run(name, ibus ? ['engine', previous] : ['-o']);
                };
            }
        }
    };
}

// Use only the calling UI thread. Do not install layouts, send hotkeys,
// change the default keyboard or message another application's window.
function windowsInput(c, open) {
    const user = open('user32.dll');
    const ptr = c.voidptr_t, int = c.int32_t, uint = c.uint32_t;
    const api = (lib, name, ...types) => lib.declare(name, c.winapi_abi, ...types);
    const get = api(user, 'GetKeyboardLayout', ptr, uint);
    const list = api(user, 'GetKeyboardLayoutList', int, int, ptr.ptr);
    const activate = api(user, 'ActivateKeyboardLayout', ptr, ptr, uint);
    const focus = api(user, 'GetFocus', ptr);
    const handle = p => c.cast(p, c.uintptr_t).value.toString();
    const english = p => (BigInt(handle(p)) & 0x3ffn) === 9n;
    let ime;
    // Some installations have only a Chinese IME with an internal Latin
    // mode. Prefer its alphanumeric mode and fall back to closing the IME.
    function closeIME(layout) {
        const window = focus();
        if (window.isNull()) return;
        if (!ime) {
            const imm = open('imm32.dll');
            ime = {
                get: api(imm, 'ImmGetContext', ptr, ptr),
                release: api(imm, 'ImmReleaseContext', int, ptr, ptr),
                isOpen: api(imm, 'ImmGetOpenStatus', int, ptr),
                set: api(imm, 'ImmSetOpenStatus', int, ptr, int),
                mode: api(imm, 'ImmGetConversionStatus', int, ptr, uint.ptr, uint.ptr),
                convert: api(imm, 'ImmSetConversionStatus', int, ptr, uint, uint)
            };
        }
        const context = ime.get(window);
        if (context.isNull()) return;
        let revert;
        try {
            if (!ime.isOpen(context)) return;
            const mode = uint(), sentence = uint();
            if (ime.mode(context, mode.address(), sentence.address())) {
                // Clear native, katakana, full-width and symbol mode only.
                const latin = (mode.value & ~0x40b) >>> 0;
                if (latin === mode.value) return;
                if (ime.convert(context, latin, sentence.value)) {
                    revert = now => {
                        const m = uint(), s = uint();
                        if (ime.isOpen(now) && ime.mode(now, m.address(), s.address()) &&
                            m.value === latin && s.value === sentence.value)
                            ime.convert(now, mode.value, sentence.value);
                    };
                }
            }
            if (!revert) {
                if (!ime.set(context, 0)) return;
                revert = now => { if (!ime.isOpen(now)) ime.set(now, 1); };
            }
        } finally { ime.release(window, context); }
        return () => {
            if (handle(get(0)) !== handle(layout)) return;
            const now = ime.get(window);
            if (now.isNull()) return;
            try {
                if (handle(now) === handle(context)) revert(now);
            } finally { ime.release(window, now); }
        };
    }
    return {
        enter() {
            const previous = get(0);
            if (previous.isNull() || english(previous)) return;
            const count = list(0, null);
            if (count > 0) {
                const layouts = ptr.array(count)();
                const n = list(count, layouts.addressOfElement(0));
                for (let i = 0; i < n; i++) {
                    const target = layouts[i];
                    if (!english(target) || activate(target, 0).isNull()) continue;
                    return () => {
                        if (handle(get(0)) === handle(target)) activate(previous, 0);
                    };
                }
            }
            return closeIME(previous);
        }
    };
}

// TIS returns retained CF objects. Keep both sources only for this visit
// and compare the actual source on exit, respecting a manual selection.
function macInput(c, open) {
    const carbon = open('/System/Library/Frameworks/Carbon.framework/Carbon');
    const core = open('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
    const ptr = c.voidptr_t, abi = c.default_abi;
    const current = carbon.declare('TISCopyCurrentKeyboardInputSource', abi, ptr);
    const latin = carbon.declare('TISCopyCurrentASCIICapableKeyboardInputSource', abi, ptr);
    const select = carbon.declare('TISSelectInputSource', abi, c.int32_t, ptr);
    const equal = core.declare('CFEqual', abi, c.uint8_t, ptr, ptr);
    const release = core.declare('CFRelease', abi, c.void_t, ptr);
    return {
        enter() {
            const previous = current();
            if (previous.isNull()) return;
            let target, switched = false;
            try {
                target = latin();
                if (target.isNull() || equal(previous, target) || select(target) !== 0) return;
                switched = true;
                return () => {
                    let now;
                    try {
                        now = current();
                        if (!now.isNull() && equal(now, target)) select(previous);
                    } finally {
                        if (now && !now.isNull()) release(now);
                        release(target);
                        release(previous);
                    }
                };
            } finally {
                if (!switched) {
                    if (target && !target.isNull()) release(target);
                    release(previous);
                }
            }
        }
    };
}

function platformInput(os, load) {
    if (os === 'Linux') return linuxInput(load('Subprocess').Subprocess, load('Timer'));
    if (os !== 'WINNT' && os !== 'Darwin') return {enter() {}};
    const {ctypes} = load('ctypes');
    const libs = [];
    const open = name => {
        const lib = ctypes.open(name);
        libs.push(lib);
        return lib;
    };
    const close = () => { for (const lib of libs.splice(0)) lib.close(); };
    try {
        return {...(os === 'WINNT' ? windowsInput : macInput)(ctypes, open), close};
    } catch (error) {
        close();
        throw error;
    }
}
