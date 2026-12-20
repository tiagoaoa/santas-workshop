// Column-major rigid transforms. The worker solves camera-from-sheet at
// exposure time. Apply the viewer pose captured from that very same frame.
export function multiply(a, b) {
    const c = new Float32Array(16);
    for (let col = 0; col < 16; col += 4)
        for (let row = 0; row < 4; ++row) {
            c[col + row] = a[row] * b[col] + a[4 + row] * b[col + 1] + a[8 + row] * b[col + 2] + a[12 + row] * b[col + 3];
        }
    return c;
}
const difference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export class SheetAnchor {
    fit;
    fixed;
    anchor;
    missed = 0;
    invalid = false;
    generation = 0;
    get placed() { return !!this.fixed; }
    get scanning() { return !this.fixed; }
    observe(detection, worldFromView) {
        if (this.fixed)
            return;
        if (detection[0] < 2) {
            if (++this.missed >= 3)
                this.fit = undefined;
            return;
        }
        const m = multiply(worldFromView, detection.subarray(3, 19));
        // A mat lies flat on a table. Align +Y to WebXR gravity so an error
        // of a few pixels at the edge cannot lean a one-metre tree sideways.
        if (m[5] < .89 || m[13] > worldFromView[13] - .03) {
            this.fit = undefined;
            return;
        }
        this.missed = 0;
        const next = { x: m[12], y: m[13], z: m[14], angle: Math.atan2(-m[2], m[0]), count: 1 };
        const prev = this.fit;
        if (prev && Math.hypot(next.x - prev.x, next.y - prev.y, next.z - prev.z) < .038 &&
            Math.abs(difference(next.angle, prev.angle)) < .18) {
            next.count = Math.min(prev.count + 1, 8);
            const gain = 1 / next.count;
            next.x = prev.x + (next.x - prev.x) * gain;
            next.y = prev.y + (next.y - prev.y) * gain;
            next.z = prev.z + (next.z - prev.z) * gain;
            next.angle = prev.angle + difference(next.angle, prev.angle) * gain;
        }
        this.fit = next;
    }
    candidate() {
        if (!this.fit || this.fit.count < 3)
            return;
        const { x, y, z, angle } = this.fit;
        return new XRRigidTransform({ x, y, z }, { x: 0, y: Math.sin(.5 * angle), z: 0, w: Math.cos(.5 * angle) });
    }
    place(frame, base) {
        const transform = this.candidate();
        if (!transform || this.placed)
            return;
        this.fixed = transform;
        const generation = ++this.generation;
        // The local reference space itself also supports 6DoF on devices
        // without the optional anchors extension.
        try {
            frame.createAnchor?.(transform, base).then(anchor => {
                if (generation === this.generation)
                    this.anchor = anchor;
                else
                    anchor.delete();
            }).catch(() => { });
        }
        catch { /* Local reference space stays valid. */ }
    }
    locate(frame, base) {
        if (this.anchor)
            return frame.getPose(this.anchor.anchorSpace, base)?.transform.matrix;
        if (this.invalid)
            return;
        return (this.fixed ?? this.candidate())?.matrix;
    }
    originChanged() {
        this.fit = undefined;
        this.invalid = this.placed && !this.anchor;
    }
    reset() {
        this.generation++;
        this.anchor?.delete();
        this.anchor = undefined;
        this.fit = undefined;
        this.fixed = undefined;
        this.missed = 0;
        this.invalid = false;
    }
}
