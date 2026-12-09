/* Anoikis Traveler · Map v3 · map-postits.js
   Post-its.
   Part of the v3 map script, split by theme: these files share one global scope and are loaded in order by v3/index.html,
   then map-main.js runs the start-up code (state, event wiring, init) in its original order. */
'use strict';

let hubSyncT = null;
/* Personal and shared post-its, with local placement and folding. */
const piDemoState = new Map();
const PI_KEY = 'anoikis.postit', PI_NOTES = 'anoikis.postits', PI_SEEN = 'anoikis.postit.seen';
const PI_POSITION = 'anoikis.postit.position', PI_FOLDED = 'anoikis.postit.folded';
const piMapKey = () => (shared() && slot.mapOwner) || 'local';
const piCanAll = () => shared() && canEdit();
const piKey = ({kind,id}) => kind === 'me' ? (id === 'legacy' ? 'me' : 'me:' + id)
  : 'all:' + piMapKey() + (id === 'legacy' ? '' : ':' + id);
const piPath = id => id === 'legacy' ? 'postit' : 'postits/' + id;
const piTitle = text => String(text).trim().split(/\r?\n/,1)[0].slice(0,40);
function postitNotes(){
  const personal = {...(piStore.get(PI_NOTES, {}) || {}), legacy:piStore.get(PI_KEY, null)};
  const common = shared() ? {...(map.postits || {}), legacy:map.postit} : {};
  const oldSeen = (piStore.get(PI_SEEN, {}) || {})[piMapKey()];
  return [[personal,'me'],[common,'all']].flatMap(([notes,kind]) =>
    Object.entries(notes).filter(([id,n]) => /^[a-z0-9-]+$/.test(id) && typeof n?.text === 'string' && n.text.trim())
      .map(([id,n]) => ({...n,id,kind,dismissed:kind === 'me' ? !!n.hidden : id === 'legacy' && oldSeen === n.t}))
  ).sort((a,b) => (a.t || 0) - (b.t || 0));
}
function savePersonalPostit(id, note){
  if (id === 'legacy'){
    if (note) piStore.set(PI_KEY, note);
    else piStore.del(PI_KEY);
    return;
  }
  const notes = piStore.get(PI_NOTES, {}) || {};
  if (note) notes[id] = note;
  else delete notes[id];
  piStore.set(PI_NOTES, notes);
}
function renderPostits(){
  const box = $('#postits'), list = $('#piSaved');
  if (!box || !list) return;
  const notes = postitNotes();
  const folded = piStore.get(PI_FOLDED, {}) || {};
  const sig = JSON.stringify([piMapKey(),notes,folded,piCanAll()]);
  if (sig === renderPostits.sig) return;
  renderPostits.sig = sig;
  const shown = notes.filter(n => !n.dismissed);
  box.innerHTML = shown.map(p => {
    const isFolded = !!folded[piKey(p)], label = p.kind === 'all' ? 'Shared' : 'Personal';
    return `<div class="postit ${p.kind}${isFolded ? ' pi-folded' : ''}" role="note" aria-label="${label} post-it">
      <span class="pi-h" tabindex="0" role="button" aria-label="Move post-it with the arrow keys" title="Drag to move. Keyboard: use the arrow keys.">${label} · ${esc(piTitle(p.text))}</span>
      ${p.kind === 'me' || piCanAll() ? '<button type="button" class="pi-e" aria-label="Edit this post-it" title="Edit">✎</button>' : ''}
      <button type="button" class="pi-fold" aria-expanded="${!isFolded}" aria-label="${isFolded ? 'Expand post-it' : 'Fold post-it'}" title="${isFolded ? 'Expand' : 'Fold'}">${isFolded ? '+' : '−'}</button>
      <div class="pi-t">${esc(p.text)}</div>
    </div>`;
  }).join('');
  [...box.children].forEach((note,index) => {
    const p = shown[index], key = piKey(p);
    moveablePostit(note, key, index);
    note.querySelector('.pi-e')?.addEventListener('click', () => openPostit(p));
    note.querySelector('.pi-fold').addEventListener('click', () => {
      const flags = piStore.get(PI_FOLDED, {}) || {};
      if (flags[key]) delete flags[key]; else flags[key] = true;
      piStore.set(PI_FOLDED, flags);
      renderPostits();
      box.children[index]?.querySelector('.pi-fold')?.focus({preventScroll:true});
    });
  });
  list.replaceChildren();
  for (const p of notes){
    if (!p.dismissed && p.kind === 'all' && !piCanAll()) continue;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'small';
    button.textContent = (p.dismissed ? 'Show ' : 'Edit ') + piTitle(p.text);
    button.addEventListener('click', () => {
      if (!p.dismissed) { openPostit(p); return; }
      if (p.kind === 'me') savePersonalPostit(p.id,{text:p.text,t:p.t,hidden:false});
      else {
        const seen = piStore.get(PI_SEEN, {}) || {};
        delete seen[piMapKey()];
        piStore.set(PI_SEEN,seen);
      }
      renderPostits();
    });
    list.append(button);
  }
}
function placePostit(note, x, y){
  note.classList.add('pi-moved');
  const left = Math.round(Math.max(0, Math.min(x, note.parentElement.clientWidth - note.offsetWidth)));
  const top = Math.round(Math.max(0, Math.min(y, note.parentElement.clientHeight - note.offsetHeight)));
  note.style.left = left + 'px';
  note.style.top = top + 'px';
  return { x:left, y:top };
}
function moveablePostit(note, key, index){
  const handle = note.querySelector('.pi-h');
  const saved = (piStore.get(PI_POSITION, {}) || {})[key];
  if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) placePostit(note, saved.x, saved.y);
  else placePostit(note, innerWidth * .42 + (index % 8) * 28, 90 + (index % 8) * 43);
  const position = () => note.classList.contains('pi-moved')
    ? { x:note.offsetLeft, y:note.offsetTop }
    : { x:note.getBoundingClientRect().left, y:note.getBoundingClientRect().top };
  const save = coordinates => piStore.set(PI_POSITION, { ...(piStore.get(PI_POSITION, {}) || {}), [key]:coordinates });
  let drag;
  handle.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    drag = { id:event.pointerId, x:event.clientX, y:event.clientY, origin:position() };
  };
  handle.onpointermove = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (drag.latest || Math.abs(dx) + Math.abs(dy) >= 4) drag.latest = placePostit(note, drag.origin.x + dx, drag.origin.y + dy);
  };
  handle.onlostpointercapture = event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.latest) save(drag.latest);
    drag = null;
  };
  handle.onkeydown = event => {
    const direction = { ArrowLeft:[-1, 0], ArrowRight:[1, 0], ArrowUp:[0, -1], ArrowDown:[0, 1] }[event.key];
    if (!direction) return;
    event.preventDefault(); event.stopPropagation();
    const origin = position(), step = event.shiftKey ? 40 : 12;
    save(placePostit(note, origin.x + direction[0] * step, origin.y + direction[1] * step));
  };
}
let editingPostit = null;
const piKind = () => $('#postitDlg').querySelector('[name="piKind"]:checked')?.value || 'me';
function updatePostitEditor(){
  const kind = piKind();
  $('#postitDlg').classList.toggle('all',kind === 'all');
  $('#piNote').textContent = kind === 'me'
    ? 'Only you can see this post-it in this browser.'
    : piCanAll() ? 'Everyone with access to this map can see this post-it.' : 'Open an editable shared map to pin a post-it for everyone.';
  $('#piSave').disabled = kind === 'all' && !piCanAll();
}
function openPostit(note = null){
  editingPostit = note && {id:note.id,kind:note.kind,map:piMapKey()};
  const dlg = $('#postitDlg');
  dlg.querySelectorAll('[name="piKind"]').forEach(radio => {
    radio.checked = radio.value === (note?.kind || 'me');
    radio.disabled = !!note;
  });
  $('#piText').value = note?.text || '';
  $('#piDel').hidden = !note;
  updatePostitEditor();
  dlg.classList.add('open');
  $('#piText').focus();
}
function changePostit(remove){
  const kind = piKind();
  if (kind === 'all' && (!piCanAll() || (editingPostit && editingPostit.map !== piMapKey()))) return;
  const text = $('#piText').value.trim().slice(0,600);
  if (!editingPostit && (remove || !text)) return;
  const id = editingPostit?.id || crypto.randomUUID();
  const record = remove || !text ? null : {text,t:Date.now()};
  if (kind === 'all'){
    if (record) record.by = fb?.name || tok?.charName || '';
    put(piPath(id),record);
  } else savePersonalPostit(id,record);
  $('#postitDlg').classList.remove('open');
  renderPostits();
  toast(record ? 'Post-it saved.' : 'Post-it removed.');
}
