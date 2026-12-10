(() => {
  'use strict';

  let pinkHue = 330;
  const OFFGREY_BOOST = 2;
  const OFFGREY_LIMIT = 0.2;
  const CHUNK_SIZE = 400;
  const HIGHLIGHT = 'rgba(150, 90, 235, 0.35)';

  const COLOR_PROPS = [
    'color', 'background-color',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
    'outline-color', 'text-decoration-color', 'column-rule-color', 'caret-color',
    'fill', 'stroke',
    'background-image', 'box-shadow', 'text-shadow',
  ];

  const SKIP = new Set([
    'img', 'picture', 'video', 'canvas', 'iframe', 'object', 'embed', 'image',
    'script', 'style', 'noscript', 'template', 'head', 'meta', 'link', 'title', 'br',
  ]);

  const COLOR_FN_RE = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/gi;
  const RGB_PARTS_RE = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i;

  const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const rgbaCache = new Map();

  function toRgba(color) {
    const m = color.match(RGB_PARTS_RE);
    if (m) {
      const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return [+m[1], +m[2], +m[3], a];
    }
    if (rgbaCache.has(color)) return rgbaCache.get(color);
    let result = null;
    if (CSS.supports('color', color)) {
      ctx.globalCompositeOperation = 'copy';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      result = [r, g, b, Math.round((a / 255) * 1000) / 1000];
    }
    rgbaCache.set(color, result);
    return result;
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    let h = 0, s = 0;
    if (d !== 0) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r, g, b;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [r, g, b].map(v => Math.round((v + m) * 255));
  }

  function pinkify(value) {
    return value.replace(COLOR_FN_RE, match => {
      const rgba = toRgba(match);
      if (!rgba) return match;
      const [r, g, b, a] = rgba;
      if (a === 0) return match;
      if (r === g && g === b) return match;
      let [h, s, l] = rgbToHsl(r, g, b);
      if (Math.abs(h - pinkHue) < 1) return match;
      if (s < OFFGREY_LIMIT) s = Math.min(OFFGREY_LIMIT, s * OFFGREY_BOOST);
      const [nr, ng, nb] = hslToRgb(pinkHue, s, l);
      return a === 1 ? `rgb(${nr}, ${ng}, ${nb})` : `rgba(${nr}, ${ng}, ${nb}, ${a})`;
    });
  }

  const touched = new Map();
  let running = false;
  let observer = null;

  function undo(el) {
    const saved = touched.get(el);
    if (!saved) return;
    for (const [prop, { value, priority, ours }] of saved) {
      if (el.style.getPropertyValue(prop) === ours) {
        if (value) el.style.setProperty(prop, value, priority);
        else el.style.removeProperty(prop);
      }
    }
    touched.delete(el);
  }

  const PSEUDOS = ['::before', '::after'];
  const pseudoRules = new Map();
  const pseudoEls = new Set();
  let nextId = 1;
  let styleEl = null;

  function writeStyle() {
    if (!styleEl) return;
    const highlight = ['::selection', '::search-text', '::target-text']
      .map(sel => `${sel} { background-color: ${HIGHLIGHT} !important; }`);
    const freeze = '[data-pinkify-freeze]::before, [data-pinkify-freeze]::after { transition: none !important; }';
    styleEl.textContent = [...highlight, freeze, ...pseudoRules.values()].join('\n');
  }

  const VISIBLE_IF = {
    'border-top-color': ['border-top-style', 'border-top-width'],
    'border-right-color': ['border-right-style', 'border-right-width'],
    'border-bottom-color': ['border-bottom-style', 'border-bottom-width'],
    'border-left-color': ['border-left-style', 'border-left-width'],
    'outline-color': ['outline-style', 'outline-width'],
    'column-rule-color': ['column-rule-style', 'column-rule-width'],
  };

  function isHidden(cs, prop) {
    if (prop === 'text-decoration-color') return cs.textDecorationLine === 'none';
    const pair = VISIBLE_IF[prop];
    if (!pair) return false;
    const style = cs.getPropertyValue(pair[0]);
    return style === 'none' || style === 'hidden' || cs.getPropertyValue(pair[1]) === '0px';
  }

  function pinkDeclarations(cs) {
    const out = [];
    for (const prop of COLOR_PROPS) {
      if (isHidden(cs, prop)) continue;
      const v = cs.getPropertyValue(prop);
      if (!v || !v.includes('(')) continue;
      if (prop === 'background-image' && (!v.includes('gradient') || v.includes('url('))) continue;
      const nv = pinkify(v);
      if (nv !== v) out.push([prop, nv]);
    }
    return out;
  }

  function recolour(elements) {
    const els = elements.filter(el => el.isConnected && el.style && !SKIP.has(el.localName));
    if (!els.length) return;

    const transitions = els.map(el => [el.style.getPropertyValue('transition'), el.style.getPropertyPriority('transition')]);
    for (const el of els) {
      el.style.setProperty('transition', 'none', 'important');
      el.setAttribute('data-pinkify-freeze', '');
    }

    let pseudoChanged = false;
    for (const el of els) {
      undo(el);
      const id = el.getAttribute('data-pinkify');
      if (id) for (const p of PSEUDOS) pseudoChanged = pseudoRules.delete(id + p) || pseudoChanged;
    }
    if (pseudoChanged) writeStyle();

    const changes = [];
    const pseudoChanges = [];
    for (const el of els) {
      for (const [prop, nv] of pinkDeclarations(getComputedStyle(el))) changes.push([el, prop, nv]);
      for (const p of PSEUDOS) {
        const pcs = getComputedStyle(el, p);
        if (pcs.content === 'none' || pcs.content === 'normal') continue;
        const decls = pinkDeclarations(pcs);
        if (decls.length) pseudoChanges.push([el, p, decls]);
      }
    }

    for (const [el, p, decls] of pseudoChanges) {
      let id = el.getAttribute('data-pinkify');
      if (!id) { id = String(nextId++); el.setAttribute('data-pinkify', id); pseudoEls.add(el); }
      const body = decls.map(([prop, nv]) => `${prop}: ${nv} !important`).join('; ');
      pseudoRules.set(id + p, `[data-pinkify="${id}"]${p} { ${body}; }`);
      pseudoChanged = true;
    }
    if (pseudoChanged) writeStyle();

    for (const [el, prop, nv] of changes) {
      let saved = touched.get(el);
      if (!saved) { saved = new Map(); touched.set(el, saved); }
      const original = saved.get(prop) || {
        value: el.style.getPropertyValue(prop),
        priority: el.style.getPropertyPriority(prop),
      };
      el.style.setProperty(prop, nv, 'important');
      original.ours = el.style.getPropertyValue(prop);
      saved.set(prop, original);
    }

    void document.documentElement.offsetHeight;
    els.forEach((el, i) => {
      const [value, priority] = transitions[i];
      if (value) el.style.setProperty('transition', value, priority);
      else el.style.removeProperty('transition');
      el.removeAttribute('data-pinkify-freeze');
    });

    if (observer) observer.takeRecords();
  }

  const pending = new Set();
  let scheduled = false;

  function queue(els) {
    for (const el of els) pending.add(el);
    if (!scheduled) { scheduled = true; requestAnimationFrame(flush); }
  }

  function flush() {
    scheduled = false;
    if (!running) return;
    const batch = [];
    for (const el of pending) {
      batch.push(el);
      pending.delete(el);
      if (batch.length >= CHUNK_SIZE) break;
    }
    recolour(batch);
    if (pending.size) { scheduled = true; requestAnimationFrame(flush); }
  }

  const withDescendants = (el, set) => {
    set.add(el);
    for (const d of el.getElementsByTagName('*')) set.add(d);
  };

  function startObserver() {
    observer = new MutationObserver(records => {
      const els = new Set();
      for (const r of records) {
        if (r.type === 'childList') {
          for (const n of r.addedNodes) if (n.nodeType === 1) withDescendants(n, els);
        } else if (r.target.nodeType === 1) {
          withDescendants(r.target, els);
        }
      }
      if (els.size) queue(els);
    });
    observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: [
        'class', 'style', 'aria-current', 'aria-selected', 'aria-expanded',
        'aria-checked', 'aria-pressed', 'data-state', 'open', 'hidden', 'disabled',
      ],
    });
  }

  const hoverSet = new Set();
  let hoverScheduled = false;

  function around(target) {
    if (!(target instanceof Element)) return;
    let el = target, level = 0;
    while (el) {
      hoverSet.add(el);
      if (level < 2) {
        const d = el.getElementsByTagName('*');
        for (let i = 0; i < d.length && i < 150; i++) hoverSet.add(d[i]);
      }
      el = el.parentElement;
      level++;
    }
  }

  function onPointer(e) {
    around(e.target);
    around(e.relatedTarget);
    if (!hoverScheduled) {
      hoverScheduled = true;
      requestAnimationFrame(() => {
        hoverScheduled = false;
        if (running) recolour([...hoverSet]);
        hoverSet.clear();
      });
    }
  }

  const EVENTS = ['mouseover', 'mouseout', 'focusin', 'focusout', 'mousedown', 'mouseup'];

  function start() {
    if (running) return;
    running = true;
    styleEl = document.createElement('style');
    styleEl.id = 'pinkify-style';
    writeStyle();
    document.documentElement.appendChild(styleEl);
    startObserver();
    for (const t of EVENTS) addEventListener(t, onPointer, { capture: true, passive: true });
    queue([document.documentElement, ...document.getElementsByTagName('*')]);
  }

  function stop() {
    if (!running) return;
    running = false;
    styleEl?.remove();
    styleEl = null;
    pseudoRules.clear();
    for (const el of pseudoEls) el.removeAttribute('data-pinkify');
    pseudoEls.clear();
    observer.disconnect();
    observer = null;
    pending.clear();
    for (const t of EVENTS) removeEventListener(t, onPointer, { capture: true });
    for (const el of [...touched.keys()]) undo(el);
  }

  chrome.storage.local.get(['enabled', 'hue']).then(({ enabled = true, hue = 330 }) => {
    pinkHue = hue;
    if (enabled) start();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if ('hue' in changes) {
      pinkHue = changes.hue.newValue;
      if (running) queue([document.documentElement, ...document.getElementsByTagName('*')]);
    }
    if ('enabled' in changes) {
      changes.enabled.newValue === false ? stop() : start();
    }
  });
})();
