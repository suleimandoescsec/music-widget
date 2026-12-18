const host = 'me.suleimanalnsour.site_widget';
const menu = 'float-page';
const linkMenu = 'float-link';
const services = {
  spotify: 'https://open.spotify.com/',
  apple: 'https://music.apple.com/',
  youtubeMusic: 'https://music.youtube.com/',
  soundcloud: 'https://soundcloud.com/discover',
  anghami: 'https://play.anghami.com/',
  youtube: 'https://www.youtube.com/',
};

function eligible(value) {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
}

async function ready(tabId) {
  if ((await chrome.tabs.get(tabId)).status === 'complete') return;
  await new Promise((resolve, reject) => {
    function cleanup() {
      clearTimeout(timeout);
      chrome.tabs.onUpdated.removeListener(updated);
      chrome.tabs.onRemoved.removeListener(removed);
    }
    function updated(id, change) {
      if (id === tabId && change.status === 'complete') { cleanup(); resolve(); }
    }
    function removed(id) {
      if (id === tabId) { cleanup(); reject(new Error('The widget window was closed.')); }
    }
    const timeout = setTimeout(() => { cleanup(); reject(new Error('The widget window did not load.')); }, 4000);
    chrome.tabs.onUpdated.addListener(updated);
    chrome.tabs.onRemoved.addListener(removed);
    chrome.tabs.get(tabId).then(tab => updated(tabId, tab), () => removed(tabId));
  });
}

function addAudioControl(tabId) {
  return chrome.scripting.executeScript({target:{tabId},files:['audio-control.js']}).catch(() => {});
}

async function trackWidget(id) {
  const {widgets = []} = await chrome.storage.session.get('widgets');
  await chrome.storage.session.set({widgets:[...new Set([...widgets,id])]});
}

function markTab(title) {
  const original = document.title;
  document.title = title;
  setTimeout(() => { if (document.title === title) document.title = original; }, 4500);
  return original;
}

function restoreTab(title, original) {
  if (document.title === title) document.title = original;
}

async function moveIntoWidget(tabId, token, bounds) {
  const target = {tabId};
  const title = 'Site Widget ' + token;
  const marked = await chrome.scripting.executeScript({target,func:markTab,args:[title]}).catch(() => []);
  if (!marked.length) return null;
  try {
    const popup = await chrome.windows.create({tabId,type:'popup',...bounds}).catch(() => null);
    if (!popup) return null;
    const result = await chrome.runtime.sendNativeMessage(host,{action:'pin',token});
    if (!result?.ok) throw new Error('The tab moved to a separate window, but Windows could not pin it.');
    await trackWidget(popup.id);
    void addAudioControl(tabId);
    return {ok:true};
  } finally {
    await chrome.scripting.executeScript({target,func:restoreTab,args:[title,marked[0].result]}).catch(() => {});
  }
}

async function openWidget({url, tabId}) {
  if (!eligible(url)) throw new Error('Choose a website with an HTTP or HTTPS address.');
  try { await chrome.runtime.sendNativeMessage(host, {action:'ping'}); }
  catch { throw new Error('Install the Site Widget Windows companion first.'); }

  const token = crypto.randomUUID().replaceAll('-', '');
  const saved = (await chrome.storage.local.get('bounds')).bounds ?? {};
  const bounds = {width: saved.width ?? 460, height: saved.height ?? 660};
  if (Number.isInteger(saved.left) && Number.isInteger(saved.top)) {
    bounds.left = saved.left;
    bounds.top = saved.top;
  }
  if (tabId != null) {
    const moved = await moveIntoWidget(tabId, token, bounds);
    if (moved) return moved;
  }
  const marker = chrome.runtime.getURL('pin.html#' + token);
  const widget = await chrome.windows.create({url:marker, type:'popup', ...bounds});
  let markerId;
  try {
    [ {id:markerId} ] = await chrome.tabs.query({windowId:widget.id});
    await ready(markerId);
    const result = await chrome.runtime.sendNativeMessage(host, {action:'pin',token});
    if (!result?.ok) throw new Error('Windows could not pin the widget.');
    await trackWidget(widget.id);
    await chrome.tabs.update(markerId,{url});
    return {ok:true};
  } catch (error) {
    const markerTab = markerId == null ? null : await chrome.tabs.get(markerId).catch(() => null);
    const tabs = await chrome.tabs.query({windowId:widget.id}).catch(() => []);
    if (markerTab && tabs.length === 1 && (markerTab.url || markerTab.pendingUrl) === marker) {
      await chrome.windows.remove(widget.id).catch(() => {});
    }
    throw error;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({id:menu,title:'Open page as desktop widget',contexts:['page','video','audio','image','selection'],documentUrlPatterns:['http://*/*','https://*/*']});
    chrome.contextMenus.create({id:linkMenu,title:'Open link as desktop widget',contexts:['link'],targetUrlPatterns:['http://*/*','https://*/*']});
  });
});

async function report(error) {
  await chrome.storage.session.set({error:error.message});
  await chrome.action.setBadgeText({text:'!'});
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== menu && info.menuItemId !== linkMenu) return;
  const args = info.menuItemId === menu ? {url:info.pageUrl,tabId:tab?.id} : {url:info.linkUrl};
  void openWidget(args).catch(report);
});

chrome.tabs.onUpdated.addListener(async (id, change, tab) => {
  if (change.status !== 'complete' || !eligible(tab.url)) return;
  const {widgets = []} = await chrome.storage.session.get('widgets');
  if (widgets.includes(tab.windowId)) void addAudioControl(id);
});

chrome.windows.onBoundsChanged.addListener(async window => {
  const {widgets = []} = await chrome.storage.session.get('widgets');
  if (!widgets.includes(window.id) || window.state !== 'normal') return;
  const {left,top,width,height} = window;
  await chrome.storage.local.set({bounds:{left,top,width,height}});
});

chrome.windows.onRemoved.addListener(async id => {
  const {widgets = []} = await chrome.storage.session.get('widgets');
  if (widgets.includes(id)) await chrome.storage.session.set({widgets:widgets.filter(value => value !== id)});
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.url !== chrome.runtime.getURL('popup.html')) return;
  const operation = async () => {
    if (message.action === 'status') return chrome.runtime.sendNativeMessage(host,{action:'ping'});
    if (message.action === 'current') {
      const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
      return openWidget({url:tab?.url,tabId:tab?.id});
    }
    if (message.action === 'service' && Object.hasOwn(services,message.service)) return openWidget({url:services[message.service]});
    throw new Error('Unknown action.');
  };
  operation().then(reply,error => reply({ok:false,error:error.message}));
  return true;
});
