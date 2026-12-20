import { multiply } from './anchor.js';
// Optional environmental measurements are used only while walking around
// the tree. The same C++ shaders handle room shadows and occlusion on Android.
export class Environment {
    e;
    probe;
    depth = false;
    format;
    constructor(e, session) {
        this.e = e;
        const has = (name) => !session.enabledFeatures || session.enabledFeatures.includes(name);
        if (has('light-estimation')) {
            try {
                void session.requestLightProbe?.().then(p => { this.probe = p; }).catch(() => { });
            }
            catch { }
        }
        try {
            if (has('depth-sensing') && session.depthUsage === 'cpu-optimized') {
                this.format = session.depthDataFormat;
                this.depth = !!this.format;
            }
        }
        catch { /* Some runtimes throw for an unavailable optional feature. */ }
    }
    apply(frame, view, aspect, base, worldFromSheet) {
        let w = 0, h = 0, measured = false;
        if (this.depth) {
            try {
                const d = frame.getDepthInformation(view);
                if (d && d.width > 1 && d.height > 1) {
                    // Normalize rotated, cropped and native-size depth maps into the
                    // WebGL camera texture's bottom-up orientation. Reuse Wasm memory.
                    const width = Math.min(320, Math.max(d.width, d.height));
                    const height = Math.max(2, Math.min(320, Math.round(width / aspect)));
                    if (this.depthMap(d, width, height)) {
                        w = width;
                        h = height;
                    }
                }
            }
            catch {
                this.depth = false;
            }
        }
        if (this.probe) {
            try {
                const light = frame.getLightEstimate?.(this.probe);
                const probeFromBase = light && frame.getPose(base, this.probe.probeSpace)?.transform.matrix;
                if (light && probeFromBase)
                    measured = this.lighting(light, multiply(probeFromBase, worldFromSheet));
            }
            catch {
                this.probe = undefined;
            }
        }
        if (w || measured)
            this.e._roomFrame(w, h, Number(measured));
    }
    depthMap(d, width, height) {
        const src = this.format === 'float32' ? new Float32Array(d.data) : new Uint16Array(d.data);
        const sw = d.width, sh = d.height, mm = d.rawValueToMeters * 1000;
        if (src.length < sw * sh || !(mm > 0))
            return false;
        const m = d.normDepthBufferFromNormView.matrix;
        const dst = new Uint16Array(this.e.HEAPU8.buffer, this.e._roomDistances(), width * height);
        for (let y = 0; y < height; y++) {
            const v = 1 - (y + .5) / height;
            const ox = m[4] * v + m[12], oy = m[5] * v + m[13];
            for (let x = 0; x < width; x++) {
                const u = (x + .5) / width;
                const a = Math.floor((m[0] * u + ox) * sw);
                const b = Math.floor((m[1] * u + oy) * sh);
                const z = (a >= 0 && b >= 0 && a < sw && b < sh) ? src[b * sw + a] * mm : 0;
                dst[y * width + x] = z >= 100 && z <= 8000 ? Math.round(z) : 0;
            }
        }
        return true;
    }
    lighting(light, probeFromSheet) {
        const rgb = light.primaryLightIntensity, dir = light.primaryLightDirection;
        const sky = light.sphericalHarmonicsCoefficients;
        if (sky.length !== 27 || !(rgb.x + rgb.y + rgb.z > 0))
            return false;
        const at = this.e._roomLighting() / 4;
        const out = this.e.HEAPF32;
        out.set([2, rgb.x, rgb.y, rgb.z, 0], at);
        for (let axis = 0; axis < 3; axis++) {
            const col = axis * 4, a = probeFromSheet[col], b = probeFromSheet[col + 1], c = probeFromSheet[col + 2];
            out[at + 5 + axis] = a * dir.x + b * dir.y + c * dir.z;
            out.set([a, b, c], at + 8 + 3 * axis);
        }
        out.set(sky, at + 17);
        return true;
    }
}
