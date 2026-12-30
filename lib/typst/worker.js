// Classic worker for Gecko. Only bundled or validated package files enter Typst's virtual filesystem.
importScripts('bindings.js');
importScripts('archive.js');

function read(path, type = 'arraybuffer') {
    const request = new XMLHttpRequest();
    request.open('GET', new URL(path, self.location.href).href, false);
    request.responseType = type;
    request.send();
    if (!request.response) throw new Error('Cannot load ' + path);
    return type === 'text' ? request.response : new Uint8Array(request.response);
}

function initialize() {
    initSync({ module: read('typst_wasm_bg.wasm') });
    const compiler = new Compiler();
    for (const font of ['LibertinusSerif-Regular.otf', 'NewCMMath-Regular.otf']) {
        compiler.addFont(read(font));
    }
    const packages = JSON.parse(read('packages.json', 'text'));
    for (const [spec, files] of Object.entries(packages)) {
        const directory = 'packages/' + spec.slice(1).replace(':', '/') + '/';
        for (const file of files) {
            compiler.addPackageFile(spec, '/' + file, read(directory + file));
        }
    }
    compiler.setMain('/main.typ');
    return compiler;
}

let compiler;
self.onmessage = async ({ data }) => {
    if (typeof data !== 'string') {
        try {
            const files = await unpackPackage(data.spec, data.bytes);
            for (const [path, content] of files) {
                compiler.addPackageFile(data.spec, '/' + path, content);
            }
            self.postMessage({ installed: data.spec });
        } catch (error) {
            self.postMessage({ invalid: String(error.message || error) });
        }
        return;
    }
    try {
        compiler ??= initialize();
        const source = '#set page(width: auto, height: auto, margin: 3pt, fill: none)\n' + data;
        compiler.addFile('/main.typ', new TextEncoder().encode(source));
        const result = compiler.compileSvg({ pages: '1' });
        try {
            const svg = result.svg?.[0];
            if (!svg) {
                const diagnostics = result.diagnostics;
                const error = diagnostics.find(d => d.severity === 'error') || diagnostics[0];
                const message = error?.message || 'Empty output';
                // Resolve only actual imports (including conditional and transitive ones).
                const missing = diagnostics.map(d => d.message.match(
                    /^package not found \(searched for (@preview\/[^)]+)\)$/
                )?.[1]).find(Boolean);
                diagnostics.forEach(d => d.free());
                if (missing) return self.postMessage({ missing, error: message });
                throw new Error(message);
            }
            self.postMessage({ svg });
        } finally {
            result.free();
        }
    } catch (error) {
        self.postMessage({ error: String(error.message || error) });
    }
};
