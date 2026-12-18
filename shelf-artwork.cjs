async function readShelfArtwork(names, mayScroll) {
  if (location.pathname !== '/') return [];
  const normalize = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const findImages = () => names.map(name => {
    const titles = document.querySelectorAll(
      'ytmusic-carousel-shelf-basic-header-renderer .title, ytmusic-shelf-renderer h2, ytmusic-shelf-renderer .title'
    );
    const title = [...titles].find(node => normalize(node.textContent) === normalize(name));
    const shelf = title?.closest('ytmusic-carousel-shelf-renderer, ytmusic-shelf-renderer');
    const images = [...(shelf?.querySelectorAll('ytmusic-responsive-list-item-renderer img, ytmusic-two-row-item-renderer img, #items img') || [])];
    const image = images.find(node => node.closest('ytmusic-thumbnail-renderer') && (node.currentSrc || node.src).startsWith('https://')) ||
      images.find(node => (node.currentSrc || node.src).startsWith('https://'));
    const playable = [...(shelf?.querySelectorAll('a[href]') || [])].find(link => {
      const url = new URL(link.href, location.href);
      return url.origin === location.origin && url.pathname === '/watch' && url.searchParams.has('v');
    });
    return {name, artwork:image?.currentSrc || image?.src || '', playUrl:playable?.href || ''};
  });
  let results = findImages();
  if (!mayScroll || results.every(item => item.artwork && item.playUrl)) return results;
  const candidates = [document.querySelector('#layout'), document.querySelector('ytmusic-browse-response'), document.scrollingElement];
  const scrollArea = candidates.find(node => node && node.scrollHeight > node.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(node).overflowY)) || document.scrollingElement;
  if (!scrollArea) return results;
  const original = scrollArea.scrollTop;
  const token = globalThis.widgetArtScan = (globalThis.widgetArtScan || 0) + 1;
  const found = new Map(results.filter(item=>item.artwork || item.playUrl).map(item=>[item.name,item]));
  try {
    for (let attempt=0; attempt<38 && [...found.values()].filter(item=>item.artwork && item.playUrl).length<names.length && location.pathname==='/' && globalThis.widgetArtScan===token; attempt++) {
      const step = Math.max(540, scrollArea.clientHeight * .98);
      scrollArea.scrollBy(0, step);
      const layout = document.querySelector('#layout');
      if (layout && layout !== scrollArea) layout.scrollBy(0, step);
      if (scrollArea !== document.scrollingElement) window.scrollBy(0, step);
      await new Promise(resolve => setTimeout(resolve,180));
      for (const item of findImages()) {
        const previous = found.get(item.name);
        if (item.artwork || item.playUrl) found.set(item.name, {
          name:item.name, artwork:previous?.artwork || item.artwork, playUrl:previous?.playUrl || item.playUrl,
        });
      }
    }
  } finally {
    if (location.pathname === '/' && globalThis.widgetArtScan===token) scrollArea.scrollTop = original;
  }
  return names.map(name => found.get(name) || {name,artwork:''});
}
module.exports = {readShelfArtwork};
