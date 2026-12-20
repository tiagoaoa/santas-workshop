import { load } from './engine.js';
import { Controls } from './controls.js';
import { Sound } from './sound.js';
import { offlineControls } from './offline.js';
import { VideoCamera } from './camera.js';
import { failure } from './tracking.js';
import { Immersive, supportsXR } from './xr.js';
const canvas = document.querySelector('#game');
const info = document.querySelector('#info');
const welcome = document.querySelector('#welcome');
const status = document.querySelector('#status');
const meter = document.querySelector('#meter');
const retry = document.querySelector('#retry');
const insets = document.querySelector('#insets');
retry.addEventListener('click', () => location.reload());
let failed = false;
let cleanup;
function fail(reason) {
    if (failed)
        return;
    console.error(reason);
    failed = true;
    try {
        cleanup?.();
    }
    catch { /* The engine itself may have stopped. */ }
    document.body.classList.remove('ready');
    welcome.hidden = false;
    retry.hidden = false;
    meter.hidden = true;
    status.textContent = 'Couldn’t open the workshop. Try reloading in a browser with WebGL 2 enabled.';
}
async function main() {
    const e = await load(canvas, meter, () => fail('WebAssembly stopped'));
    const sound = new Sound();
    const controls = new Controls(e, canvas, () => sound.unlock());
    let source;
    let immersiveAvailable = false;
    const choose = document.querySelector('#choose');
    const download = document.querySelector('#download');
    void offlineControls().catch(() => { });
    void supportsXR().then(supported => { immersiveAvailable = supported; });
    document.querySelector('#stage').addEventListener('beforexrselect', e => e.preventDefault());
    const portrait = matchMedia('(orientation:portrait)');
    const resize = () => {
        if (source?.immersive)
            return;
        const width = canvas.clientWidth, height = canvas.clientHeight;
        if (width < 1 || height < 1 || portrait.matches)
            return;
        const dpr = Math.min(devicePixelRatio, 1800 / width, 960 / height);
        if (canvas.width !== Math.round(width * dpr))
            canvas.width = Math.round(width * dpr);
        if (canvas.height !== Math.round(height * dpr))
            canvas.height = Math.round(height * dpr);
        const s = getComputedStyle(insets);
        const safe = (padding) => parseFloat(padding) * dpr;
        e._resizeGame(canvas.width, canvas.height, safe(s.paddingTop), safe(s.paddingBottom), safe(s.paddingLeft), safe(s.paddingRight));
        controls.cancel();
    };
    let xrSize = '';
    const close = () => {
        const xr = source instanceof Immersive;
        source?.close();
        source = undefined;
        xrSize = '';
        if (xr)
            resize();
        if (choose.open)
            choose.close();
    };
    cleanup = () => {
        sound.suspend();
        if (info.open)
            info.close();
        close();
    };
    const standardCamera = () => {
        close();
        try {
            source = new VideoCamera(e, canvas);
        }
        catch (error) {
            failure(e, error);
        }
    };
    const onChoice = (id, callback) => {
        document.getElementById(id).addEventListener('click', () => {
            choose.close();
            sound.unlock();
            callback();
        });
    };
    document.getElementById('leaveXR').addEventListener('click', () => {
        if (source instanceof Immersive) {
            close();
            e._homeGame();
        }
    });
    onChoice('ordinary', standardCamera);
    onChoice('immersive', () => {
        const xr = new Immersive(e, canvas, {
            draw: (time, w, h) => {
                const key = w + 'x' + h;
                if (xrSize !== key) {
                    xrSize = key;
                    const s = getComputedStyle(insets);
                    const safe = (v) => parseFloat(v) * w / Math.max(1, canvas.clientWidth);
                    e._resizeGame(w, h, safe(s.paddingTop), safe(s.paddingBottom), safe(s.paddingLeft), safe(s.paddingRight));
                    controls.cancel();
                }
                render(time);
            },
            end: () => { close(); e._homeGame(); },
            pause: () => suspend(),
            fail: (error, placed) => {
                close();
                if (placed || (error instanceof Error && ['NotAllowedError', 'SecurityError'].includes(error.name))) {
                    failure(e, error);
                }
                else {
                    console.info('Using the rear camera without an immersive session.');
                    standardCamera();
                }
            }
        });
        source = xr;
        void xr.start();
    });
    choose.addEventListener('close', () => {
        if (!source && e._pageId() === 3 /* Page.Connecting */)
            e._homeGame();
    });
    let last = 0;
    const suspend = () => {
        last = 0;
        controls.cancel();
        e._suspendGame();
        sound.suspend();
    };
    window.addEventListener('resize', resize);
    portrait.addEventListener('change', () => portrait.matches ? suspend() : resize());
    document.addEventListener('visibilitychange', () => {
        if (source instanceof VideoCamera)
            source.visibility(!document.hidden);
        if (document.hidden)
            suspend();
        else
            resize();
    });
    window.addEventListener('pagehide', () => { suspend(); if (source) {
        close();
        e._homeGame();
    } });
    canvas.addEventListener('webglcontextlost', () => fail('Graphics context lost'));
    const render = (time) => {
        try {
            source?.prepare();
        }
        catch (error) {
            console.warn('Camera frame failed', error);
            close();
            e._cameraProblem(5 /* Problem.Unknown */);
        }
        const flags = e._stepGame(last ? (time - last) / 1000 : 0);
        last = time;
        controls.update(flags);
        sound.update(e, flags);
        source?.update(flags);
        switch (flags & 255) {
            case 8 /* Command.Print */:
                location.assign('print.html');
                break;
            case 6 /* Command.Privacy */:
            case 7 /* Command.Settings */:
                info.showModal();
                break;
            case 1 /* Command.OpenAR */:
                close();
                if (immersiveAvailable)
                    choose.showModal();
                else
                    standardCamera();
                break;
            case 2 /* Command.Place */:
                source?.place();
                break;
            case 3 /* Command.Recenter */:
                source?.recenter();
                break;
            case 4 /* Command.CloseAR */:
                close();
                break;
        }
    };
    const draw = (time) => {
        if (failed)
            return;
        if (!source?.immersive && !portrait.matches && !document.hidden && !info.open && !choose.open && !download.open) {
            try {
                render(time);
            }
            catch (error) {
                fail(error);
                return;
            }
        }
        requestAnimationFrame(draw);
    };
    resize();
    document.body.classList.add('ready');
    welcome.hidden = true;
    draw(performance.now());
}
main().catch(fail);
