import { labels } from './engine.js';
const stations = ['Materials', 'Assembly', 'Wrapping', 'Sleigh', 'Bin'];
export class Controls {
    engine;
    interact;
    touches = new Map();
    distance = 0;
    boxes = '';
    progress = '';
    lastPage;
    layer = document.querySelector('#controls');
    live = document.querySelector('#progress');
    canvas;
    constructor(engine, canvas, interact) {
        this.engine = engine;
        this.interact = interact;
        this.canvas = canvas;
        const point = (e) => {
            const b = canvas.getBoundingClientRect();
            return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
        };
        canvas.addEventListener('pointerdown', e => {
            e.preventDefault();
            if (e.button !== 0 || this.touches.size >= 2)
                return;
            this.interact();
            canvas.setPointerCapture(e.pointerId);
            const p = point(e);
            this.touches.set(e.pointerId, p);
            if (this.touches.size === 1)
                engine._input(0, p.x, p.y);
            else {
                engine._input(3, p.x, p.y);
                this.pinch();
            }
        });
        canvas.addEventListener('pointermove', e => {
            if (!this.touches.has(e.pointerId))
                return;
            const p = point(e);
            this.touches.set(e.pointerId, p);
            if (this.touches.size === 2)
                this.pinch();
            else if (!this.distance)
                engine._input(1, p.x, p.y);
        });
        const end = (e) => {
            if (!this.touches.delete(e.pointerId))
                return;
            const p = point(e);
            if (!this.distance)
                engine._input(e.type === 'pointerup' ? 2 : 3, p.x, p.y);
            if (!this.touches.size)
                this.distance = 0;
        };
        for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
            canvas.addEventListener(event, end);
        canvas.addEventListener('wheel', e => {
            e.preventDefault();
            engine._zoom(Math.exp(Math.max(-.38, Math.min(.38, -e.deltaY * .0015))), point(e).y);
        }, { passive: false });
        canvas.addEventListener('contextmenu', e => e.preventDefault());
        window.addEventListener('keydown', e => {
            if (e.key === 'Escape' && !document.querySelector('dialog[open]'))
                engine._back();
        });
    }
    pinch() {
        const [p, q] = this.touches.values();
        const d = Math.max(.5, Math.hypot((p.x - q.x) * this.canvas.width, (p.y - q.y) * this.canvas.height));
        if (this.distance)
            this.engine._zoom(d / this.distance, (p.y + q.y) / 2);
        this.distance = d;
    }
    cancel() {
        if (this.touches.size)
            this.engine._input(3, 0, 0);
        this.touches.clear();
        this.distance = 0;
    }
    update(flags) {
        const e = this.engine;
        const page = e._pageId();
        const tree = !!(flags & 524288 /* Flag.Tree */);
        const reached = e._progress();
        if (this.lastPage !== page) {
            this.lastPage = page;
            this.canvas.dataset.page = String(page);
            this.canvas.dataset.game = tree ? 'tree' : 'factory';
        }
        let status = '';
        if (tree && page === 5 /* Page.Play */)
            status = reached + ' of 10 ornaments';
        if (!tree && (page === 5 /* Page.Play */ || page === 7 /* Page.Win */)) {
            const at = e._floorStatus() / 4;
            const [sorted, lost, from, to] = e.HEAPF32.subarray(at, at + 4);
            status = reached + ' of 20 gifts. ' + sorted + ' sorted, ' + lost + ' lost.';
            if (from >= 0)
                status += ' ' + stations[from] + ' to ' + stations[to] + '.';
        }
        if (status !== this.progress)
            this.live.textContent = this.progress = status;
        // Mirror the in-game buttons for keyboard and assistive technology.
        const controls = [];
        for (let i = 0; i < e._controlCount(); ++i) {
            const at = e._control(i) / 4;
            controls.push(Array.from(e.HEAPF32.subarray(at, at + 5)));
        }
        const key = String(controls) + '|' + (flags & (524288 /* Flag.Tree */ | 65536 /* Flag.Sound */));
        if (this.boxes === key)
            return;
        this.boxes = key;
        this.layer.replaceChildren(...controls.map(([action, x, y, w, h]) => {
            const button = document.createElement('button');
            const title = labels[action];
            button.setAttribute('aria-label', title);
            if (action === 1)
                button.setAttribute('aria-pressed', String(!!(flags & 65536 /* Flag.Sound */)));
            button.style.cssText = 'left:' + (x - w / 2) * 100 + '%;top:' + (y - h / 2) * 100 + '%;width:' + w * 100 + '%;height:' + h * 100 + '%';
            button.addEventListener('click', () => {
                this.interact();
                e._input(0, x, y);
                e._input(2, x, y);
            });
            return button;
        }));
    }
}
