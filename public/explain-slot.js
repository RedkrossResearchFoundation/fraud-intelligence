// Brings the "Explain simply" box to pages whose scripts are not modules. An element with data-explain="page:solve" is filled in by itself;
// a script asks for one with explainSlot({ kind: 'technique', ref: 'T0401' }). If the box cannot load, the page stays as it was.
(() => {
  const ready = import('./explain.js').catch(() => null);
  const fill = (el, input, options) => { ready.then(m => { if (m) el.replaceChildren(m.explainBox(input, options)); }); return el; };
  window.explainSlot = (input, options) => { const el = document.createElement('div'); el.className = 'xp-slot'; return fill(el, input, options); };
  document.addEventListener('DOMContentLoaded', () => {
    for (const el of document.querySelectorAll('[data-explain]')) { const [kind, ref] = el.dataset.explain.split(':'); fill(el, { kind, ref }); }
  });
})();
