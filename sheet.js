// The PDF keeps the original physical page and every calibration marker.
// Replace the old pen guide with browser instructions and a vector code.
export function launchAddress(raw) {
    const url = new URL(raw);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
        throw Error('Camera play needs an HTTPS site or a USB localhost connection.');
    if (url.username || url.password || url.search || url.hash)
        throw Error('Use a game address without a password, query or fragment.');
    if (url.href.length > 180)
        throw Error('Use a shorter address to keep the printed code easy to scan.');
    return { link: url.href, local };
}
export async function codeFor(raw) {
    const { link, local } = launchAddress(raw);
    const modulePath = './qrcode.mjs';
    const make = (await import(modulePath)).default;
    const qr = make(0, 'Q');
    qr.addData(link, 'Byte');
    qr.make();
    return { qr, link, local };
}
export const instructions = (local) => local ?
    'Connect by USB, scan below and turn your phone sideways.' :
    'Scan below, turn your phone sideways and allow the camera.';
export async function matWithCode(base, raw) {
    const { qr, link, local } = await codeFor(raw);
    const modulePath = './pdf-lib.mjs';
    const { PDFDocument, rgb, StandardFonts } = await import(modulePath);
    const doc = await PDFDocument.load(base, { updateMetadata: false });
    const page = doc.getPage(0);
    const { width, height } = page.getSize();
    const mm = 72 / 25.4;
    const cx = width / 2 - 51 * mm, cy = height / 2 - 53 * mm;
    page.drawRectangle({ x: cx - 22 * mm, y: cy - 29 * mm, width: 44 * mm, height: 51 * mm, color: rgb(1, 1, 1) });
    const n = qr.getModuleCount(), pitch = 38 * mm / (n + 8);
    let path = '';
    for (let row = 0; row < n; ++row) {
        let col = 0;
        while (col < n) {
            if (!qr.isDark(row, col)) {
                ++col;
                continue;
            }
            const start = col;
            while (col < n && qr.isDark(row, col))
                ++col;
            path += 'M' + start + ' ' + row + 'H' + col + 'V' + (row + 1) + 'H' + start + 'Z';
        }
    }
    page.drawSvgPath(path, { x: cx - n * pitch / 2, y: cy + n * pitch / 2, scale: pitch, color: rgb(0, 0, 0) });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const title = local ? 'SCAN FOR USB PREVIEW' : 'SCAN TO PLAY';
    const size = local ? 8.3 : 10;
    page.drawText(title, { font, size, x: cx - .5 * font.widthOfTextAtSize(title, size), y: cy - 23.2 * mm, color: rgb(.064, .3, .237) });
    // Keep the two rows of markers and the physical scale clear of the
    // instructions. A short address is a useful fallback to a camera scan.
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const x = width / 2, y = height / 2, ink = rgb(.04, .25, .24), gold = rgb(.72, .45, .17);
    const center = (text, line, pt, face = font, color = ink) => {
        const w = face.widthOfTextAtSize(text, pt);
        page.drawText(text, { x: x - w / 2, y: y + line * mm, font: face, size: pt, color });
    };
    page.drawRectangle({ x: x - 78 * mm, y: y - 24 * mm, width: 156 * mm, height: 24 * mm, color: rgb(1, 1, 1) });
    center('GIFT FACTORY     /     JINGLE TREE', -7.8, 10, font, rgb(.69, .15, .11));
    for (const sign of [-1, 1])
        page.drawLine({ start: { x: x + sign * 34 * mm, y: y - 6.5 * mm },
            end: { x: x + sign * 52 * mm, y: y - 6.5 * mm }, thickness: .7, color: gold });
    center(instructions(local), -17.1, 11, regular);
    if (font.widthOfTextAtSize(link, 10) < width - 48 * mm)
        center(link, -90, 10);
    doc.setTitle('Santa’s Workshop and Jingle Tree');
    doc.setSubject('Play at ' + link);
    return doc.save();
}
