// Open only on request. The large movie never competes with the game on startup.
export function instructions(host, prepare = () => true) {
    const dialog = document.createElement('dialog');
    dialog.id = 'instructions';
    dialog.innerHTML = `
    <form method="dialog" class="bar">
      <button class="quiet" id="closeInstructions" autofocus><span aria-hidden="true">←</span><span></span></button>
      <button class="quiet" id="replayInstructions" type="button"><span aria-hidden="true">↻</span><span></span></button>
    </form>
    <video playsinline controls preload="none"></video>
    <a class="plain" download hidden></a>`;
    const player = dialog.querySelector('video');
    const back = dialog.querySelector('#closeInstructions span:last-child');
    const replay = dialog.querySelector('#replayInstructions');
    const download = dialog.querySelector('a');
    host.append(dialog);
    const play = () => {
        player.currentTime = 0;
        void player.play().catch(() => { }); // Browser controls remain available.
    };
    replay.addEventListener('click', play);
    dialog.addEventListener('close', () => player.pause());
    const webm = 'Workshop-instructions.webm';
    const supportsWebm = player.canPlayType('video/webm; codecs="vp9, opus"');
    player.addEventListener('error', () => {
        if (supportsWebm && player.src.endsWith('.mp4')) {
            player.src = webm;
            if (dialog.open)
                play();
        }
        else
            download.hidden = false;
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden)
        player.pause(); });
    window.addEventListener('pagehide', () => player.pause());
    for (const link of host.querySelectorAll('[data-instructions]')) {
        link.addEventListener('click', event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
                return;
            event.preventDefault();
            const pt = document.documentElement.lang === 'pt-BR';
            const title = pt ? 'Instruções em vídeo' : 'Video instructions';
            dialog.setAttribute('aria-label', title);
            player.setAttribute('aria-label', title);
            back.textContent = pt ? 'Voltar' : 'Back';
            replay.lastElementChild.textContent = pt ? 'Ver de novo' : 'Replay';
            player.muted = !prepare();
            if (!player.hasAttribute('src')) {
                player.poster = 'art/instructions.webp';
                for (const [code, label] of [['pt-BR', 'Português'], ['en-GB', 'English']]) {
                    const track = document.createElement('track');
                    track.kind = 'captions';
                    track.srclang = code;
                    track.label = label;
                    track.src = 'instructions.' + code + '.vtt';
                    player.append(track);
                }
                download.href = link.href;
                const mp4 = player.canPlayType('video/mp4; codecs="avc1.64001F, mp4a.40.2"');
                player.src = mp4 || !supportsWebm ? link.href : webm;
            }
            download.textContent = pt ? 'Baixar o vídeo' : 'Download video';
            dialog.showModal();
            play();
        });
    }
}
