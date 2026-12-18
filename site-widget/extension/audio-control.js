(() => {
  if (document.getElementById('site-widget-audio')) return;
  const mount = document.createElement('div');
  mount.id = 'site-widget-audio';
  mount.style.cssText = 'all:initial;position:fixed;right:12px;top:12px;z-index:2147483647;';
  const root = mount.attachShadow({mode:'open'});
  const style = document.createElement('style');
  style.textContent = '.audio{display:flex;align-items:center;gap:8px;padding:4px 8px;background:#171b26;color:#eff3ff;border:1px solid #586078;border-radius:10px;box-shadow:0 3px 12px #0007;font:600 12px system-ui}button{font:inherit;color:inherit;background:transparent;border:0;padding:6px 3px;cursor:pointer}input{width:105px;margin:0;accent-color:#adcaff;cursor:pointer;touch-action:none}output{min-width:35px;text-align:right;font-variant-numeric:tabular-nums}[hidden]{display:none!important}';
  const panel = document.createElement('div');
  panel.className = 'audio';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.textContent = 'Volume';
  toggle.setAttribute('aria-expanded','false');
  const slider = document.createElement('input');
  Object.assign(slider,{type:'range',min:'0',max:'100',step:'1',value:'100',hidden:true});
  slider.setAttribute('aria-label','Widget volume');
  const readout = document.createElement('output');
  readout.hidden = true;
  panel.append(toggle,slider,readout);
  root.append(style,panel);
  document.documentElement.append(mount);

  let level;
  let pointer;
  let bounds;
  let dragMedia;
  const media = () => document.querySelectorAll('audio, video');

  function apply(element) {
    if (level != null) element.volume = (level / 100) ** 2;
  }

  function display(value) {
    slider.value = String(value);
    readout.textContent = value + '%';
    slider.setAttribute('aria-valuetext',readout.textContent);
  }

  function setLevel(value) {
    level = value;
    display(value);
    (dragMedia || media()).forEach(apply);
  }

  function show(open) {
    slider.hidden = readout.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
    if (!open) return;
    const items = [...media()];
    const current = items.find(item => !item.paused) || items[0];
    display(level ?? (current ? Math.round(Math.sqrt(current.volume) * 100) : 100));
    slider.focus({preventScroll:true});
  }

  function drag(event) {
    const position = (event.clientX - bounds.left) / bounds.width;
    setLevel(Math.round(Math.max(0,Math.min(1,position)) * 100));
  }

  toggle.addEventListener('click',() => show(slider.hidden));
  slider.addEventListener('input',() => setLevel(Number(slider.value)));
  slider.addEventListener('pointerdown',event => {
    if (event.button !== 0) return;
    event.preventDefault();
    pointer = event.pointerId;
    bounds = slider.getBoundingClientRect();
    dragMedia = new Set(media());
    slider.setPointerCapture(pointer);
    drag(event);
  });
  slider.addEventListener('pointermove',event => { if (pointer === event.pointerId) drag(event); });
  slider.addEventListener('pointerup',event => { if (pointer === event.pointerId) drag(event); });
  slider.addEventListener('lostpointercapture',() => {
    pointer = undefined;
    dragMedia = undefined;
  });
  root.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !slider.hidden) { show(false); toggle.focus(); }
  });
  for (const name of ['play','loadedmetadata']) {
    document.addEventListener(name,({target}) => {
      if (target instanceof HTMLMediaElement) {
        dragMedia?.add(target);
        apply(target);
      }
    },true);
  }
})();
