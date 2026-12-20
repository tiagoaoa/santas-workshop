import { Tracking, failure } from './tracking.js';
// Ordinary browser path. Both rendering and analysis use the same centered
// crop even when the video sensor and the phone screen have different shapes.
export class VideoCamera {
    e;
    canvas;
    video = document.createElement('video');
    reader = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    stream;
    tracking;
    closed = false;
    placed = false;
    pose;
    lastGood = 0;
    lastFrame = -1;
    presented = 0;
    callback;
    lastArrival = 0;
    misses = 0;
    consecutive = 0;
    shape = '';
    uv = new Float32Array(8);
    gl;
    constructor(e, canvas) {
        this.e = e;
        this.canvas = canvas;
        this.gl = canvas.getContext('webgl2');
        this.tracking = new Tracking(e, canvas, () => this.error(2 /* Problem.Device */));
        this.video.muted = true;
        this.video.playsInline = true;
        this.video.autoplay = true;
        void this.start();
    }
    async start() {
        try {
            if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext)
                return this.error(2 /* Problem.Device */);
            const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
                    facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 60 }
                } });
            if (this.closed) {
                for (const track of stream.getTracks())
                    track.stop();
                return;
            }
            this.stream = stream;
            stream.getVideoTracks()[0].onended = () => this.error(4 /* Problem.Busy */);
            this.visibility(!document.hidden);
            this.video.srcObject = stream;
            await this.video.play();
            if (!this.closed && typeof this.video.requestVideoFrameCallback === 'function') {
                const received = () => {
                    if (this.closed)
                        return;
                    this.presented++;
                    this.callback = this.video.requestVideoFrameCallback(received);
                };
                this.callback = this.video.requestVideoFrameCallback(received);
            }
        }
        catch (error) {
            if (!this.closed) {
                this.close();
                failure(this.e, error);
            }
        }
    }
    error(reason) {
        if (!this.closed) {
            this.close();
            this.e._cameraProblem(reason);
        }
    }
    observe(data) {
        const now = performance.now();
        if (!data[0]) {
            this.consecutive = 0;
            // Expire on actual negative observations, never just because painting a
            // detailed frame took longer than usual on a software or throttled GPU.
            if (++this.misses >= 2 && now - this.lastGood > 240)
                this.pose = undefined;
            return;
        }
        this.misses = 0;
        if (++this.consecutive < 2 && !this.pose)
            return;
        const view = data.slice(3, 19), projection = data.slice(19, 35);
        if (this.pose && now - this.lastGood < 290) {
            // Suppress sub-pixel shake while a sheet rests still. Compare changes
            // in the observed camera axes too, so an orbit is never locked out.
            const previous = this.pose.view;
            const translation = Math.hypot(view[12] - previous[12], view[13] - previous[13], view[14] - previous[14]);
            let angle = 0;
            for (let i = 0; i < 12; i++)
                angle = Math.max(angle, Math.abs(view[i] - previous[i]));
            if (angle < .0017 && translation < .0009 && Math.abs(projection[0] - this.pose.projection[0]) < .0025) {
                this.lastGood = now;
                return;
            }
        }
        this.pose = { view, projection };
        this.lastGood = now;
    }
    prepare() {
        const v = this.video, gl = this.gl;
        const w = v.videoWidth, h = v.videoHeight;
        if (this.closed)
            return;
        if (!w || !h || v.readyState < 2) {
            if (this.lastArrival && performance.now() - this.lastArrival > 500)
                this.tracking.apply(this.uv, undefined, this.placed, false);
            return;
        }
        const aspect = this.canvas.width / this.canvas.height;
        const width = Math.min(w, h * aspect), height = width / aspect;
        const x = (w - width) * .5, y = (h - height) * .5;
        const shape = [w, h, this.canvas.width, this.canvas.height].join(',');
        if (shape !== this.shape) {
            this.shape = shape;
            this.reset();
            const a = x / w, b = y / h;
            this.uv.set([a, 1 - b, 1 - a, 1 - b, a, b, 1 - a, b]);
            const scale = Math.min(1, (aspect < 1 ? 1056 : 848) / Math.max(width, height));
            this.reader.canvas.width = Math.round(width * scale);
            this.reader.canvas.height = Math.round(height * scale);
        }
        const now = performance.now();
        const serial = this.callback === undefined ? v.currentTime : this.presented;
        if (this.lastFrame !== serial) {
            this.lastFrame = serial;
            this.lastArrival = now;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.e.cameraTexture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
            this.tracking.sample(now, () => {
                const ctx = this.reader, out = ctx.canvas;
                ctx.drawImage(v, x, y, width, height, 0, 0, out.width, out.height);
                const rgba = ctx.getImageData(0, 0, out.width, out.height).data.buffer;
                return { width: out.width, height: out.height, rgba };
            }, result => this.observe(result));
        }
        if (now - this.lastArrival > 500) {
            this.pose = undefined;
            this.consecutive = 0;
        }
        this.tracking.apply(this.uv, this.pose, this.placed, false);
    }
    visibility(visible) {
        if (this.closed)
            return;
        for (const track of this.stream?.getVideoTracks() ?? [])
            track.enabled = visible;
        if (!visible)
            this.reset();
    }
    update(flags) { if (!this.closed)
        this.tracking.update(flags); }
    place() { this.placed = !!this.pose; }
    recenter() { this.placed = false; this.reset(); }
    reset() {
        this.pose = undefined;
        this.lastGood = 0;
        this.lastFrame = -1;
        this.consecutive = 0;
        this.lastArrival = 0;
        this.misses = 0;
        this.tracking.reset();
    }
    close() {
        if (this.closed)
            return;
        this.closed = true;
        this.tracking.close();
        for (const track of this.stream?.getTracks() ?? [])
            track.stop();
        if (this.callback !== undefined)
            this.video.cancelVideoFrameCallback(this.callback);
        this.video.srcObject = null;
        this.reader.canvas.width = this.reader.canvas.height = 0;
    }
}
