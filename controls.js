import { hint, label, names, reward, t } from './words.js';
export const el = (id) => document.getElementById(id);
export const write = (element, content) => {
    if (element.textContent !== content)
        element.textContent = content;
};
const canvas = el('game');
const directions = ['next', 'up', 'down', 'left', 'right', 'around', 'back', 'walkLeft', 'walkRight'];
const angles = [-84, -156, 24, -48, 60, 168, -120, -12, 132, 96];
const d2r = Math.PI / 180;
const difference = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const blocked = (x, y, rect) => x > rect.left - 18 && x < rect.right + 18 && y > rect.top - 18 && y < rect.bottom + 18;
export class Controls {
    e;
    unlock;
    changed;
    buttons = [];
    points = new Map();
    start;
    pinch = 0;
    dragged = false;
    startSlot = -1;
    frame = new Float32Array(14 + 5 * names.length);
    preferred = -1;
    guide = -1;
    previous = -1;
    playing = false;
    camera = false;
    anchored = false;
    ended = false;
    lastHint = '';
    missed = false;
    clipped = false;
    example = el('hintExample');
    lastCount = -1;
    hand = el('hand');
    coach = el('coach');
    tools = el('tools');
    fit = el('fit');
    turn = el('turnTree');
    again = el('again');
    score = el('score');
    target = el('try');
    line = el('detail');
    feedback = el('feedback');
    constructor(e, unlock, changed) {
        this.e = e;
        this.unlock = unlock;
        this.changed = changed;
        const stage = el('stage');
        for (let slot = 0; slot < names.length; slot++) {
            const button = document.createElement('button');
            button.className = 'toy';
            button.dataset.toy = String(slot);
            button.hidden = true;
            button.addEventListener('click', event => {
                // Touch and mouse release already went through the projected hit
                // test. A keyboard or assistive click activates the named toy.
                if (!event.detail && this.playing && !button.hidden)
                    this.activate(slot);
            });
            el('toys').append(button);
            this.buttons.push(button);
        }
        const start = (event) => {
            const control = event.target.closest('a,button,dialog');
            if (!this.playing || (control && !control.classList.contains('toy')) || event.button !== 0)
                return;
            event.preventDefault();
            this.unlock();
            stage.setPointerCapture(event.pointerId);
            const p = { x: event.clientX, y: event.clientY };
            this.points.set(event.pointerId, p);
            if (this.points.size === 1) {
                this.start = p;
                this.dragged = false;
                this.startSlot = this.slotAt(p);
            }
            else {
                this.dragged = true;
                this.pinch = this.fingers();
            }
        };
        stage.addEventListener('pointerdown', start);
        stage.addEventListener('pointermove', event => {
            const old = this.points.get(event.pointerId);
            if (!old || !this.start)
                return;
            const point = { x: event.clientX, y: event.clientY };
            this.points.set(event.pointerId, point);
            if (!this.dragged && difference(point, this.start) < 16)
                return;
            this.dragged = true;
            if (this.camera)
                return;
            this.preferred = -1;
            if (this.points.size === 1) {
                this.e._drag((point.x - old.x) / canvas.clientWidth, (point.y - old.y) / canvas.clientHeight);
            }
            else if (this.points.size === 2) {
                const next = this.fingers();
                const [a, b] = this.points.values();
                if (next > 20 && this.pinch > 20)
                    this.e._zoom(next / this.pinch, (a.y + b.y) * .5 / canvas.clientHeight);
                this.pinch = next;
            }
        });
        stage.addEventListener('pointerup', event => {
            if (!this.points.delete(event.pointerId) || !this.start)
                return;
            const end = { x: event.clientX, y: event.clientY };
            if (!this.dragged && difference(end, this.start) < 19 && this.playing) {
                const hit = this.startSlot >= 0 ? this.startSlot : this.slotAt(end);
                if (hit >= 0)
                    this.activate(hit);
                else
                    this.missed = true;
            }
            if (!this.points.size)
                this.cancel();
        });
        stage.addEventListener('pointercancel', () => this.cancel());
        stage.addEventListener('lostpointercapture', event => {
            if (this.points.has(event.pointerId))
                this.cancel();
        });
        stage.addEventListener('wheel', event => {
            if (this.playing && !this.camera && !document.querySelector('dialog[open]') && !event.ctrlKey) {
                event.preventDefault();
                this.e._zoom(Math.exp(-Math.sign(event.deltaY) * .12), event.clientY / canvas.clientHeight);
            }
        }, { passive: false });
        this.fit.addEventListener('click', () => this.e._zoom(.4, .5));
        this.turn.addEventListener('click', () => this.rotate());
        document.addEventListener('keydown', event => {
            if (document.querySelector('dialog[open]'))
                return;
            if (this.playing && !this.camera && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
                event.preventDefault();
                this.rotate(event.key === 'ArrowRight' ? 1 : -1);
            }
        });
        this.example.addEventListener('click', () => el('helpButton').click());
        this.score.addEventListener('animationend', () => this.score.classList.remove('found'));
    }
    slotAt(p) {
        const id = this.e._hit(p.x, p.y);
        if (id >= 0)
            return id;
        // Preserve the entire visible guide ring as a tap target.
        if (this.guide >= 0) {
            const rect = this.buttons[this.guide].getBoundingClientRect();
            if (rect.width && difference(p, { x: rect.x + rect.width * .5, y: rect.y + rect.height * .5 }) < rect.width * .5 + 7)
                return this.guide;
        }
        return -1;
    }
    fingers() {
        const [a, b] = this.points.values();
        return a && b ? difference(a, b) : 0;
    }
    activate(id) {
        this.unlock();
        this.e._activate(id);
        this.missed = false;
    }
    rotate(direction = 1) {
        if (!this.playing || this.camera)
            return;
        const found = this.frame[0], heading = this.preferred < 0 ? this.frame[12] : angles[this.preferred] * d2r;
        let next = -1, best = Infinity;
        for (let i = 0; i < angles.length; i++) {
            if (this.frame[13] < names.length && (found & (1 << i)))
                continue;
            let distance = (direction * (angles[i] * d2r - heading) + 2 * Math.PI) % (2 * Math.PI);
            if (distance < .03)
                distance += 2 * Math.PI;
            if (distance < best) {
                best = distance;
                next = i;
            }
        }
        this.preferred = next;
        this.e._turnTo(next);
        this.guide = -1;
        this.missed = false;
    }
    cancel() {
        this.start = undefined;
        this.points.clear();
    }
    mode(camera) {
        this.camera = camera;
        this.preferred = this.guide = this.previous = -1;
        this.lastCount = -1;
        this.missed = false;
        this.ended = false;
        this.turn.hidden = camera;
        this.again.hidden = this.fit.hidden = true;
        this.hand.hidden = true;
        this.cancel();
        this.hide();
        for (const button of this.buttons)
            button.removeAttribute('data-guide');
        this.changed();
    }
    hide() {
        this.playing = false;
        this.coach.hidden = this.hand.hidden = true;
        for (const button of this.buttons)
            button.hidden = true;
    }
    message(first, second, icon = 'touch') {
        const key = first + '|' + second + '|' + icon;
        if (key === this.lastHint)
            return;
        this.lastHint = key;
        write(this.target, first);
        write(this.line, second);
        el('directions').querySelector('use').setAttribute('href', '#' + icon);
    }
    describe(slot) {
        const total = this.frame[13];
        const showHand = this.camera && !total && canvas.dataset.hands !== 'touch' && this.guide >= 0;
        this.example.hidden = !showHand;
        if (total === names.length) {
            const done = this.frame[7] > 4.4;
            this.message(t('success'), t(done ? 'replay' : 'celebration'), 'star');
            if (done !== this.ended) {
                this.ended = done;
                this.again.hidden = !done;
                this.changed();
            }
        }
        else if (slot >= 0 && this.frame[14 + slot * 5 + 4] >= 0 && !this.frame[11]) {
            const tip = this.camera ? (this.anchored ? 'more' : 'stay') : 'keepGoing';
            this.message(reward(slot), t(total === 1 ? 'openGift' : tip), 'star');
        }
        else if (this.guide >= 0) {
            const hand = this.camera && canvas.dataset.hands !== 'touch';
            const tip = showHand ? 'showHand' : hand ? 'handTip' : this.camera ? 'handTouch' : 'tapTip';
            this.message(hint(this.guide, hand), t(this.missed ? 'tapTip' : tip));
        }
        else if (!this.camera) {
            this.message(t('next'), t('nextTouch'), 'turn');
        }
        else if (this.clipped || this.frame[10] || !total && !this.frame[9]) {
            this.message(t('cameraHold'), t(this.anchored ? 'far' : 'backSheet'), 'camera');
        }
        else {
            const direction = directions[this.frame[9]] || 'next';
            this.message(t(direction), t(this.anchored ? 'look' : 'stay'), 'camera');
        }
    }
    place(button, x, y) {
        button.style.left = x.toFixed(1) + 'px';
        button.style.top = y.toFixed(1) + 'px';
    }
    update(visible, paused, anchored, cue) {
        this.playing = visible && !paused;
        this.anchored = anchored;
        const at = this.e._treeState() / 4;
        this.frame.set(this.e.HEAPF32.subarray(at, at + this.frame.length));
        const [found, last, focus, seen, x, y, dwell, , zoom, , , turning, heading, total] = this.frame;
        write(el('count'), t('score', total));
        this.score.setAttribute('aria-label', t('found') + ' ' + t('score', total));
        if (total !== this.lastCount) {
            if (total > this.lastCount && this.lastCount >= 0)
                this.score.classList.add('found');
            this.lastCount = total;
            canvas.dataset.discoveries = String(total);
        }
        if (!visible) {
            this.hide();
            return;
        }
        if (cue >= 11 && cue <= 20) {
            this.preferred = -1;
            this.missed = false;
            write(this.feedback, reward(cue - 11) + '. ' + (total === 10 ? t('finale') : t('score', total)));
        }
        this.coach.hidden = false;
        this.fit.hidden = this.camera || zoom <= 1.01;
        this.turn.hidden = this.camera || zoom > 1.01;
        const toolbar = this.tools.getBoundingClientRect();
        const coach = this.coach.getBoundingClientRect();
        const active = last >= 0 && this.frame[14 + last * 5 + 4] >= 0 && !turning;
        let guide = -1, best = Infinity;
        this.clipped = false;
        const width = canvas.clientWidth, height = canvas.clientHeight;
        this.buttons.forEach((button, i) => {
            const k = 14 + i * 5;
            const px = this.frame[k], py = this.frame[k + 1], r = this.frame[k + 2];
            const shown = !!this.frame[k + 3] && !blocked(px, py, coach) &&
                !(blocked(px, py, toolbar) && (px < toolbar.left + 165 || px > toolbar.right - 165));
            button.hidden = !shown;
            if (!shown)
                return;
            this.place(button, px, py);
            button.style.setProperty('--d', Math.max(55, Math.min(r * 2.03, 150)).toFixed(1) + 'px');
            const touched = !!(found & (1 << i));
            button.setAttribute('aria-label', label(i) + (touched ? ' ✓' : ''));
            button.toggleAttribute('data-found', touched);
            button.toggleAttribute('data-aim', focus === i);
            if (touched || active || turning || total === names.length)
                return;
            const space = Math.min(82, Math.max(r + 8, 33));
            // Leave enough room for the first example even before it appears.
            // This avoids alternating between a prompt and a clipped target.
            const boundary = !total ? Math.min(coach.top, height - 184) : coach.top;
            if (this.camera && (px < space || px > width - space || py < space || py > height - space ||
                (py + space > boundary && px + space > coach.left && px - space < coach.right))) {
                this.clipped = true;
                return;
            }
            // Keep the first invitation still. Change it only after a discovery
            // or when the player moves far enough to lose sight of that toy.
            const cost = i === this.preferred ? -5 : !total && i === 2 ? -4 : i === this.guide ? -3 :
                -Math.cos(angles[i] * d2r - heading);
            if (cost < best) {
                best = cost;
                guide = i;
            }
        });
        this.guide = guide;
        if (this.previous !== guide) {
            this.buttons.forEach((button, i) => button.toggleAttribute('data-guide', guide === i));
            this.previous = guide;
            if (guide >= 0 && !total)
                write(this.feedback, hint(guide, this.camera));
        }
        this.hand.hidden = !this.camera || !seen || paused;
        if (!this.hand.hidden) {
            this.place(this.hand, x, y);
            this.hand.style.setProperty('--amount', String(dwell * 100) + '%');
        }
        this.describe(last);
    }
}
