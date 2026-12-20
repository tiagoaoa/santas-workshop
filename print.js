import { a4Sheet } from './words.js';
import { instructions } from './instructions.js';
// The printed address remains constant even when opened from an offline copy.
const expand = document.getElementById('expand');
const dialog = document.querySelector('#share');
const toggle = document.getElementById('toggle');
const download = document.querySelector('#a4');
const preview = document.querySelector('.mat');
const items = document.querySelectorAll('[data-en]');
for (const item of items)
    item.dataset.pt = item.textContent;
let portuguese = navigator.language.startsWith('pt');
try {
    const saved = localStorage.getItem('tree.language');
    if (saved)
        portuguese = saved === 'pt-BR';
}
catch { }
function translatePrint() {
    const locale = portuguese ? 'pt-BR' : 'en-GB';
    const sheet = a4Sheet(locale);
    document.documentElement.lang = locale;
    download.href = download.download = sheet.pdf;
    download.setAttribute('aria-label', portuguese ? 'Baixar A4 PDF em português' : 'Download A4 PDF');
    preview.src = sheet.image;
    preview.alt = portuguese ? 'Árvore Musical · Folha do jogo' : 'Jingle Tree game sheet';
    document.title = 'Jingle Tree · ' + (portuguese ? 'Imprimir a folha' : 'Print the game sheet');
    toggle.lang = portuguese ? 'en-GB' : 'pt-BR';
    toggle.textContent = portuguese ? 'English' : 'Português';
    dialog.querySelector('button').setAttribute('aria-label', portuguese ? 'Fechar' : 'Close');
    for (const item of items)
        item.textContent = (portuguese ? item.dataset.pt : item.dataset.en);
}
function readChoice() {
    if (location.hash === '#pt-BR' || location.hash === '#en-GB')
        portuguese = location.hash === '#pt-BR';
    translatePrint();
}
toggle.addEventListener('click', () => {
    portuguese = !portuguese;
    translatePrint();
    history.replaceState(null, '', '#' + document.documentElement.lang);
});
window.addEventListener('hashchange', readChoice);
expand.addEventListener('click', () => dialog.showModal());
expand.hidden = toggle.hidden = false;
readChoice();
instructions(document.querySelector('main'));
