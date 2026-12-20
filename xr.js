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
            const session = await navigator.xr.requestSession('immersive-ar', {
                requiredFeatures: ['local', 'camera-access', 'dom-overlay'],
                optionalFeatures: ['anchors', 'light-estimation', 'depth-sensing'],
                depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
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
                framebufferScaleFactor: Math.min(1, 1800 / (Math.max(window.innerWidth, window.innerHeight) * devicePixelRatio)) });
            session.updateRenderState({ baseLayer: this.layer, depthNear: .02, depthFar: 20 });
            this.readback = new XRImage(gl);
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
                    this.events.waiting('room');
                return;
            }
            if (pose.views.length !== 1 || viewport.x || viewport.y)
                throw Error('Single handheld view required');
            const image = view.camera && this.binding.getCameraImage(view.camera);
            if (!image) {
                if (++this.missing >= 90)
                    this.fail(Error('No synchronized camera stream'));
                else if (this.missing >= 12)
                    this.events.waiting('camera');
                return;
            }
            this.missing = 0;
            this.events.waiting(null);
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
        this.events.waiting(null);
        document.body.classList.remove('xr');
        void this.session?.end().catch(() => { });
    }
}
