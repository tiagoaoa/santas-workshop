"use strict";
// The printed address remains constant even when opened from an offline copy.
const expand = document.getElementById('expand');
const dialog = document.querySelector('#share');
const toggle = document.getElementById('toggle');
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
    document.documentElement.lang = portuguese ? 'pt-BR' : 'en-GB';
    document.title = 'Jingle Tree · ' + (portuguese ? 'Imprimir a folha' : 'Print the game sheet');
    toggle.lang = portuguese ? 'en-GB' : 'pt-BR';
    toggle.textContent = portuguese ? 'English' : 'Português';
    dialog.querySelector('button').setAttribute('aria-label', portuguese ? 'Fechar' : 'Close');
    for (const item of items)
        item.textContent = (portuguese ? item.dataset.pt : item.dataset.en);
}
toggle.addEventListener('click', () => { portuguese = !portuguese; translatePrint(); });
expand.addEventListener('click', () => dialog.showModal());
expand.hidden = toggle.hidden = false;
translatePrint();
