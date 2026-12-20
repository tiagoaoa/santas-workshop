import { codeFor, matWithCode, instructions } from './sheet.js';
import { download } from './engine.js';
const caption = document.getElementById('caption');
const buttons = document.querySelectorAll('.downloads a');
async function prepare() {
    // Resolve relative to this installation, even if hosted below a path.
    // Never encode the current player's query parameters or fragments.
    const { link, local, qr } = await codeFor(new URL('./', location.href).href);
    const symbol = qr.createSvgTag({ margin: 4, cellSize: 1, scalable: true });
    const svg = new DOMParser().parseFromString(symbol, 'image/svg+xml').documentElement;
    svg.setAttribute('shape-rendering', 'crispEdges');
    document.getElementById('qr').replaceChildren(svg);
    document.querySelector('#guide span').textContent = instructions(local);
    if (link.length < 90)
        document.getElementById('foot').textContent = link;
    if (!local) {
        const expand = document.getElementById('expand');
        const dialog = document.querySelector('#share');
        document.getElementById('bigCode').replaceChildren(svg.cloneNode(true));
        document.getElementById('sharedLink').textContent = link;
        expand.addEventListener('click', () => dialog.showModal());
        expand.hidden = false;
    }
    if (local)
        document.getElementById('scan').textContent = 'USB PREVIEW';
    const files = await Promise.all(Array.from(buttons, async (a) => {
        const page = new Uint8Array(await (await download(a.href)).arrayBuffer());
        const bytes = await matWithCode(page, link);
        return URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
    }));
    buttons.forEach((a, i) => a.href = files[i]);
    caption.textContent = local ? 'USB preview only. Open the game on the connected phone and save offline before unplugging.' : 'The code on both sheets opens this game.';
    document.getElementById('address').textContent = link;
}
buttons.forEach(a => a.inert = true);
prepare().catch(error => {
    console.error(error);
    for (const id of ['patch', 'guide', 'foot', 'expand'])
        document.getElementById(id).hidden = true;
    caption.textContent = 'QR unavailable. You can still download the plain mat and open the game manually.';
}).finally(() => buttons.forEach(a => a.inert = false));
