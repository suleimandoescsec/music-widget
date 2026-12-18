function readPlayer(service, scanMixes) {
    const sc = service === 'soundcloud';
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim();
    const player = document.querySelector(sc ? '.playControls' : 'ytmusic-player-bar');
    const media = [...document.querySelectorAll('audio, video')];
    const active = media.find(item => !item.paused) || media.find(item => item.currentTime > 0) || media[0];
    const metadata = navigator.mediaSession?.metadata;
    const titleNode = player?.querySelector(sc ? '.playbackSoundBadge__titleLink' : '.title');
    const title = compact(metadata?.title || titleNode?.getAttribute('title') || titleNode?.textContent);
    const artist = compact(metadata?.artist || player?.querySelector(sc ? '.playbackSoundBadge__lightLink' : '.byline')?.textContent);
    const playback = player?.querySelector(sc ? '.playControl' : '#play-pause-button');
    const buttonLabel = playback?.getAttribute('aria-label') || playback?.title || '';
    const playing = active ? !active.paused && !active.ended : navigator.mediaSession?.playbackState === 'playing' || (sc && playback?.classList.contains('playing')) || /^pause\b/i.test(buttonLabel);
    const currentClock = player?.querySelector('.playbackTimeline__timePassed span[aria-hidden=true]')?.textContent;
    const durationClock = player?.querySelector('.playbackTimeline__duration span[aria-hidden=true]')?.textContent;
    const seconds = text => /[\d]+:[\d]+/.test(text || '') ? text.trim().split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : 0;
    const artworkNode = player?.querySelector(sc ? '.playbackSoundBadge__avatar [style*=background-image]' : 'img');
    const artwork = metadata?.artwork?.at(-1)?.src || artworkNode?.getAttribute('src') || artworkNode?.style.backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1] || '';
    const mixes = [];
    for (const link of scanMixes ? document.querySelectorAll('a[href]') : []) {
      if (sc && !/^(?:https:\/\/soundcloud\.com)?\/discover\/sets\//i.test(link.getAttribute('href') || '')) continue;
      let url;
      try { url = new URL(link.href); } catch { continue; }
      if (url.origin !== location.origin) continue;
      const list = url.searchParams.get('list') || '';
      const name = [link.getAttribute('title'), link.textContent, link.getAttribute('aria-label')].map(compact).find(Boolean);
      if (!name || name.length > 90) continue;
      const fingerprint = decodeURIComponent(url.pathname).toLowerCase();
      const soundcloudMix = /^\/discover\/sets\/(weekly(?:-wave)?|daily-drops|daily|new-for-you|the-upload|upload|picks-for-you|mixed-for-you|your-playback|your-moods)(?::|\/|$)/.test(fingerprint)
        || (fingerprint.startsWith('/discover/sets/') && /^(weekly wave|daily drops|mixed for\b|made for\b)/i.test(name));
      if (!sc || !soundcloudMix) continue; // YouTube uses Home shelves, see playShelf
      const href = url.origin + url.pathname;
      if (mixes.some(mix => mix.url === href || mix.name === name)) continue;
      const card = link.closest('li, article, .mixedSelection, .playableTile') || link.parentElement?.parentElement;
      const art = card?.querySelector('img, [style*="background-image"]');
      const thumbnail = art?.currentSrc || art?.src || art?.style?.backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1] || '';
      mixes.push({ name, url: href, artwork: thumbnail.startsWith('https://') ? thumbnail : '' });
    }
    if (sc && mixes.length) {
      const rank = item => /new-for-you|daily/i.test(item.url) ? 0 : /weekly/i.test(item.url) ? 1 : /your-playback/i.test(item.url) ? 2 : 3;
      mixes.sort((a,b) => Number(!a.artwork) - Number(!b.artwork) || rank(a) - rank(b));
    }
    return {
      title, artist, artwork, playing: Boolean(playing),
      position: active?.currentTime || seconds(currentClock),
      duration: Number.isFinite(active?.duration) ? active.duration : seconds(durationClock),
      mixes: mixes.slice(0, 3),
      initialPage: sc ? location.pathname === '/discover' || location.pathname === '/' : location.pathname === '/',
    };
}


async function playShelf(name) {
  const norm = value => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const heading = () => [...document.querySelectorAll(
    'ytmusic-carousel-shelf-basic-header-renderer .title, ytmusic-shelf-renderer h2, ytmusic-shelf-renderer .title'
  )].find(node => norm(node.textContent) === norm(name));
  const shelfFor = title => title?.closest('ytmusic-carousel-shelf-renderer, ytmusic-shelf-renderer');
  if (location.pathname !== '/') {
    const home = document.querySelector('ytmusic-guide-entry-renderer a[href="/"], ytmusic-pivot-bar-item-renderer[tab-id="FEmusic_home"] a');
    if (!home) return 'Open YouTube Music Home in the player first.';
    home.click();
  }
  let shelf;
  for (let i = 0; i < 40 && !(shelf = shelfFor(heading())); i++) {
    if (i > 5 && i % 4 === 0) {
      const scrollArea = document.querySelector('#layout') || document.scrollingElement;
      scrollArea?.scrollBy(0, 640);
      window.scrollBy(0, 640);
    }
    await wait(220);
  }
  if (!shelf) return '“' + name + '” is unavailable on this Home page. Check that you are signed in.';
  shelf.scrollIntoView({block:'center'});
  const actions = () => ({
    all: [...shelf.querySelectorAll('button, a')].find(node =>
      [node.getAttribute('aria-label'), node.textContent].some(value => norm(value) === 'play all')),
    track: [...shelf.querySelectorAll('a[href]')].find(node => {
      const url = new URL(node.href, location.href);
      return url.origin === location.origin && url.pathname === '/watch' && url.searchParams.has('v');
    }),
    play: shelf.querySelector('ytmusic-play-button-renderer button, ytmusic-play-button-renderer, button[aria-label^="Play "]'),
  });
  let action;
  for (let i = 0; i < 12; i++) {
    const {all, track, play} = actions();
    action = all || track || play;
    if (action) break;
    await wait(150);
  }
  if (!action) return 'No playable item in “' + name + '”.';

  const previous = navigator.mediaSession?.metadata?.title || '';
  const media = () => [...document.querySelectorAll('video,audio')].find(item => item.currentSrc);
  const previousSource = media()?.currentSrc;
  action.click();
  let attempted = false;
  for (let i = 0; i < 32; i++) {
    await wait(210);
    const item = media();
    const changed = item && (item.currentSrc !== previousSource ||
      (navigator.mediaSession?.metadata?.title || '') !== previous);
    if (changed && !item.paused && item.currentTime > 0) return '';
    if (changed && item.paused && !attempted) {
      attempted = true;
      if (await item.play().then(() => true, () => false)) return '';
      const toggle = document.querySelector('ytmusic-player-bar #play-pause-button');
      if (norm(toggle?.getAttribute('aria-label') || toggle?.title) === 'play') toggle.click();
    }
  }
  return 'YouTube Music did not confirm playback. Open the player to check the selected item.';
}
function control(service, command) {
  const media = [...document.querySelectorAll('audio,video')];
  const active = media.find(item => !item.paused) || media.find(item => item.currentTime > 0) || media[0];
  if (command.type === 'seek' && active && Number.isFinite(command.position)) active.currentTime = command.position;
  if (command.type === 'volume' && active && Number.isFinite(command.volume)) active.volume = Math.min(1, Math.max(0, command.volume));
  const selectors = service === 'soundcloud' ?
    { previous: '.playControls .skipControl__previous, .playControls__prev', toggle: '.playControls .playControl', next: '.playControls .skipControl__next, .playControls__next' } :
    { previous: 'ytmusic-player-bar .previous-button', toggle: 'ytmusic-player-bar #play-pause-button', next: 'ytmusic-player-bar .next-button' };
  if (selectors[command.type]) document.querySelector(selectors[command.type])?.click();
}

async function playSoundCloudMix() {
  for (let attempt=0; attempt<30; attempt++) {
    const button = document.querySelector('.soundTitle__playButton button, .playButtonContainer button, .sc-button-play.playButton');
    if (button) {
      if (!button.classList.contains('playing') && !/^pause/i.test(button.getAttribute('aria-label') || button.title || '')) button.click();
      return '';
    }
    await new Promise(resolve => setTimeout(resolve,150));
  }
  return 'SoundCloud did not expose a play button for this mix.';
}
async function startYouTubeTrack() {
  for (let attempt = 0; attempt < 28; attempt++) {
    const media = [...document.querySelectorAll('video,audio')].find(item => item.currentSrc);
    if (media && !media.paused && media.currentTime > 0) return '';
    if (media && media.paused && media.readyState >= 2) {
      try { await media.play(); return ''; } catch {}
    }
    await new Promise(resolve => setTimeout(resolve,180));
  }
  return 'YouTube Music did not start playback. Try this tile again.';
}
module.exports = { readPlayer, playShelf, control, playSoundCloudMix, startYouTubeTrack };
