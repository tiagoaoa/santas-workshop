export async function download(url) {
    const response = await fetch(url);
    if (!response.ok)
        throw new Error(url + ' unavailable (' + response.status + ')');
    return response;
}
async function asset(name) {
    const data = await download('./art/' + name);
    if (name.endsWith('.pack')) {
        const input = data.body.pipeThrough(new DecompressionStream('gzip'));
        return new Uint8Array(await new Response(input).arrayBuffer());
    }
    const bitmap = await createImageBitmap(await data.blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const rgb = new Uint8Array(canvas.width * canvas.height * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4) {
        rgb[j++] = rgba[i];
        rgb[j++] = rgba[i + 1];
        rgb[j++] = rgba[i + 2];
    }
    return rgb;
}
export async function load(canvas, meter, abort) {
    const names = ['tree.mesh.pack', 'lodge.webp'];
    const source = './engine.mjs';
    const start = import(source).then(async ({ default: create }) => {
        const engine = await create({ canvas, onAbort: abort });
        ++meter.value;
        return engine;
    });
    await Promise.all(names.map(async (name, i) => {
        const [data, engine] = await Promise.all([asset(name), start]);
        const ptr = engine._reserveAsset(i, data.length);
        if (!ptr)
            throw new Error('Invalid asset ' + name);
        engine.HEAPU8.set(data, ptr);
        ++meter.value;
    }));
    const engine = await start;
    if (engine._startGame() !== 1)
        throw new Error('WebGL 2 failed to start');
    ++meter.value;
    return engine;
}
