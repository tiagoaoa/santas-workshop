import { load } from './engine.js';
import { Controls, el, write } from './controls.js';
import { Sound } from './sound.js';
import { offlineControls } from './offline.js';
import { VideoCamera } from './camera.js';
import { failure } from './tracking.js';
import { Immersive, supportsXR } from './xr.js';
import { a4Sheet, language, t, translate } from './words.js';
import { instructions } from './instructions.js';
const canvas = el('game');
const meter = el('meter');
const panel = el('panel');
const problem = el('problem');
const demo = el('point');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const sound = new Sound();
const listen = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let speaking;
let enabled = true;
try {
    enabled = localStorage.getItem('workshop.sound') !== 'off';
}
catch { }
let immersiveAvailable = false;
let failed = false;
let ready = false;
let finish;
let redrawText;
const click = (id, action) => el(id).addEventListener('click', action);
const visible = (id) => !el(id).hidden;
function stopSpeech() {
    if (!speaking)
        return;
    speaking = undefined;
    speechSynthesis.cancel();
    for (const caption of document.querySelectorAll('.voice span'))
        write(caption, t('hear'));
}
function speak(id, content) {
    if (!listen)
        return;
    if (speaking) {
        stopSpeech();
        return;
    }
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.lang = language();
    utterance.rate = .88;
    speaking = utterance;
    write(el(id).querySelector('span'), t('stop'));
    utterance.onend = utterance.onerror = () => { if (speaking === utterance)
        stopSpeech(); };
    speechSynthesis.speak(utterance);
}
function page(id) {
    stopSpeech();
    document.body.dataset.view = id;
    for (const name of ['language', 'start', 'play']) {
        el(name).hidden = id !== name;
        el(name).scrollTop = 0;
    }
    if (id === 'language')
        el('brand').focus({ preventScroll: true });
    if (id === 'start')
        el('startTitle').focus({ preventScroll: true });
}
function startStatus() {
    el('playOptions').hidden = !ready;
    el('loading').hidden = ready;
    el('retry').hidden = !failed;
    meter.hidden = failed;
    write(el('loadLabel'), t(failed ? 'failed' : 'loading'));
}
function setLanguage(locale) {
    stopSpeech();
    translate(locale);
    el('sheetPreview').src = a4Sheet(locale).image;
    // Keep the explicit choice even when this browser blocks local storage.
    el('printSheet').href = 'print.html#' + locale;
    el('switch').lang = locale === 'pt-BR' ? 'en-GB' : 'pt-BR';
    write(el('switch'), locale === 'pt-BR' ? 'English' : 'Português');
    startStatus();
    redrawText?.();
}
function choose(locale) {
    setLanguage(locale);
    sound.unlock();
    page('start');
}
function fail(err) {
    if (failed)
        return;
    console.error(err);
    failed = true;
    ready = false;
    try {
        finish?.();
    }
    catch { /* A graphics failure may also stop the engine. */ }
    startStatus();
    if (!visible('language'))
        page('start');
}
click('english', () => choose('en-GB'));
click('portuguese', () => choose('pt-BR'));
click('languages', () => page('language'));
click('retry', () => location.reload());
click('hearStart', () => speak('hearStart', [t('startTitle'), t('setup'), t('allow'), t('camera'), t('touch'), t('noSheet')].join('. ')));
click('hearHelp', () => speak('hearHelp', ['helpTitle', 'helpOne', 'helpTwo', 'helpThree'].map(id => el(id).textContent).join(' ')));
el('hearStart').hidden = el('hearHelp').hidden = !listen;
el('stage').addEventListener('beforexrselect', e => e.preventDefault());
void supportsXR().then(available => { immersiveAvailable = available; });
void offlineControls().catch(() => { });
instructions(el('stage'), () => {
    stopSpeech();
    demo.pause();
    return enabled;
});
function game(e) {
    let source;
    let mode;
    let last = 0;
    let wasTracking = false;
    let waiting = null;
    let layout = '';
    let redraw = true;
    const controls = new Controls(e, () => sound.unlock(), () => { redraw = true; });
    const pause = () => {
        last = 0;
        controls.cancel();
        e._suspendGame();
        sound.suspend();
        stopSpeech();
    };
    const resume = () => {
        if (document.hidden || panel.open || !mode)
            return;
        last = 0;
        sound.unlock();
        controls.update(mode === 'touch' || canvas.dataset.tracking === 'placed', false, !!source?.immersive, 0);
    };
    const resize = (bufferW = 0, bufferH = 0) => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h || source?.immersive && !bufferW)
            return;
        const scale = Math.min(devicePixelRatio, 1800 / Math.max(w, h), 1024 / Math.min(w, h));
        const width = bufferW || Math.round(w * scale), height = bufferH || Math.round(h * scale);
        const key = [w, h, width, height, mode].join(',');
        if (!redraw && key === layout)
            return;
        redraw = false;
        layout = key;
        if (!bufferW) {
            if (canvas.width !== width)
                canvas.width = width;
            if (canvas.height !== height)
                canvas.height = height;
        }
        const s = getComputedStyle(el('insets'));
        let top = parseFloat(s.paddingTop), bottom = parseFloat(s.paddingBottom);
        let left = parseFloat(s.paddingLeft), right = parseFloat(s.paddingRight);
        if (mode === 'touch') {
            if (w >= h * 1.5) {
                left += Math.min(w * .15, 150);
                right += Math.min(w * .32, 350);
                top += 4;
                bottom += 4;
            }
            else {
                top += Math.min(h * .15, 62);
                bottom += Math.min(h * .3, headingSize());
            }
        }
        controls.cancel();
        e._resizeGame(width, height, w, h, top, bottom, left, right);
    };
    const headingSize = () => canvas.clientWidth <= 365 ? 149 : 166;
    function close() {
        const previous = source;
        source = undefined;
        previous?.close();
        wasTracking = false;
        waiting = null;
        controls.hide();
        controls.cancel();
        sound.stop();
        stopSpeech();
        mode = undefined;
        last = 0;
        redraw = true;
        delete canvas.dataset.mode;
        if (panel.open)
            panel.close();
        if (problem.open)
            problem.close();
    }
    function leave() {
        close();
        page('start');
    }
    finish = close;
    const ordinary = () => {
        source?.close();
        source = undefined;
        try {
            source = new VideoCamera(e, canvas);
        }
        catch (err) {
            failure(e, err);
        }
    };
    function openXR() {
        const xr = new Immersive(e, canvas, {
            draw: (time, w, h) => {
                resize(w, h);
                render(time);
            },
            end: leave,
            pause,
            waiting: value => {
                if (waiting === value)
                    return;
                waiting = value;
                if (value) {
                    pause();
                    scan(value);
                    controls.hide();
                }
                else
                    last = 0;
            },
            fail: (error, placed) => {
                if (source !== xr)
                    return;
                source = undefined;
                redraw = true;
                if (placed || error instanceof Error && ['NotAllowedError', 'SecurityError'].includes(error.name))
                    failure(e, error);
                else
                    ordinary();
            }
        });
        source = xr;
        void xr.start();
    }
    function scan(state) {
        const lost = state === 'lost' || state === 'room';
        const wait = !state || state === 'camera';
        const title = lost ? 'lost' : wait ? 'welcomeCamera' : 'show';
        const tip = lost ? (source?.immersive ? 'room' : 'find') : wait ? 'permission' : 'squares';
        el('scan').hidden = false;
        el('frame').hidden = wait;
        write(el('scanTitle'), t(title));
        write(el('scanHint'), t(tip));
        if (el('scan').dataset.step !== title) {
            write(el('feedback'), t(title) + '. ' + t(tip));
            el('scan').dataset.step = title;
        }
    }
    function begin(camera) {
        close();
        sound.unlock();
        mode = camera ? 'camera' : 'touch';
        canvas.dataset.mode = mode;
        e._setMode(Number(camera), Number(reduced.matches));
        controls.mode(camera);
        page('play');
        resize();
        if (camera) {
            scan();
            if (immersiveAvailable)
                openXR();
            else
                ordinary();
        }
        else
            el('scan').hidden = true;
        if (!source?.immersive)
            render(performance.now());
    }
    function report(reason) {
        leave();
        const text = reason === 1 /* Problem.Denied */ ? 'denied' : reason === 4 /* Problem.Busy */ ? 'busy' : 'device';
        write(el('reason'), t(text));
        problem.showModal();
    }
    function setSound() {
        const button = el('audio');
        button.setAttribute('aria-label', t(enabled ? 'muteSound' : 'enableSound'));
        button.querySelector('use').setAttribute('href', enabled ? '#volume' : '#mute');
    }
    function describeHelp() {
        const live = mode === 'camera';
        const scanning = live && canvas.dataset.tracking !== 'placed';
        const hand = live && canvas.dataset.hands !== 'touch';
        el('demo').hidden = !hand || scanning;
        el('moveTree').hidden = !live || !wasTracking;
        write(el('changeMode'), t(live ? 'touch' : 'camera'));
        write(el('helpTitle'), t(scanning ? 'helpShow' : hand ? 'helpCamera' : 'helpTap'));
        write(el('helpOne'), t(scanning ? 'helpSheet' : hand ? 'helpPoint' : 'helpTouch'));
        write(el('helpTwo'), t(scanning ? 'squares' : hand ? 'helpAim' : live ? 'openGift' : 'helpTurn'));
        write(el('helpThree'), scanning ? t('far') : hand ? t('orTap') : live ? t('stay') : t('helpZoom'));
    }
    redrawText = () => {
        setSound();
        if (panel.open) {
            describeHelp();
            // A modal pauses the render loop. Relabel the score, current guide
            // and accessible controls before the player closes it.
            const playing = mode === 'touch' || canvas.dataset.tracking === 'placed';
            controls.update(playing, true, !!source?.immersive, 0);
            if (!playing)
                scan(waiting || canvas.dataset.tracking);
        }
    };
    function example() {
        demo.currentTime = 0;
        demo.playbackRate = .82;
        void demo.play().catch(() => { });
    }
    click('useCamera', () => begin(true));
    for (const id of ['playTouch', 'skipCamera', 'fallback'])
        click(id, () => begin(false));
    click('leave', leave);
    click('goBack', leave);
    click('tryCamera', () => begin(true));
    click('audio', () => {
        enabled = !enabled;
        if (enabled)
            sound.unlock();
        setSound();
        try {
            localStorage.setItem('workshop.sound', enabled ? 'on' : 'off');
        }
        catch { }
    });
    click('helpButton', () => {
        pause();
        describeHelp();
        panel.showModal();
        panel.scrollTop = 0;
        el('helpTitle').focus({ preventScroll: true });
        if (visible('demo') && !reduced.matches)
            example();
    });
    click('example', example);
    click('continue', () => panel.close());
    click('resume', () => panel.close());
    panel.addEventListener('close', () => { demo.pause(); stopSpeech(); resume(); });
    click('moveTree', () => {
        wasTracking = false;
        source?.recenter();
        panel.close();
        controls.hide();
        scan('scan');
    });
    click('switch', () => {
        setLanguage(language() === 'pt-BR' ? 'en-GB' : 'pt-BR');
        panel.scrollTop = 0;
        el('helpTitle').focus({ preventScroll: true });
    });
    click('changeMode', () => { if (mode === 'camera')
        begin(false);
    else
        leave(); });
    click('again', () => {
        e._restart();
        controls.mode(mode === 'camera');
        sound.stop();
        sound.unlock();
    });
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || document.querySelector('dialog[open]'))
            return;
        if (mode)
            leave();
        else if (visible('start'))
            page('language');
    });
    function render(time) {
        if (!mode)
            return;
        try {
            source?.prepare();
        }
        catch (error) {
            console.warn('Camera frame failed', error);
            report(5 /* Problem.Unknown */);
            return;
        }
        const error = e._readProblem();
        if (error && error !== 6 /* Problem.Model */) {
            report(error);
            return;
        }
        const state = canvas.dataset.tracking;
        const active = mode === 'touch' || state === 'placed';
        const paused = panel.open || !!waiting;
        if (mode === 'camera' && state === 'ready' && !paused)
            source?.place();
        if (!active)
            scan(waiting || state);
        else {
            el('scan').hidden = true;
            delete el('scan').dataset.step;
        }
        const dt = last ? (time - last) / 1000 : 0;
        last = time;
        let flags = e._stepGame(dt, Number(paused));
        if (mode === 'camera' && active && !wasTracking) {
            wasTracking = true;
            if (!(flags & 0xff00))
                flags |= 10 << 8;
        }
        if (enabled)
            flags |= 65536 /* Flag.Sound */;
        if (paused)
            flags |= 2097152 /* Flag.Hold */;
        controls.update(active, paused, !!source?.immersive, (flags >> 8) & 255);
        sound.update(e, flags);
        source?.update(flags);
    }
    const draw = (time) => {
        if (failed)
            return;
        if (mode && !source?.immersive && !document.hidden && !panel.open) {
            try {
                if (redraw)
                    resize();
                render(time);
            }
            catch (error) {
                fail(error);
                return;
            }
        }
        requestAnimationFrame(draw);
    };
    new ResizeObserver(() => { redraw = true; }).observe(canvas);
    window.addEventListener('resize', () => { redraw = true; });
    document.addEventListener('visibilitychange', () => {
        if (source instanceof VideoCamera)
            source.visibility(!document.hidden);
        if (document.hidden)
            pause();
        else {
            last = 0;
            redraw = true;
        }
    });
    window.addEventListener('pagehide', () => { pause(); if (mode === 'camera')
        leave(); });
    canvas.addEventListener('webglcontextlost', () => fail('Graphics context lost'));
    setSound();
    ready = true;
    startStatus();
    document.body.classList.add('ready');
    draw(performance.now());
}
load(canvas, meter, () => fail('WebAssembly stopped')).then(game).catch(fail);
