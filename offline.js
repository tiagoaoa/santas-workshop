import { t } from './words.js';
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
        label.textContent = t(ready ? 'saved' : 'offline');
        heading.textContent = t(ready ? 'readyOffline' : 'saveOffline');
        copy.textContent = t(ready ? 'offlineSaved' : 'offlineCopy');
        action.textContent = t(ready ? 'remove' : 'offline');
        action.classList.toggle('primary', !ready);
    }
    describe();
    button.hidden = false;
    window.addEventListener('languagechange', describe);
    button.addEventListener('click', () => {
        note.textContent = '';
        dialog.showModal();
    });
    action.addEventListener('click', async () => {
        action.disabled = true;
        try {
            if (ready) {
                note.textContent = t('removing');
                await registration.unregister();
                for (const key of await caches.keys())
                    if (key.startsWith(prefix))
                        await caches.delete(key);
                registration = undefined;
                ready = false;
                note.textContent = t('removed');
            }
            else {
                note.textContent = t('saving');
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
                note.textContent = t('downloaded');
            }
            describe();
        }
        catch {
            note.textContent = t(ready ? 'removeError' : 'saveError');
        }
        finally {
            action.disabled = false;
        }
    });
}
