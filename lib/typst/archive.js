// Only materialize regular files in memory. Never extract archive paths to disk.
async function unpackPackage(spec, bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader();
    const chunks = [];
    let length = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 32 * 1024 * 1024) {
            await reader.cancel();
            throw new Error('Unpacked package exceeds 32 MiB');
        }
        chunks.push(value);
    }
    const tar = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        tar.set(chunk, offset);
        offset += chunk.length;
    }

    const decoder = new TextDecoder('utf-8', { fatal: true });
    const text = bytes => decoder.decode(bytes).split('\0')[0];
    const files = new Map();
    let longName;
    for (let pos = 0; pos + 512 <= length;) {
        const header = tar.subarray(pos, pos + 512);
        if (header.every(b => b === 0)) break;
        const field = (start, width) => text(header.subarray(start, start + width));
        const checksum = header.reduce((sum, b, i) => sum + (i >= 148 && i < 156 ? 32 : b), 0);
        const size = parseInt(field(124, 12), 8);
        pos += 512;
        if (checksum !== parseInt(field(148, 8), 8) || !(size >= 0 && pos + size <= length)) {
            throw new Error('Invalid tar header');
        }
        const body = tar.subarray(pos, pos + size);
        pos += Math.ceil(size / 512) * 512;
        const type = field(156, 1);
        if (type === 'L') {
            longName = text(body);
            continue;
        }
        if (type === 'x' || type === 'g') {
            const path = text(body).match(/^\d+ path=(.+)$/m);
            if (path) longName = path[1];
            continue;
        }
        const prefix = field(345, 155);
        const path = (longName || (prefix ? prefix + '/' : '') + field(0, 100)).replace(/^\.\//, '');
        longName = null;
        if (type === '5') continue;
        if ((type && type !== '0') || /[\\:]/.test(path) ||
            path.split('/').some(part => !part || part === '.' || part === '..') ||
            files.has(path) || files.size >= 4096) {
            throw new Error('Invalid or unsupported package entry');
        }
        files.set(path, body);
    }
    if (!files.has('typst.toml')) throw new Error('Missing typst.toml');
    const manifest = decoder.decode(files.get('typst.toml'));
    const section = manifest.split(/^\s*\[package\]\s*(?:#.*)?$/m)[1]?.split(/^\s*\[/m)[0] || '';
    const name = section.match(/^\s*name\s*=\s*["']([^"']+)["']/m)?.[1];
    const version = section.match(/^\s*version\s*=\s*["']([^"']+)["']/m)?.[1];
    if (spec !== '@preview/' + name + ':' + version) throw new Error('Package identity mismatch');
    return files;
}
