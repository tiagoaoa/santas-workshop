"use strict";
// The PDF links and QR are static. Previewing over USB or opening a saved
// copy must never change the address printed for another phone.
const expand = document.getElementById('expand');
const dialog = document.querySelector('#share');
expand.addEventListener('click', () => dialog.showModal());
expand.hidden = false;
