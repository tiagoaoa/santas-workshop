import { Detector } from './detection.js';
export function failure(e, error) {
    const name = error instanceof Error ? error.name : '';
    console.warn('Camera unavailable', name || 'Unknown');
    e._cameraProblem(name === 'NotAllowedError' || name === 'SecurityError' ? 1 /* Problem.Denied */
        : name === 'NotReadableError' ? 4 /* Problem.Busy */
            : name === 'NotFoundError' || name === 'NotSupportedError' ? 2 /* Problem.Device */ : 5 /* Problem.Unknown */);
}
export class Tracking {
    e;
    canvas;
    mat;
    hands;
    detecting = false;
    seen;
    handFailed = false;
    constructor(e, canvas, failed) {
        this.e = e;
        this.canvas = canvas;
        this.mat = new Detector('mat', failed);
    }
    update(flags) {
        const active = !!(flags & 131072 /* Flag.Detect */);
        // Fetch the pointing model while the player lines up the paper.
        // Scoring and hand analysis only start after the tree is placed.
        if ((active || this.canvas.dataset.tracking) && !this.hands && !this.handFailed) {
            const fallback = () => {
                this.handFailed = true;
                this.e._cameraProblem(6 /* Problem.Model */);
                this.canvas.dataset.hands = 'touch';
            };
            try {
                this.hands = new Detector('hand', fallback);
                this.canvas.dataset.hands = 'loading';
            }
            catch {
                fallback();
            }
        }
        if (this.detecting && !active) {
            this.hands?.reset();
            this.seen = undefined;
        }
        this.detecting = active;
    }
    sample(now, read, observe) {
        const mat = observe && this.mat.ready(now);
        const hand = this.detecting && this.hands?.ready(now);
        if (!mat && !hand)
            return;
        const image = read();
        // Hand and mat results share one camera read. Neither queue can grow.
        if (mat) {
            const copy = hand ? { ...image, rgba: image.rgba.slice(0) } : image;
            this.mat.submit(now, copy, data => {
                this.canvas.dataset.markers = String(data[0]);
                observe(data);
            });
        }
        if (hand)
            this.hands.submit(now, image, data => {
                this.canvas.dataset.hands = 'active';
                this.seen = { data, time: now };
            });
    }
    apply(uv, posed, placed, immersive) {
        const at = this.e._sensor() / 4, values = this.e.HEAPF32;
        if (posed) {
            values.set(posed.view, at);
            values.set(posed.projection, at + 16);
        }
        values.set(uv, at + 32);
        const state = placed ? (posed ? 3 /* CameraState.Tracking */ : 4 /* CameraState.Lost */) :
            (posed ? 2 /* CameraState.Surface */ : 1 /* CameraState.Searching */);
        this.canvas.dataset.tracking = ['off', 'scan', 'ready', 'placed', 'lost'][state];
        this.e._cameraFrame(state, Number(immersive));
        if (this.seen && state === 3 /* CameraState.Tracking */) {
            const seconds = (performance.now() - this.seen.time) / 1000;
            if (seconds < .26) {
                this.e.HEAPF32.set(this.seen.data, this.e._joints() / 4);
                this.e._detection(seconds);
            }
        }
        this.seen = undefined;
    }
    reset() {
        this.mat.reset();
        this.hands?.reset();
        this.seen = undefined;
    }
    close() {
        this.mat.close();
        this.hands?.close();
        this.seen = undefined;
        for (const key of ['tracking', 'markers', 'hands'])
            delete this.canvas.dataset[key];
        this.e._cameraFrame(0 /* CameraState.Off */, 0);
    }
}
