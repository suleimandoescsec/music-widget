const $ = id => document.getElementById(id);
const card = $('card'), art = $('art'), backdrop = $('backdrop');
let lastPlaying, pendingPlayback;
const levels = new Map();
let provider = 'soundcloud', state = {}, lastArt = null, lastTrack = '', seekHoldUntil = 0, volume = 0.7;


const transport = document.querySelector('.transport');
const audioPanel = document.querySelector('.volume');
const audioButton = document.createElement('button');
audioButton.type = 'button';
audioButton.className = 'audio-button';
audioButton.setAttribute('aria-label', 'Audio controls');
audioButton.setAttribute('aria-expanded', 'false');
audioPanel.id = 'audioPanel';
audioPanel.hidden = true;
audioButton.setAttribute('aria-controls', audioPanel.id);
audioButton.append($('mute').querySelector('svg').cloneNode(true));
transport.append(audioButton, audioPanel);
function showAudio(open) {
  audioPanel.hidden = !open;
  audioButton.setAttribute('aria-expanded', String(open));
}
audioButton.addEventListener('click', () => showAudio(audioPanel.hidden));
document.addEventListener('pointerdown', event => {
  if (!audioPanel.hidden && !audioPanel.contains(event.target) && !audioButton.contains(event.target)) showAudio(false);
});
audioPanel.addEventListener('keydown', event => {
  if (event.key === 'Escape') { showAudio(false); audioButton.focus(); }
});
lucide.createIcons();

// Motion: restrained, and zero-duration when the OS asks for reduced motion.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const d = seconds => (reduced.matches ? 0 : seconds);
gsap.defaults({ ease: 'power2.out', overwrite: 'auto' });
gsap.fromTo(card, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: d(0.3) });

const format = seconds => {
  const s = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const send = (type, data = {}) => window.music.send({ type, ...data });

// Scrubber from the reference component: pointer capture, drag, arrow keys.
function scrubber(el, onChange) {
  let pointer = null;

  const at = x => { const r = el.getBoundingClientRect(); return Math.min(1, Math.max(0, (x - r.left) / r.width)); };
  el.addEventListener('pointerdown', event => {
    if (event.button !== 0 || el.getAttribute('aria-disabled') === 'true') return;
    pointer = event.pointerId;
    el.setPointerCapture(pointer);
    onChange(at(event.clientX), 'start');
  });
  el.addEventListener('pointermove', event => {
    if (pointer === event.pointerId) onChange(at(event.clientX), 'move');
  });
  el.addEventListener('pointerup', event => {
    if (pointer !== event.pointerId) return;
    pointer = null;
    onChange(at(event.clientX), 'end');
  });
  el.addEventListener('lostpointercapture', () => { pointer = null; });
  el.addEventListener('keydown', e => {
    const now = Number(el.getAttribute('aria-valuenow')) / 100;
    if (e.key === 'ArrowRight') { e.preventDefault(); onChange(Math.min(1, now + 0.05), 'end'); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); onChange(Math.max(0, now - 0.05), 'end'); }
  });
}
const setFill = (el, fill, value) => { fill.style.width = `${value * 100}%`; el.setAttribute('aria-valuenow', Math.round(value * 100)); };

scrubber($('seek'), (value, phase) => {
  if (!state.duration) return;
  seekHoldUntil = Date.now() + 1500;
  setFill($('seek'), $('seekFill'), value);
  $('position').textContent = format(value * state.duration);
  if (phase !== 'move') send('seek', { position: value * state.duration });
});
scrubber($('vol'), (value, phase) => {
  volume = value;
  setFill($('vol'), $('volFill'), value);
  levels.set(provider, value);
  if (phase !== 'move' || Date.now() - lastVolumeSent > 75) { lastVolumeSent = Date.now(); send('volume', { volume: value }); }
});

for (const tab of document.querySelectorAll('.seg button')) {
  tab.addEventListener('click', () => selectProvider(tab.dataset.provider));
}
function selectProvider(next) {
  if (next === provider) return;
  provider = next; pendingPlayback = undefined; seekHoldUntil = 0;
  volume = levels.get(next) ?? 0.7; setFill(vol, volFill, volume);
  card.dataset.provider = next;
  for (const tab of document.querySelectorAll('.seg button')) tab.setAttribute('aria-selected', String(tab.dataset.provider === next));
  send('select', { provider: next });
  render({ provider: next });
  gsap.fromTo(['#track', '.tiles'], { autoAlpha: 0.4 }, { autoAlpha: 1, duration: d(0.3), stagger: d(0.05) });
}

$('close').onclick = () => send('close');
$('minimize').onclick = () => send('minimize');
$('previous').onclick = () => send('previous');
$('next').onclick = () => send('next');
$('toggle').onclick = () => {
  gsap.fromTo('#toggle', { scale: 0.85 }, { scale: 1, duration: d(0.25) });
  pendingPlayback = {playing: !(pendingPlayback?.playing ?? state.playing), until: Date.now()+900}; render(state);
  send('toggle');
};
mute.onclick = () => { send('mute'); state.muted = !state.muted; render(state); };
for (const tile of document.querySelectorAll('.tile')) tile.onclick = () => send('mix', { index: Number(tile.dataset.index) });

// Compact mode keeps transport controls available.
// Hover over the track header or activate the cover to reveal the full panel.
const IDLE_MS = 1700;

let expandedAt = -1000;
let idleTimer, revealTimer, pointerInside = false, compact = false, dragging = false;
function setCompact(on) {
  if (on === compact) return;
  compact = on;
  if (!on) expandedAt = performance.now();

  document.body.classList.toggle('compact', on);
  if (!reduced.matches) {
    const reveals = on ? [trackHeader] : card.querySelectorAll('.bar, .volume, .mixes');
    for (const section of reveals) {
      section.getAnimations().filter(animation => animation.id === 'layout-reveal').forEach(animation => animation.cancel());
      const animation = section.animate([{opacity:.38,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],
        {duration:210,easing:'cubic-bezier(.2,.7,.2,1)'});
      animation.id = 'layout-reveal';
    }
  }
  send('compact', { enabled: on });
}
function armIdle() {
  clearTimeout(idleTimer);
  idleTimer = undefined;
  if (!audioPanel.hidden || compact || pointerInside || dragging || state.provider !== provider || !state.title || !/^https:\/\//.test(state.artwork || '')) return;
  idleTimer = setTimeout(() => {
    idleTimer = undefined;
    if (!pointerInside && !dragging && !card.matches(':hover')) setCompact(true);
  }, IDLE_MS);
}
const wake = () => { clearTimeout(revealTimer); setCompact(false); armIdle(); };
document.documentElement.addEventListener('mouseenter', () => { pointerInside = true; clearTimeout(idleTimer); });
document.documentElement.addEventListener('mouseleave', () => {
  pointerInside = false;
  clearTimeout(revealTimer);
  armIdle();
});
document.addEventListener('pointermove', () => {
  pointerInside = true;
  clearTimeout(idleTimer);
});
const trackHeader = $('track');
trackHeader.addEventListener('pointerenter', event => {
  if (!compact || event.pointerType === 'touch' || event.buttons) return;
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => {
    if (compact && trackHeader.matches(':hover') && dragPointer === undefined && !dragging) wake();
  }, 400);
});
trackHeader.addEventListener('pointerleave', () => clearTimeout(revealTimer));
art.addEventListener('click', event => { if (!event.detail || !coverWasDragged) wake(); });
card.addEventListener('click', event => {
  if (event.detail && performance.now() - expandedAt < 180 && event.target.closest('button') !== art) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
art.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wake(); } });
window.addEventListener('blur', () => { pointerInside = card.matches(':hover'); armIdle(); });

function setArtwork(url) {
  if (url === lastArt) return;
  lastArt = url;
  const ok = /^https:\/\//.test(url || '');
  art.replaceChildren(Object.assign(document.createElement(ok ? 'img' : 'div'), ok ? { src: url, alt: '', draggable: false } : { className: 'art-fallback' }));
  backdrop.style.backgroundImage = ok ? `url("${url.replace(/"/g, '%22')}")` : '';
  gsap.to(backdrop, { autoAlpha: ok ? 1 : 0, duration: d(0.6) });
  if (ok) gsap.fromTo(art, { autoAlpha: 0.3 }, { autoAlpha: 1, duration: d(0.35) });
}

function render(next) {
  state = next || {};
  const active = state.provider === provider;
  const hasTrack = Boolean(active && state.title);
  card.classList.toggle('is-empty', !hasTrack);
  emptyState.hidden = hasTrack;
  const trackKey = hasTrack ? `${state.title}|${state.artist}` : '';

  $('title').textContent = hasTrack ? state.title : 'Nothing playing';
  $('title').title = $('title').textContent;
  $('artist').textContent = hasTrack ? state.artist || '' : active && state.open ? 'Start a track in the player' : 'Choose a mix to start listening';
  if (trackKey !== lastTrack) {
    lastTrack = trackKey;
    if (!hasTrack) setCompact(false);
    armIdle();
    gsap.fromTo('.meta', { autoAlpha: 0, x: 6 }, { autoAlpha: 1, x: 0, duration: d(0.3) });
  }
  const artChanged = lastArt !== (hasTrack ? state.artwork : '');
  setArtwork(hasTrack ? state.artwork : '');
  if (artChanged) armIdle();

  if (pendingPlayback && (Date.now() >= pendingPlayback.until || pendingPlayback.playing === state.playing)) pendingPlayback = undefined;
  const playing = hasTrack && (pendingPlayback?.playing ?? state.playing);
  if (!hasTrack) connectService.textContent = provider === 'youtube' ? 'Open YouTube Music' : 'Open SoundCloud';
  const muted = active && Boolean(state.muted);
  $('mute').setAttribute('aria-pressed', String(muted));
  $('mute').setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  $('seek').setAttribute('aria-disabled', String(!state.duration));
  $('toggle').querySelector('.play').hidden = playing;
  $('toggle').querySelector('.pause').hidden = !playing;
  $('toggle').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  if (playing !== lastPlaying) {
    lastPlaying = playing;
    gsap.to(art, { scale: playing ? 1 : 0.94, duration: d(0.3), overwrite: true });
  }
  for (const id of ['previous', 'toggle', 'next']) $(id).disabled = !hasTrack;

  const duration = hasTrack ? Number(state.duration) || 0 : 0;
  const position = hasTrack ? Number(state.position) || 0 : 0;
  if (Date.now() > seekHoldUntil) {
    setFill($('seek'), $('seekFill'), duration ? position / duration : 0);
    $('position').textContent = format(position);
  }
  $('remaining').textContent = `-${format(duration - position)}`;

  // Only real service artwork; entries without an https image are left out.
  const all = active && Array.isArray(state.mixes) ? state.mixes.slice(0, 3) : [];
  document.querySelectorAll('.tile').forEach((tile, i) => {
    const mix = all[i];
    const url = mix && /^https:\/\//.test(mix.artwork || '') ? mix.artwork : '';
    tile.disabled = !mix;
    tile.setAttribute('aria-label', mix ? `Play ${mix.name}` : '');
    tile.title = mix ? mix.name : '';
    tile.classList.toggle('awaiting-art', Boolean(mix && !url));
    if (tile.dataset.src !== url) {
      tile.dataset.src = url;
      tile.replaceChildren(...(url ? [Object.assign(document.createElement('img'), { src: url, alt: '', draggable: false })] : []));
    }
  });
  const hasMixes = Boolean(document.querySelector('.tile:not(:disabled)'));
  document.querySelector('.mixes').hidden = !hasMixes && !(active && state.issue);
  if (!hasTrack) {
    $('emptyTitle').textContent = 'Ready to play';
    $('emptyHint').textContent = hasMixes ? 'Pick a cover below.' : '';
  }

  $('status').textContent = active && state.issue ? state.issue : '';
}

window.music.onState(render);
render({ provider });
armIdle();


// Drag only from empty card surface, and only after a 4px move, so clicks never
// move the window. The player window is controlled by the global shortcut.
let dragPointer, dragFrom, coverWasDragged = false;
card.addEventListener('pointerdown', event => {
  const onCover = art.contains(event.target);
  if (event.button !== 0 || (!onCover && event.target.closest('button, .scrub, a, input'))) return;
  clearTimeout(revealTimer);
  coverWasDragged = false;
  dragPointer = event.pointerId;
  dragFrom = [event.screenX, event.screenY];
  (onCover ? art : card).setPointerCapture(event.pointerId);
});
card.addEventListener('pointermove', event => {
  if (event.pointerId !== dragPointer || event.buttons !== 1) return;
  if (!dragging && Math.hypot(event.screenX - dragFrom[0], event.screenY - dragFrom[1]) < 4) return;
  if (!dragging) { dragging = true; coverWasDragged = true; send('drag-start', {dx:event.screenX-dragFrom[0],dy:event.screenY-dragFrom[1]}); }
  send('drag-move');
});
function endDrag(event) {
  if (event.pointerId !== dragPointer) return;
  dragPointer = undefined;
  if (dragging) send('drag-stop');
  dragging = false;
}
card.addEventListener('dblclick', event => event.preventDefault());
card.addEventListener('pointerup', endDrag);
card.addEventListener('lostpointercapture', endDrag);








for (const corner of ['nw','ne','sw','se']) {
  const grip = document.createElement('div');
  grip.className = 'resize-grip ' + corner;
  grip.setAttribute('aria-hidden','true');
  document.body.append(grip);
  grip.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    grip.setPointerCapture(event.pointerId);
    dragging = true;
    wake();
    send('resize-start', {corner});
  });
  grip.addEventListener('pointermove', event => {
    if (grip.hasPointerCapture(event.pointerId)) send('resize-move');
  });
  grip.addEventListener('lostpointercapture', () => {
    dragging = false;
    send('resize-stop');
    armIdle();
  });
}
