const { app, BrowserWindow, ipcMain, screen, globalShortcut } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { readShelfArtwork } = require('./shelf-artwork.cjs');
const { readPlayer, playShelf, control, playSoundCloudMix, startYouTubeTrack } = require('./music-site.cjs');

if (!app.requestSingleInstanceLock()) app.exit(0);
const homes = { soundcloud:'https://soundcloud.com/discover', youtube:'https://music.youtube.com/' };
const shelves = ['Song mixes', 'Listen again', 'Your daily discover'];
const players = new Map();
const mixes = new Map();
const lastMixScan = new Map();
const userMuted = new Set();
const volumeByService = new Map();
let audioOwner;
let widget, timer, saveTimer, polling = false, quitting = false, provider = 'soundcloud', issue = '';

function run(window, fn, args, gesture = false) {
  return window.webContents.executeJavaScriptInIsolatedWorld(1001,
    [{code: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')'}], gesture);
}
function allowed(window, service) {
  return window && !window.webContents.isLoading() && URL.canParse(window.webContents.getURL()) &&
    new URL(window.webContents.getURL()).origin === new URL(homes[service]).origin;
}
function applyAudioGate() {
  for (const [service, window] of players) {
    if (!window.isDestroyed()) window.webContents.audioMuted = userMuted.has(service) || Boolean(audioOwner && audioOwner !== service);
  }
}
function pausePlayer(service, window) {
  if (!allowed(window, service)) return;
  void run(window, service => {
    const active = [...document.querySelectorAll('audio,video')].filter(media => !media.paused);
    if (active.length) {
      active.forEach(media => media.pause());
      return;
    }
    if (service === 'soundcloud') {
      const toggle = document.querySelector('.playControls .playControl');
      if (toggle?.classList.contains('playing') || /^pause/i.test(toggle?.getAttribute('aria-label') || toggle?.title || '')) toggle.click();
    }
  }, [service]).catch(() => {});
}
function claimAudio(service) {
  if (audioOwner === service) return;
  audioOwner = service;
  applyAudioGate();
  for (const [otherService, other] of players) {
    if (otherService !== service && !other.isDestroyed()) pausePlayer(otherService, other);
  }
}
function player(service) {
  if (players.has(service)) return players.get(service);
  const window = new BrowserWindow({
    width: 1020, height: 710, show: false, fullscreenable: false, autoHideMenuBar: true,
    webPreferences: {partition:'persist:music-'+service, sandbox:true, contextIsolation:true, backgroundThrottling:false},
  });
  window.on('enter-html-full-screen', () => window.setFullScreen(false));
  window.on('close', event => {
    if (!quitting) { event.preventDefault(); window.hide(); }
  });
  window.webContents.setWindowOpenHandler(({url}) => {
    if (URL.canParse(url) && ['https://accounts.google.com','https://soundcloud.com','https://music.youtube.com'].includes(new URL(url).origin)) {
      return {action:'allow', overrideBrowserWindowOptions:{width:580,height:690}};
    }
    return {action:'deny'};
  });
  players.set(service, window);
  applyAudioGate();
  window.webContents.on('media-started-playing', () => {
    if (volumeByService.has(service) && allowed(window, service)) {
      void run(window, control, [service, {type:'volume', volume:volumeByService.get(service)}]).catch(() => {});
    }
    if (!audioOwner || (window.isVisible() && provider === service)) claimAudio(service);
    else if (audioOwner !== service) pausePlayer(service, window);
    void update();
  });
  window.initialLoad = window.loadURL(homes[service]).catch(() => {});
  return window;
}
async function update() {
  if (polling || !widget || widget.isDestroyed()) return;
  polling = true;
  const service = provider;
  const window = players.get(service);
  try {
    const ready = allowed(window, service);
    const scanMixes = ready && service === 'soundcloud' && ['/','/discover'].includes(new URL(window.webContents.getURL()).pathname) && Date.now() - (lastMixScan.get(service) || 0) > 5000;
    const state = ready ? await run(window, readPlayer, [service, scanMixes]) : {};
    if (scanMixes) lastMixScan.set(service, Date.now());
    if (state.mixes?.length) mixes.set(service,state.mixes);
    if (ready && service === 'youtube' && new URL(window.webContents.getURL()).pathname === '/') scanArtwork(window);
    const options = service === 'youtube' ? shelves.map(name => shelfArt.find(item => item.name === name) || {name}) : mixes.get(service) || [];
    if (service === provider && !widget.isDestroyed()) widget.webContents.send('state', {
      ...state, provider:service, mixes:options, issue, muted:userMuted.has(service), open:Boolean(window), background:Boolean(state.title && !window?.isVisible()),
    });
  } catch {} finally { polling = false; }
}
let dragOrigin, resizeOrigin, expandedBounds;
let shelfArt = [];
const shelfCachePath = () => path.join(app.getPath('userData'),'youtube-shelf-art.json');
let artworkTask, mixBusy = false;
let artworkScannedAt = 0;
function mergeShelf(name, results) {
  const fresh = results.find(item => item.name === name);
  const saved = shelfArt.find(item => item.name === name);
  return {name, artwork:fresh?.artwork || saved?.artwork || '', playUrl:fresh?.playUrl || saved?.playUrl || ''};
}
function scanArtwork(window) {
  if (mixBusy || artworkTask || Date.now() - artworkScannedAt < 12000) return;
  if (shelfArt.filter(item => item.artwork && item.playUrl).length === shelves.length && Date.now() - artworkScannedAt < 300000) return;
  artworkScannedAt = Date.now();
  artworkTask = run(window, readShelfArtwork, [shelves,!window.isVisible()]).then(results => {
    if (results.length) {
      shelfArt = shelves.map(name => mergeShelf(name, results));
      try { fs.writeFileSync(shelfCachePath(), JSON.stringify(shelfArt)); } catch {}
    }
  }).catch(() => {}).finally(() => { artworkTask = undefined; });
}
function setCompact(enabled) {
  if (enabled && !expandedBounds) {
    expandedBounds = widget.getBounds();
    const width = Math.min(320, expandedBounds.width);
    const height = 235;
    widget.setMinimumSize(230,160);
    widget.setBounds({x:expandedBounds.x+expandedBounds.width-width,y:expandedBounds.y+expandedBounds.height-height,width,height});
  } else if (!enabled && expandedBounds) {
    const actual = widget.getBounds();
    const bounds = {...expandedBounds, x:actual.x+actual.width-expandedBounds.width, y:actual.y+actual.height-expandedBounds.height};
    const area = screen.getDisplayMatching(actual).workArea;
    bounds.x = Math.max(area.x, Math.min(bounds.x, area.x+area.width-bounds.width));
    bounds.y = Math.max(area.y, Math.min(bounds.y, area.y+area.height-bounds.height));
    expandedBounds = undefined;
    widget.setResizable(true);
    widget.setMinimumSize(285,365);
    widget.setBounds(bounds);
  }
}
async function command(message) {
  if (message.type === 'compact') {
    if (!resizeOrigin) setCompact(message.enabled === true);
    return;
  }
  if (message.type === 'resize-start' && ['nw','ne','sw','se'].includes(message.corner)) {
    if (expandedBounds) setCompact(false);
    resizeOrigin = {bounds:widget.getBounds(), cursor:screen.getCursorScreenPoint(), corner:message.corner};
    return;
  }
  if (message.type === 'resize-move' && resizeOrigin) {
    const {bounds, cursor, corner} = resizeOrigin;
    const point = screen.getCursorScreenPoint();
    const west = corner.endsWith('w'), north = corner.startsWith('n');
    const width = Math.max(285, Math.min(620, bounds.width + (point.x-cursor.x)*(west ? -1 : 1)));
    const height = Math.max(365, Math.min(640, bounds.height + (point.y-cursor.y)*(north ? -1 : 1)));
    widget.setBounds({width,height,x:west ? bounds.x+bounds.width-width : bounds.x,y:north ? bounds.y+bounds.height-height : bounds.y});
    return;
  }
  if (message.type === 'resize-stop') { resizeOrigin = undefined; return; }
  if (message.type === 'drag-start') {
    const point = screen.getCursorScreenPoint();
    dragOrigin = {position:widget.getPosition(),cursor:{
      x:point.x-(Number.isFinite(message.dx) ? message.dx : 0),
      y:point.y-(Number.isFinite(message.dy) ? message.dy : 0),
    }};
    return;
  }
  if (message.type === 'drag-move' && dragOrigin) {
    const cursor = screen.getCursorScreenPoint();
    widget.setPosition(dragOrigin.position[0] + cursor.x - dragOrigin.cursor.x, dragOrigin.position[1] + cursor.y - dragOrigin.cursor.y);
    return;
  }
  if (message.type === 'drag-stop') { dragOrigin = undefined; return; }
  if (message.type === 'close') return widget.close();
  if (message.type === 'minimize') return widget.minimize();
  if (message.type === 'select') {
    if (Object.hasOwn(homes,message.provider)) { provider = message.provider; issue = ''; player(provider); void update(); }
    return;
  }
  const service = provider;
  const window = player(service);
  if (message.type === 'open') { window.show(); window.focus(); return; }
  if (message.type === 'background') { window.hide(); return; }
  if (message.type === 'mute') { if (!userMuted.delete(service)) userMuted.add(service); applyAudioGate(); void update(); return; }
  if (message.type === 'volume') {
    if (!Number.isFinite(message.volume)) return;
    volumeByService.set(service, Math.max(0, Math.min(1, message.volume)));
    if (message.volume > 0 && userMuted.delete(service)) applyAudioGate();
    if (allowed(window, service)) await run(window,control,[service,message],true);
    void update();
    return;
  }
  await window.initialLoad;
  if (window.webContents.isLoading()) await Promise.race([
    new Promise(resolve => window.webContents.once('did-stop-loading',resolve)),
    new Promise(resolve => setTimeout(resolve,5000)),
  ]);
  if (!allowed(window, service)) return;
  if (message.type === 'mix' && service === 'youtube' && shelves[message.index]) {
    issue = 'Opening ' + shelves[message.index] + '…';
    if (mixBusy) return;
    mixBusy = true;
    claimAudio(service);
    let result;
    try {
      const name = shelves[message.index];
      try {
        result = await run(window, name => {
          globalThis.widgetArtScan = (globalThis.widgetArtScan || 0) + 1;
          return name;
        }, [name]).then(() => run(window, playShelf, [name], true));
      } catch {
        result = 'The shelf changed while loading.';
      }
      const target = shelfArt.find(item => item.name === name)?.playUrl;
      if (result && URL.canParse(target) && new URL(target).origin === new URL(homes.youtube).origin &&
          new URL(target).pathname === '/watch' && new URL(target).searchParams.has('v')) {
        try {
          if (window.webContents.getURL() !== target) await window.loadURL(target);
          result = await run(window, startYouTubeTrack, [], true);
        } catch {
          if (allowed(window, service)) result = await run(window, startYouTubeTrack, [], true).catch(() => result);
        }
      }
    } finally { mixBusy = false; }
    if (provider === service) issue = result || '';
    if (!result) {
      const name = shelves[message.index];
      if (!shelfArt.some(item => item.name === name && item.artwork)) {
        const track = await run(window, readPlayer, [service,false]);
        if (track.artwork?.startsWith('https://')) {
          shelfArt = [...shelfArt.filter(item => item.name !== name), {name,artwork:track.artwork}];
          try { fs.writeFileSync(shelfCachePath(), JSON.stringify(shelfArt)); } catch {}
        }
      }
    }
  } else if (message.type === 'mix') {
    const mix = mixes.get(service)?.[message.index];
    if (mix && new URL(mix.url).origin === new URL(homes[service]).origin) {
      claimAudio(service);
      await window.loadURL(mix.url);
      if (provider === service) issue = (await run(window, playSoundCloudMix, [], true)) || '';
    }
  } else if (['toggle','previous','next','seek'].includes(message.type)) {
    if (['toggle','previous','next'].includes(message.type)) claimAudio(service);

    await run(window,control,[service,message],true);
    void update();
  }
}
app.whenReady().then(() => {
  try { const cached = JSON.parse(fs.readFileSync(shelfCachePath(),'utf8')); if (Array.isArray(cached)) shelfArt = cached; } catch {}

  const { workArea } = screen.getPrimaryDisplay();
  const width = 340, height = 380;
  const boundsFile = path.join(app.getPath('userData'), 'widget-bounds.json');
  let bounds = {width,height,x:workArea.x+workArea.width-width-18,y:workArea.y+workArea.height-height-18};
  try {
    const saved = JSON.parse(fs.readFileSync(boundsFile, 'utf8'));
    if (['x','y','width','height'].every(key => Number.isInteger(saved[key]))) {
      const area = screen.getDisplayMatching(saved).workArea;
      bounds.width = Math.min(620, Math.max(285, saved.width), area.width);
      bounds.height = Math.min(640, Math.max(365, saved.height === 449 ? height : saved.height), area.height);
      bounds.x = Math.max(area.x, Math.min(saved.x, area.x + area.width - bounds.width));
      bounds.y = Math.max(area.y, Math.min(saved.y, area.y + area.height - bounds.height));
    }
  } catch {}
  widget = new BrowserWindow({
    ...bounds, minWidth:285, minHeight:365, maxWidth:620, maxHeight:640,
    frame:false,transparent:true,resizable:true,alwaysOnTop:true,title:'Music Widget',
    backgroundColor:'#00000000',hasShadow:false,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true},
  });
  widget.setAlwaysOnTop(true, 'screen-saver');
  widget.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  widget.webContents.on('will-navigate',event => event.preventDefault());
  widget.loadFile(path.join(__dirname,'ui','index.html'));
  const saveBounds = () => {
    if (expandedBounds) return;
    try { fs.writeFileSync(boundsFile, JSON.stringify(widget.getNormalBounds())); } catch {}
  };
  const queueBounds = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveBounds, 200);
  };
  widget.on('move', queueBounds);
  widget.on('resize', queueBounds);
  widget.on('close', saveBounds);
  widget.on('closed', () => { widget = undefined; quitting = true; app.quit(); });
  const poll = async () => {
    await update();
    if (!quitting) timer = setTimeout(poll, players.has(provider) && widget.isVisible() && !expandedBounds ? 550 : 1800);
  };
  player(provider);
  void poll();
  globalShortcut.register('Control+Alt+S', () => {
    const window = player(provider);
    if (window.isVisible()) window.hide();
    else { window.show(); window.focus(); }
  });
  if (!globalShortcut.register('Control+Alt+A', () => {
    if (quitting || !widget || widget.isDestroyed()) return;
    if (widget.isVisible() && !widget.isMinimized()) {
      widget.hide();
    } else {
      if (widget.isMinimized()) widget.restore();
      widget.showInactive();
      widget.setAlwaysOnTop(true, 'screen-saver');
      widget.moveTop();
    }
  })) issue = 'Ctrl+Alt+A is already assigned to another app.';
});
ipcMain.on('command',(event,message) => {
  if (event.sender === widget?.webContents && typeof message?.type === 'string')
    command(message).catch(() => { issue = 'The player did not respond.'; });
});
app.on('second-instance',() => { if (!quitting && widget && !widget.isDestroyed()) { widget.show(); widget.focus(); } });
app.on('before-quit',() => {
  quitting = true;
  clearInterval(timer);
  globalShortcut.unregisterAll();
  for (const window of players.values()) if (!window.isDestroyed()) window.destroy();
});
