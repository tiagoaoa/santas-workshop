// One frame in flight per worker. A separate hand worker means that a
// difficult search for the palm cannot delay tracking of the printout.
export class Detector {
    mode;
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    busy = true;
    broken = false;
    next = 0;
    discard = false;
    receive;
    constructor(mode, onFailure) {
        this.mode = mode;
        const fail = () => {
            if (this.broken)
                return;
            this.close();
            onFailure();
        };
        this.worker.onerror = fail;
        this.worker.onmessageerror = fail;
        this.worker.onmessage = ({ data }) => {
            if (data === 'failed')
                return fail();
            this.busy = false;
            if (data !== 'ready' && !this.discard)
                this.receive?.(data);
            this.discard = false;
            this.receive = undefined;
        };
        this.worker.postMessage(mode);
    }
    ready(now) {
        return !this.broken && !this.busy && now >= this.next;
    }
    submit(now, image, result) {
        this.next = now + (this.mode === 'mat' ? 33 : 56);
        this.busy = true;
        this.receive = result;
        this.worker.postMessage(image, [image.rgba]);
    }
    reset() {
        this.discard = this.busy;
        this.worker.postMessage('reset');
        this.receive = undefined;
        this.next = 0;
    }
    close() {
        this.broken = true;
        this.receive = undefined;
        this.worker.terminate();
    }
}
