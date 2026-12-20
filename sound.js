import { download } from './engine.js';
// Keep camera data and audio local. Each ornament follows the same per-ear
// gain curve as Android, including when several performances overlap.
export class Sound {
    context;
    clips = new Map();
    voices = new Set();
    latest = new Map();
    flags = 0;
    warmed = false;
    primed = new Set();
    active = true;
    generation = 0;
    levels = new Float32Array(20);
    unlock() {
        try {
            const ctx = this.context ??= new AudioContext();
            if (ctx.state !== 'running')
                void ctx.resume().catch(() => { });
            if (!this.warmed && (this.flags & 65536 /* Flag.Sound */)) {
                this.warmed = true;
                for (const id of [1, 10])
                    void this.clip(id);
            }
        }
        catch { /* A browser without audio can still play. */ }
    }
    clip(id) {
        const ctx = this.context;
        if (!this.clips.has(id)) {
            this.clips.set(id, download('./sound/' + id + '.wav')
                .then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))
                .catch(() => { this.clips.delete(id); return undefined; }));
        }
        return this.clips.get(id);
    }
    async play(id) {
        const ctx = this.context;
        const generation = this.generation;
        const buffer = await this.clip(id);
        if (!buffer || generation !== this.generation || !this.active || !(this.flags & 65536 /* Flag.Sound */))
            return;
        if (id > 10)
            this.latest.get(id)?.source.stop();
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const stereo = ctx.createChannelMerger(2);
        const voice = { source, channels: [ctx.createGain(), ctx.createGain()] };
        voice.channels.forEach((gain, channel) => {
            source.connect(gain).connect(stereo, 0, channel);
            gain.gain.value = this.volume(id, channel);
        });
        stereo.connect(ctx.destination);
        source.onended = () => {
            this.voices.delete(voice);
            if (this.latest.get(id) === voice)
                this.latest.delete(id);
            source.disconnect();
            voice.channels.forEach(c => c.disconnect());
            stereo.disconnect();
        };
        this.voices.add(voice);
        this.latest.set(id, voice);
        source.start();
    }
    volume(id, channel) {
        if (id === 8)
            return .24;
        const first = (id - 11) * 2;
        if (id >= 11 && id <= 20 && this.levels[first] + this.levels[first + 1] > 0)
            return .57 * this.levels[first + channel];
        return .57;
    }
    stop() {
        ++this.generation;
        for (const voice of this.voices)
            voice.source.stop();
        this.latest.clear();
    }
    update(engine, flags) {
        const soundChanged = ((flags ^ this.flags) & 65536 /* Flag.Sound */) !== 0;
        if (soundChanged) {
            try {
                localStorage.setItem('workshop.sound', (flags & 65536 /* Flag.Sound */) ? 'on' : 'off');
            }
            catch { }
        }
        this.flags = flags;
        if (!this.context)
            return;
        if ((flags & 1048576 /* Flag.Silence */) || (!(flags & 65536 /* Flag.Sound */) && soundChanged))
            this.stop();
        if (!(flags & 65536 /* Flag.Sound */))
            return;
        // Warm just the chosen game's cues. First-time discoveries should
        // start in sync even if the connection has a long round trip.
        const game = flags & 524288 /* Flag.Tree */ ? 'tree' : 'factory';
        if (!this.primed.has(game) && [2 /* Page.Guide */, 5 /* Page.Play */].includes(engine._pageId())) {
            this.primed.add(game);
            const [start, end] = game === 'tree' ? [11, 21] : [2, 9];
            for (let i = start; i <= end; i++)
                void this.clip(i);
        }
        const hold = !!(flags & 2097152 /* Flag.Hold */);
        if (this.active === hold) {
            this.active = !hold;
            if (hold)
                void this.context.suspend().catch(() => { });
            else
                this.unlock();
        }
        if (!this.active)
            return;
        if (flags & 524288 /* Flag.Tree */) {
            const start = engine._stereo() / 4;
            this.levels.set(engine.HEAPF32.subarray(start, start + 20));
            for (const [id, voice] of this.latest)
                if (id >= 11 && id <= 20)
                    voice.channels.forEach((c, i) => c.gain.setTargetAtTime(this.volume(id, i), this.context.currentTime, .016));
        }
        const id = (flags >> 8) & 255;
        if (id)
            void this.play(id);
    }
    suspend() {
        this.active = false;
        if (this.context)
            void this.context.suspend().catch(() => { });
    }
}
