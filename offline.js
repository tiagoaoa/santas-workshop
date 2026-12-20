// An explicit local download lets a player unplug the phone and walk around
// the tree. Leave HTTP caching alone until the player asks for this copy.
export async function offlineControls() {
    if (!window.isSecureContext || !('serviceWorker' in navigator) || !('caches' in window))
        return;
    const button = document.querySelector('#offline');
    const label = button.querySelector('span');
    const dialog = document.querySelector('#download');
    const copy = document.getElementById('offlineCopy');
    const action = document.querySelector('#saveGame');
    const heading = document.getElementById('offlineTitle');
    const note = document.getElementById('offlineStatus');
    const worker = new URL('sw.js', location.href).href;
    const scope = new URL('./', location.href).href;
    const prefix = 'augr-offline:' + scope + '|';
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const sw = navigator.serviceWorker;
    let registration = await sw.getRegistration(scope);
    if (registration && registration.scope !== scope)
        registration = undefined;
    if (registration && [registration.active, registration.waiting, registration.installing]
        .some(item => item && item.scriptURL !== worker))
        return;
    async function installed() {
        if (registration?.active?.scriptURL !== worker)
            return false;
        const entries = (await caches.keys()).filter(key => key.startsWith(prefix));
        for (const cacheName of entries) {
            if (await caches.match(new URL('engine.wasm', scope), { cacheName }))
                return true;
        }
        return false;
    }
    let ready = await installed();
    function describe() {
        button.dataset.saved = String(ready);
        label.textContent = ready ? 'Saved offline' : 'Save offline';
        heading.textContent = ready ? 'Ready to play offline' : 'Take the game with you';
        copy.textContent = ready ?
            (local ? 'You can unplug the USB cable now. ' : '') + 'Use this browser and the same link to play again. Clearing site data will remove the download.' :
            'Save both games, sounds, hand controls and printable mats in this browser. The download takes about 12 MB. Camera images stay out of the download.';
        action.textContent = ready ? 'Remove download' : 'Save for offline play';
        action.classList.toggle('primary', !ready);
    }
    describe();
    button.hidden = false;
    button.addEventListener('click', () => dialog.showModal());
    action.addEventListener('click', async () => {
        action.disabled = true;
        try {
            if (ready) {
                note.textContent = 'Removing the saved copy…';
                await registration.unregister();
                for (const key of await caches.keys())
                    if (key.startsWith(prefix))
                        await caches.delete(key);
                registration = undefined;
                ready = false;
                note.textContent = 'Download removed. Reconnect before reloading the page.';
            }
            else {
                note.textContent = 'Saving the two games… Keep this tab connected.';
                registration = await sw.register(worker, { scope, updateViaCache: 'none' });
                const installing = registration.installing ?? registration.waiting ?? registration.active;
                if (!installing || installing.scriptURL !== worker)
                    throw Error('Offline worker unavailable');
                await new Promise((resolve, reject) => {
                    const watch = () => {
                        if (installing.state === 'activated')
                            resolve();
                        if (installing.state === 'redundant')
                            reject(Error('Incomplete download'));
                    };
                    installing.addEventListener('statechange', watch);
                    watch();
                });
                ready = await installed();
                if (!ready)
                    throw Error('Offline copy is incomplete');
                note.textContent = 'Both games are saved on this device.';
            }
            describe();
        }
        catch {
            note.textContent = ready ? 'Couldn’t remove the download. Try again.' :
                'Download incomplete. Check your connection and free space, then try again.';
        }
        finally {
            action.disabled = false;
        }
    });
}
