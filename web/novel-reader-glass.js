// SPDX-License-Identifier: GPL-3.0-or-later
import { loadGsap } from './gsap-loader.js';
import { makeRefractionMap } from './vendor/liquid-glass-web/refraction.js';

const svgNS = 'http://www.w3.org/2000/svg';
const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
const surfaces = '.nr-exit-trigger, .nr-menu-trigger, .nr-panel-close, .nr-menu-list, .nr-panel, .nr-entry-progress, .nv-pdf-filmstrip';
const buttons = '.nr-exit-trigger, .nr-menu-trigger, .nr-panel-close';
let filterSequence = 0;

function svgNode(name, attributes) {
  const node = document.createElementNS(svgNS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

const preferenceKey = 'megulit-reader-glass';
const fields = {
  strength: { value: 100, min: 0, max: 200, step: 5, unit: '%' },
  edge: { value: 1, min: .5, max: 2, step: .1, unit: '×' },
  blur: { value: 11, min: 0, max: 20, step: 1, unit: 'px' },
};
const messages = {
  zh: ['液态玻璃', '折射强度', '边缘折射范围', '背景模糊', '恢复默认'],
  ja: ['リキッドガラス', '屈折の強さ', '縁の屈折範囲', '背景のぼかし', '既定値に戻す'],
  en: ['Liquid Glass', 'Refraction strength', 'Edge refraction range', 'Backdrop blur', 'Restore defaults'],
};

function glassSettings(locale) {
  const [title, ...labels] = messages[locale] || messages.zh;
  const details = document.createElement('details');
  details.className = 'nr-glass-settings';
  details.innerHTML = `<summary>${title}</summary>${Object.entries(fields).map(([name, field], index) => `
    <label><span>${labels[index]}</span>
      <output></output>
      <input type="range" data-glass-setting="${name}" aria-label="${labels[index]}"
        min="${field.min}" max="${field.max}" step="${field.step}" value="${field.value}">
    </label>`).join('')}<button type="button" data-glass-reset>${labels[3]}</button>`;
  return details;
}

function readSettings() {
  let values;
  try { values = JSON.parse(localStorage.getItem(preferenceKey)); } catch { /* Use defaults. */ }
  return Object.fromEntries(Object.entries(fields).map(([key, field]) => {
    const value = values?.[key];
    return [key, Number.isFinite(value) && value >= field.min && value <= field.max ? value : field.value];
  }));
}

function sampleBackdrop(stage, context, previews) {
  const size = context.canvas.width;
  const stageRect = stage.getBoundingClientRect();
  const background = getComputedStyle(stage).backgroundColor;
  const selector = stage.querySelector('.nv-pdf-scrub-preview:not([hidden])') ? '.nv-pdf-scrub-preview > canvas' : '.nv-pdf-sheet > canvas';
  const sheets = [...stage.querySelectorAll(selector)].map(canvas => ({
    canvas, rect: canvas.getBoundingClientRect(), filter: getComputedStyle(canvas).filter,
  }));

  return area => {
    context.filter = 'none';
    context.fillStyle = background;
    context.fillRect(0, 0, size, size);
    for (const { canvas, rect, filter } of sheets) {
      const left = Math.max(area.left, rect.left, stageRect.left);
      const right = Math.min(area.right, rect.right, stageRect.right);
      const top = Math.max(area.top, rect.top, stageRect.top);
      const bottom = Math.min(area.bottom, rect.bottom, stageRect.bottom);
      if (right <= left || bottom <= top || !canvas.width || !canvas.height) continue;
      let preview = previews.get(canvas);
      if (!preview) {
        preview = document.createElement('canvas');
        const scale = 96 / Math.max(canvas.width, canvas.height);
        preview.width = Math.max(1, Math.round(canvas.width * scale));
        preview.height = Math.max(1, Math.round(canvas.height * scale));
        preview.getContext('2d').drawImage(canvas, 0, 0, preview.width, preview.height);
        previews.set(canvas, preview);
      }
      const sourceX = preview.width / rect.width, sourceY = preview.height / rect.height;
      const sampleX = size / area.width, sampleY = size / area.height;
      context.filter = filter;
      context.drawImage(preview, (left - rect.left) * sourceX, (top - rect.top) * sourceY,
        (right - left) * sourceX, (bottom - top) * sourceY,
        (left - area.left) * sampleX, (top - area.top) * sampleY,
        (right - left) * sampleX, (bottom - top) * sampleY);
    }
    const pixels = context.getImageData(0, 0, size, size).data;
    // A majority keeps the ink stable as thin strokes or page edges pass underneath.
    let dark = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (.2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2] < 128) dark++;
    }
    return dark > size * size / 2;
  };
}

export function bindReaderGlass(ui, locale, backdropStage) {
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const menu = ui.querySelector('[data-reader-menu]');
  const trigger = ui.querySelector('.nr-menu-trigger');
  const controls = glassSettings(locale);
  const preferences = readSettings();
  const sample = backdropStage && document.createElement('canvas');
  const previews = new WeakMap();
  if (sample) sample.width = sample.height = 8;
  const sampleContext = sample?.getContext('2d', { willReadFrequently: true });
  let settingsFrame = 0;
  let backdropFrame = 0;
  let lightFrame = 0;
  let pointer;
  const svg = svgNode('svg', { class: 'nr-glass-optics', width: 0, height: 0, 'aria-hidden': 'true' });
  const defs = svgNode('defs', {});
  svg.append(defs);
  const filters = new Map();
  const panelMotions = new Map();
  const pressedIcons = new Set();
  let gsap;
  let enabled = false;

  function addOptics(element) {
    if (filters.has(element)) return;
    const id = 'nr-refraction-' + ++filterSequence;
    const filter = svgNode('filter', { id, x: '0%', y: '0%', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' });
    const map = svgNode('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'refraction' });
    const displacement = svgNode('feDisplacementMap', {
      in: 'SourceGraphic', in2: 'refraction', scale: 0, xChannelSelector: 'R', yChannelSelector: 'G'
    });
    filter.append(map, displacement);
    defs.append(filter);
    filters.set(element, { filter, map, displacement });
    resize.observe(element);
  }

  function releaseOptics(element, state) {
    clearTimeout(state.resizeTimer);
    resize.unobserve(element);
    element.style.removeProperty('--nr-glass-refraction');
    element.style.removeProperty('--nr-glass-light-x');
    element.style.removeProperty('--nr-glass-light-y');
    element.style.removeProperty('--nr-glass-light-level');
    element.removeAttribute('data-glass-dark');
    state.filter.remove();
    filters.delete(element);
  }

  function sizeMap(state, width, height) {
    if (state.boxWidth === width && state.boxHeight === height) return;
    state.boxWidth = width;
    state.boxHeight = height;
    state.map.setAttribute('width', width);
    state.map.setAttribute('height', height);
  }

  function updateOptics(target, state, width, height) {
    if (!enabled || !state || !width || !height) return;
    sizeMap(state, width, height);
    if (width !== state.width || height !== state.height || preferences.edge !== state.edge) {
      const radius = Math.min(width / 2, height / 2, parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0);
      const lens = makeRefractionMap(width, height, radius, preferences.edge);
      state.map.setAttribute('href', lens.image);
      target.style.setProperty('--nr-glass-refraction', 'url("#' + state.filter.id + '")');
      Object.assign(state, { width, height, edge: preferences.edge, scale: lens.scale });
    }
    state.displacement.setAttribute('scale', state.scale * preferences.strength / 100);
  }

  const resize = new ResizeObserver(entries => {
    let updated = false;
    for (const { target, borderBoxSize } of entries) {
      const size = borderBoxSize[0];
      const state = filters.get(target);
      if (!size || !state || target.hidden) continue;
      const width = Math.round(size.inlineSize), height = Math.round(size.blockSize);
      if (target.matches('.nr-menu-list, .nr-panel') && state.width) {
        // Stretch the existing map during disclosure, then rebuild once at the final size.
        sizeMap(state, width, height);
        clearTimeout(state.resizeTimer);
        state.resizeTimer = setTimeout(() => {
          if (target.hidden) return;
          updateOptics(target, state, width, height);
          refreshBackdrop();
          requestLight();
        }, 80);
      } else {
        updateOptics(target, state, width, height);
        updated = true;
      }
    }
    if (updated) {
      refreshBackdrop();
      requestLight();
    }
  });

  function visibleOptics(includeOpening = false) {
    const boxes = [];
    for (const [element, state] of filters) {
      if (element.hidden) continue;
      const moving = element.closest('[data-glass-moving]');
      const opening = includeOpening && panelMotions.get(element);
      if (moving && !opening?.open) continue;
      const rect = moving ? opening.box : element.getBoundingClientRect();
      if (rect.width && rect.height) boxes.push({ element, state, rect });
    }
    return boxes;
  }

  function applyBackdrop(boxes) {
    if (!sampleContext || !boxes.length) return;
    const isDark = sampleBackdrop(backdropStage, sampleContext, previews);
    for (const { element, rect } of boxes) element.toggleAttribute('data-glass-dark', isDark(rect));
  }

  function refreshBackdrop() {
    if (!enabled || !sampleContext || backdropFrame) return;
    backdropFrame = requestAnimationFrame(() => {
      backdropFrame = 0;
      applyBackdrop(visibleOptics(true));
    });
  }

  function requestLight() {
    if (!enabled || lightFrame) return;
    lightFrame = requestAnimationFrame(() => {
      lightFrame = 0;
      for (const { element, state, rect } of visibleOptics()) {
        let level = 0;
        if (pointer) {
          const x = Math.max(0, Math.min(rect.width, pointer.clientX - rect.left));
          const y = Math.max(0, Math.min(rect.height, pointer.clientY - rect.top));
          const distance = Math.hypot(pointer.clientX - rect.left - x, pointer.clientY - rect.top - y);
          level = Math.max(0, 1 - distance / 82);
          if (level) {
            const lightX = Math.round(x / rect.width * 1000) / 10 + '%';
            const lightY = Math.round(y / rect.height * 1000) / 10 + '%';
            if (lightX !== state.lightX) element.style.setProperty('--nr-glass-light-x', lightX);
            if (lightY !== state.lightY) element.style.setProperty('--nr-glass-light-y', lightY);
            state.lightX = lightX;
            state.lightY = lightY;
          }
        }
        if (level === state.light) continue;
        state.light = level;
        element.style.setProperty('--nr-glass-light-level', level.toFixed(3));
      }
    });
  }

  ui.parentElement.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    pointer = event;
    requestLight();
  }, { passive: true, signal });
  ui.parentElement.addEventListener('pointerleave', () => {
    pointer = undefined;
    requestLight();
  }, { signal });
  menu.addEventListener('scroll', () => {
    if (enabled) menu.style.setProperty('--nr-glass-scroll', menu.scrollTop + 'px');
  }, { passive: true, signal });

  function syncSettings() {
    ui.style.setProperty('--nr-glass-adjusted-blur', preferences.blur + 'px');
    for (const input of controls.querySelectorAll('[data-glass-setting]')) {
      const key = input.dataset.glassSetting;
      input.value = preferences[key];
      input.previousElementSibling.value = preferences[key] + fields[key].unit;
    }
  }

  function applySettings() {
    syncSettings();
    try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch { /* Keep this session's settings. */ }
    if (settingsFrame) return;
    settingsFrame = requestAnimationFrame(() => {
      settingsFrame = 0;
      for (const [element, state] of filters) updateOptics(element, state, state.boxWidth, state.boxHeight);
    });
  }

  controls.addEventListener('input', event => {
    const key = event.target.dataset.glassSetting;
    if (!Object.hasOwn(fields, key) || !Number.isFinite(event.target.valueAsNumber)) return;
    preferences[key] = event.target.valueAsNumber;
    applySettings();
  }, { signal });
  controls.querySelector('[data-glass-reset]').addEventListener('click', () => {
    for (const [key, field] of Object.entries(fields)) preferences[key] = field.value;
    applySettings();
  }, { signal });
  syncSettings();

  function resetIcon(icon) {
    if (!pressedIcons.delete(icon)) return;
    gsap.killTweensOf(icon);
    gsap.set(icon, { clearProps: 'transform' });
  }

  function prepareSurface(target) {
    if (!enabled) return;
    addOptics(target);
    if (!target.hidden) updateOptics(target, filters.get(target), target.offsetWidth, target.offsetHeight);
  }

  function synchronize() {
    enabled = !signal.aborted && motion.matches && CSS.supports('backdrop-filter', 'blur(1px)');
    ui.toggleAttribute('data-reader-glass', enabled);
    if (enabled) {
      ui.prepend(svg);
      ui.querySelectorAll(surfaces).forEach(prepareSurface);
      refreshBackdrop();
      requestLight();
      loadGsap().then(library => {
        if (!enabled || signal.aborted) return;
        gsap = library;
      }).catch(() => {});
    } else {
      cancelAnimationFrame(backdropFrame);
      cancelAnimationFrame(lightFrame);
      backdropFrame = lightFrame = 0;
      for (const [target, state] of panelMotions) finishPanelMotion(target, state);
      for (const icon of pressedIcons) resetIcon(icon);
      for (const [element, state] of filters) releaseOptics(element, state);
      svg.remove();
    }
  }

  function finishPanelMotion(target, state) {
    if (panelMotions.get(target) !== state) return;
    panelMotions.delete(target);
    if (!state.open) target.hidden = true;
    state.animation.cancel();
    delete target.dataset.glassMoving;
    state.complete?.();
    refreshBackdrop();
    requestLight();
  }

  function movePanel(target, open, complete) {
    target.inert = !open;
    if (!enabled) {
      target.hidden = !open;
      complete?.();
      return;
    }
    const previous = panelMotions.get(target);
    let current;
    if (previous) {
      const style = getComputedStyle(target);
      current = { clipPath: style.clipPath, transform: style.transform, opacity: Number(style.opacity) };
      previous.animation.cancel();
    }
    // Keep the real panel in layout until the motion finishes. The desktop's
    // global hidden rule removes it immediately even if its animation is active.
    target.hidden = false;
    target.dataset.glassMoving = open ? 'open' : 'close';
    const box = target.getBoundingClientRect();
    prepareSurface(target);
    target.querySelectorAll(buttons).forEach(prepareSurface);
    // Use the resting rectangle for ink contrast, even as the glass moves into place.
    if (open && box.width && box.height) applyBackdrop([{ element: target, rect: box }]);
    const anchor = trigger.getBoundingClientRect();
    const rest = { clipPath: 'inset(-12px -16px -16px -16px round 24px)', transform: 'translate(0, 0)', opacity: 1 };
    const corner = (width, height, radius) =>
      `inset(${Math.max(0, box.height - height)}px 0px 0px ${Math.max(0, box.width - width)}px round ${radius}px)`;
    // Clipping leaves the refraction map in the element's original coordinate space.
    const drop = { clipPath: corner(10, 10, 5), opacity: 0,
      transform: `translate(${anchor.left + anchor.width / 2 - box.right + 5}px, ${anchor.top + anchor.height / 2 - box.bottom + 5}px)` };
    const frames = open ? [current || { ...drop, clipPath: corner(32, 22, 22), opacity: .58 }, rest]
      : current ? [current, drop] : [rest,
        { clipPath: corner(box.width * .28, box.height * .34, 25), transform: 'translate(0, 4px)', opacity: .95, offset: .68 }, drop];
    const animation = target.animate(frames, {
      duration: open ? 230 : 270,
      easing: open ? 'cubic-bezier(.18,.88,.27,1)' : 'cubic-bezier(.45,.1,.44,1)',
      fill: 'both'
    });
    const state = { open, animation, complete, box };
    panelMotions.set(target, state);
    animation.onfinish = () => finishPanelMotion(target, state);
  }

  const menuIsOpen = () => trigger.getAttribute('aria-expanded') === 'true';
  function setMenu(visible) {
    if (visible === menuIsOpen()) return;
    trigger.setAttribute('aria-expanded', String(visible));
    movePanel(menu, visible);
  }

  const theme = backdropStage && new MutationObserver(refreshBackdrop);
  theme?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  backdropStage?.addEventListener('scroll', refreshBackdrop, { passive: true, signal });
  ui.addEventListener('pointerdown', event => {
    const icon = event.target.closest(buttons)?.querySelector('svg');
    if (!enabled || !gsap || !icon || event.button !== 0) return;
    pressedIcons.add(icon);
    gsap.to(icon, { scaleX: .93, scaleY: .85, duration: .12, ease: 'power2.out', overwrite: true });
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'pointerout']) {
    ui.addEventListener(type, event => {
      const button = event.target.closest(buttons);
      const icon = button?.querySelector('svg');
      if (!pressedIcons.has(icon) || (type === 'pointerout' && button.contains(event.relatedTarget))) return;
      gsap.to(icon, { scaleX: 1, scaleY: 1, duration: .38, ease: 'elastic.out(1, .62)',
        overwrite: true, onComplete: () => resetIcon(icon) });
    }, { signal });
  }
  motion.addEventListener('change', synchronize, { signal });
  synchronize();

  return {
    get menuOpen() { return menuIsOpen(); },
    setMenu,
    mountSettings(container, before = null) { container.insertBefore(controls, before); },
    refreshBackdrop,
    registerSurface(card) {
      prepareSurface(card);
      return () => {
        const state = filters.get(card);
        if (state) releaseOptics(card, state);
      };
    },
    openPanel(panel) {
      for (const [element, state] of filters) if (!ui.contains(element)) releaseOptics(element, state);
      movePanel(panel, true);
    },
    closePanel: (panel, complete) => movePanel(panel, false, complete),
    destroy() {
      lifecycle.abort();
      theme?.disconnect();
      cancelAnimationFrame(settingsFrame);
      synchronize();
      resize.disconnect();
    }
  };
}
