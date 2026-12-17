// Post-it élève : une petite note courte épinglée sur la fiche,
// visible quand on touche la case de l'élève sur le planning.
const POSTIT_MAX = 120;

function postitHtml(e, editable) {
  if (!e) return '';
  const t = (e.postit || '').trim();
  if (!t) return editable ? `<button type="button" class="postit-ajout" data-action="postitEditer" data-id="${e.id}">📌 Ajouter un post-it</button>` : '';
  return editable
    ? `<button type="button" class="postit" data-action="postitEditer" data-id="${e.id}" title="Modifier le post-it">📌 ${esc(t)}</button>`
    : `<div class="postit">📌 ${esc(t)}</div>`;
}

function openPostit(id) {
  const e = byId('eleves', id);
  if (!e) return;
  openModal({
    title: `📌 Post-it · ${eleveNom(e)}`,
    body: `<textarea id="postit-txt" class="postit-saisie" maxlength="${POSTIT_MAX}" rows="3" placeholder="préfère le matin, peur du slalom, gaucher…">${esc(e.postit || '')}</textarea>
      <div class="small muted" style="text-align:right"><span id="postit-nb">${(e.postit || '').length}</span>/${POSTIT_MAX}</div>`,
    foot: `${e.postit ? `<button class="btn ghost" data-action="postitEnlever" data-id="${id}">🗑️ Enlever</button>` : ''}
      <button class="btn primary" data-action="postitEnregistrer" data-id="${id}">Enregistrer</button>`,
    onMount: (root) => {
      const ta = root.querySelector('#postit-txt');
      ta.addEventListener('input', () => { root.querySelector('#postit-nb').textContent = ta.value.length; });
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    },
  });
}

function poserPostit(id, texte) {
  const e = byId('eleves', id);
  if (!e) return;
  const t = (texte || '').replace(/\s+/g, ' ').trim().slice(0, POSTIT_MAX);
  if (t) e.postit = t; else delete e.postit;
  save();
  closeModal();
  render();
}

const POSTIT_ACTIONS = {
  postitEditer: (d) => openPostit(d.id),
  postitEnregistrer: (d) => poserPostit(d.id, document.getElementById('postit-txt')?.value),
  postitEnlever: (d) => poserPostit(d.id, ''),
};
