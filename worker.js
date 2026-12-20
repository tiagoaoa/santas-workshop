import { download } from './engine.js';
let module;
let hand = false;
const respond = (data) => self.postMessage(data);
async function read(data) {
    if (data === 'reset') {
        module?._resetReader();
        return;
    }
    if (data === 'mat' || data === 'hand') {
        hand = data === 'hand';
        const src = './reader.mjs';
        const { default: create } = await import(src);
        const core = await create();
        if (hand) {
            await Promise.all(['palm.bin', 'fingers.bin'].map(async (name, i) => {
                const bytes = new Uint8Array(await (await download('./art/' + name)).arrayBuffer());
                const ptr = core._model(i, bytes.length);
                if (!ptr)
                    throw Error('Invalid hand model size');
                core.HEAPU8.set(bytes, ptr);
            }));
            core._prepareHand();
        }
        module = core;
        respond('ready');
        return;
    }
    if (!module)
        throw Error('Reader not ready');
    const { width, height, rgba, projection } = data;
    const ptr = module._pixels(width, height);
    if (!ptr || rgba.byteLength !== width * height * 4)
        throw Error('Invalid camera sample');
    module.HEAPU8.set(new Uint8Array(rgba), ptr);
    if (projection)
        module.HEAPF32.set(projection, module._lens() / 4);
    const at = module._analyse(hand ? 2 : projection ? 1 : 0) / 4;
    respond(module.HEAPF32.slice(at, at + (hand ? 54 : 35)));
}
self.onmessage = ({ data }) => {
    read(data).catch(error => {
        console.warn('Camera analysis unavailable', error);
        respond('failed');
    });
};
