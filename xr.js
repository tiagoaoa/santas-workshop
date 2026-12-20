import { SheetAnchor, multiply } from './anchor.js';
import { Tracking } from './tracking.js';
import { XRImage } from './xr-image.js';
import { Environment } from './environment.js';
export async function supportsXR() {
    if (!navigator.xr || typeof XRWebGLBinding === 'undefined' ||
        !('getCameraImage' in XRWebGLBinding.prototype))
        return false;
    try {
        return await navigator.xr.isSessionSupported('immersive-ar');
    }
    catch {
        return false;
    }
}
export class Immersive {
    e;
    canvas;
    events;
    session;
    base;
    binding;
    layer;
    readback;
    room;
    tracking;
    frame;
    anchor = new SheetAnchor();
    ended = false;
    missing = 0;
    prompt = document.getElementById('xrPrompt');
    hint = document.getElementById('xrHint');
    gl;
    immersive = false;
    constructor(e, canvas, events) {
        this.e = e;
        this.canvas = canvas;
        this.events = events;
        this.gl = canvas.getContext('webgl2');
    }
    async start() {
        try {
            // Called synchronously from the player's choice in the AR dialog.
            const tree = this.canvas.dataset.game === 'tree';
            const session = await navigator.xr.requestSession('immersive-ar', {
                requiredFeatures: ['local', 'camera-access', 'dom-overlay'],
                optionalFeatures: tree ? ['anchors', 'light-estimation', 'depth-sensing'] : ['anchors'],
                depthSensing: tree ? { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] } : undefined,
                domOverlay: { root: document.querySelector('#stage') }
            });
            if (this.ended) {
                await session.end();
                return;
            }
            this.session = session;
            session.addEventListener('end', () => {
                if (this.ended)
                    return;
                this.session = undefined;
                this.close();
                this.events.end();
            });
            session.addEventListener('visibilitychange', () => {
                if (session.visibilityState !== 'visible')
                    this.events.pause();
            });
            const gl = this.gl;
            await gl.makeXRCompatible();
            if (this.ended)
                return;
            const base = await session.requestReferenceSpace('local');
            if (this.ended)
                return;
            base.addEventListener('reset', () => this.anchor.originChanged());
            this.base = base;
            this.binding = new XRWebGLBinding(session, gl);
            this.layer = new XRWebGLLayer(session, gl, { depth: true, alpha: false, antialias: true,
                framebufferScaleFactor: Math.min(1, 1760 / (window.innerWidth * devicePixelRatio)) });
            session.updateRenderState({ baseLayer: this.layer, depthNear: .02, depthFar: 20 });
            this.readback = new XRImage(gl);
            if (tree)
                this.room = new Environment(this.e, session);
            this.tracking = new Tracking(this.e, this.canvas, () => this.fail(Error('XR image reader unavailable')));
            this.immersive = true;
            document.body.classList.add('xr');
            session.requestAnimationFrame(this.draw);
        }
        catch (error) {
            this.fail(error);
        }
    }
    explain(text) {
        if (this.prompt.hidden)
            this.events.pause();
        if (this.hint.textContent !== text)
            this.hint.textContent = text;
        this.prompt.hidden = false;
    }
    draw = (time, frame) => {
        if (this.ended)
            return;
        try {
            const layer = this.layer, base = this.base;
            const pose = frame.getViewerPose(base);
            const view = pose?.views[0];
            const viewport = view && layer.getViewport(view);
            if (frame.session.visibilityState !== 'visible')
                return;
            if (!view || !viewport) {
                if (++this.missing >= 12)
                    this.explain('Point back at your table and move the phone slowly.');
                return;
            }
            if (pose.views.length !== 1 || viewport.x || viewport.y)
                throw Error('Single handheld view required');
            if (viewport.width <= viewport.height) {
                this.explain('Turn your phone sideways to play.');
                return;
            }
            const image = view.camera && this.binding.getCameraImage(view.camera);
            if (!image) {
                if (++this.missing >= 90)
                    this.fail(Error('No synchronized camera stream'));
                else if (this.missing >= 12)
                    this.explain('Waiting for the camera…');
                return;
            }
            this.missing = 0;
            this.prompt.hidden = true;
            this.frame = frame;
            const projection = view.projectionMatrix;
            const worldFromView = view.transform.matrix.slice();
            this.tracking.sample(performance.now(), () => this.readback.read(image, viewport.width / viewport.height, projection.slice()), this.anchor.scanning ? data => this.anchor.observe(data, worldFromView) : undefined);
            const worldFromSheet = this.anchor.locate(frame, base);
            const current = worldFromSheet && { view: multiply(view.transform.inverse.matrix, worldFromSheet), projection };
            this.e.frameTarget(layer.framebuffer, image);
            this.tracking.apply([0, 0, 1, 0, 0, 1, 1, 1], current, this.anchor.placed, true);
            if (worldFromSheet && this.anchor.placed)
                this.room?.apply(frame, view, viewport.width / viewport.height, base, worldFromSheet);
            this.events.draw(time, viewport.width, viewport.height);
        }
        catch (error) {
            this.fail(error);
        }
        finally {
            this.frame = undefined;
            this.e.frameTarget(null, null);
            this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
            this.gl.activeTexture(this.gl.TEXTURE0);
            this.gl.bindTexture(this.gl.TEXTURE_2D, null);
            if (!this.ended)
                frame.session.requestAnimationFrame(this.draw);
        }
    };
    fail(error) {
        if (this.ended)
            return;
        const placed = this.anchor.placed;
        this.close();
        this.events.fail(error, placed);
    }
    place() { if (this.frame && this.base)
        this.anchor.place(this.frame, this.base); }
    recenter() { this.anchor.reset(); this.tracking?.reset(); }
    prepare() { } // Data arrives on the XR animation frame.
    update(flags) { this.tracking?.update(flags); }
    close() {
        if (this.ended)
            return;
        this.ended = true;
        this.immersive = false;
        this.tracking?.close();
        this.readback?.close();
        this.anchor.reset();
        this.prompt.hidden = true;
        document.body.classList.remove('xr');
        void this.session?.end().catch(() => { });
    }
}
