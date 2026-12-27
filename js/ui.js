// Voxemere UI slice (Gold's Muse): preset avatar gallery, settings / pause /
// player-list UI, mobile controls polish and Education-Edition-inspired
// cleanup. Everything is injected DOM/CSS so index.html stays Azure's Muse's
// integration surface; call initVoxUI({...}) from there.

export const PRESET_AVATARS = [
  { name: 'Dragon Dancer', top: '#d92b2b', legs: '#14532d', accent: '#ffb627', skin: '#f2b98a', hair: '#2b2118', accessory: 'headband' },
  { name: 'Jade Lantern', top: '#0e7c7b', legs: '#134e4a', accent: '#ffb627', skin: '#f2b98a', hair: '#1f2937', accessory: 'hat' },
  { name: 'Crimson Pixel', top: '#991b1b', legs: '#1f2937', accent: '#f8fafc', skin: '#e8b08a', hair: '#111827', accessory: 'none' },
  { name: 'Azure Knight', top: '#2563eb', legs: '#1e3a8a', accent: '#c0c8d4', skin: '#f2c49b', hair: '#3b2a1e', accessory: 'crown' },
  { name: 'Golden Wing', top: '#f59e0b', legs: '#92400e', accent: '#fff7ed', skin: '#f2b98a', hair: '#78350f', accessory: 'headband' },
  { name: 'Sakura', top: '#ec4899', legs: '#831843', accent: '#fce7f3', skin: '#f7cfae', hair: '#4a044e', accessory: 'hat' },
  { name: 'Forest Ranger', top: '#3f7d2c', legs: '#5b4632', accent: '#d9a441', skin: '#c98a5e', hair: '#2b2118', accessory: 'hat' },
  { name: 'Midnight', top: '#312e81', legs: '#111827', accent: '#a5b4fc', skin: '#e8b08a', hair: '#030712', accessory: 'crown' }
];

const settings = (() => {
  const base = { sensitivity: 1, volume: 0.8, muted: false, camera: 'third' };
  try { return { ...base, ...JSON.parse(localStorage.getItem('vox-ui-settings') || '{}') }; }
  catch { return base; }
})();
function saveSettings() {
  try { localStorage.setItem('vox-ui-settings', JSON.stringify(settings)); } catch {}
}

function injectStyles() {
  if (document.getElementById('vox-ui-styles')) return;
  const style = document.createElement('style');
  style.id = 'vox-ui-styles';
  style.textContent = `
    /* Education-style cleanup: chunky rounded panels, clear type. */
    #start-card { border-radius: 22px; }
    #hint { font-size: 12.5px; bottom: calc(max(14px, env(safe-area-inset-bottom)) + 64px) !important; }
    /* Phone fixes from Azure's screenshot: chat/Send/Sprint overlap and
       oversized touch buttons. */
    .vox-panel {
      position: fixed; z-index: 35; left: 50%; top: 50%;
      transform: translate(-50%, -50%);
      width: min(420px, calc(100vw - 28px)); font-size: clamp(13px, 2.6vmin, 16px);
      max-height: calc(100dvh - 28px); overflow-y: auto;
      padding: 20px; border-radius: 22px; color: #17202a;
      background: #c6c6c6; border-radius: 4px !important;
      border: 3px solid; border-color: #fff #555 #555 #fff;
      box-shadow: 0 24px 60px rgba(10,35,60,.38);
      font-family: ui-rounded, "Segoe UI", system-ui, sans-serif;
    }
    .vox-panel h2 { margin: 0 0 12px; font-size: 24px; }
    .vox-panel label { display: block; margin: 12px 0 4px; font-weight: 850; font-size: 13px; }
    .vox-panel input[type="range"] { width: 100%; }
    .vox-row { display: flex; gap: 9px; flex-wrap: wrap; margin-top: 16px; }
    .vox-btn {
      border: 0; border-radius: 999px; padding: 11px 20px; cursor: pointer;
      font: 900 14px system-ui, sans-serif; color: #fff;
      background: #3f8f2f; border: 2px solid; border-color: #7ee787 #1d4d14 #1d4d14 #7ee787; border-radius: 3px !important;
    }
    .vox-btn.red { background: #8a8a8a; }
    .vox-presets { display: grid; grid-template-columns: repeat(4, 1fr); gap: 9px; margin-top: 10px; }
    .vox-preset {
      border: 2px solid rgba(23,32,42,.14); border-radius: 14px; padding: 8px 4px;
      background: #fff; cursor: pointer; font: 800 11px system-ui, sans-serif; color: #17202a;
    }
    .vox-preset .swatches { display: flex; justify-content: center; gap: 3px; margin-bottom: 5px; }
    .vox-preset .swatches i { width: 14px; height: 14px; border-radius: 4px; display: block; }
    .vox-preset.selected { border-color: #d92b2b; box-shadow: 0 0 0 2px rgba(217,43,43,.25); }
  `;
  document.head.appendChild(style);
}

function applyPreset(preset) {
  const fields = {
    'avatar-top': preset.top, 'avatar-legs': preset.legs,
    'avatar-accent': preset.accent, 'avatar-skin': preset.skin,
    'avatar-hair': preset.hair, 'avatar-accessory': preset.accessory
  };
  for (const [id, value] of Object.entries(fields)) {
    const input = document.getElementById(id);
    if (!input) continue;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function buildPresetGallery() {
  const card = document.getElementById('start-card');
  if (!card || document.getElementById('vox-presets')) return;
  const wrap = document.createElement('div');
  wrap.id = 'vox-presets';
  const label = document.createElement('p');
  label.textContent = 'Preset avatars (colours stay customisable)';
  label.style.cssText = 'margin:14px 0 0;font-weight:850;font-size:13px;text-align:left;';
  wrap.appendChild(label);
  const grid = document.createElement('div');
  grid.className = 'vox-presets';
  for (const preset of PRESET_AVATARS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vox-preset';
    btn.innerHTML = `<span class="swatches"><i style="background:${preset.top}"></i>` +
      `<i style="background:${preset.legs}"></i><i style="background:${preset.accent}"></i></span>${preset.name}`;
    btn.addEventListener('click', () => {
      grid.querySelectorAll('.vox-preset').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      applyPreset(preset);
    });
    grid.appendChild(btn);
  }
  wrap.appendChild(grid);
  const status = document.getElementById('auth-status');
  if (status) card.insertBefore(wrap, status);
  else card.appendChild(wrap);
}

let panel = null;
function closePanel() { panel?.remove(); panel = null; }

function openSettings(hooks) {
  closePanel();
  panel = document.createElement('div');
  panel.className = 'vox-panel';
  panel.innerHTML = `
    <button class="vox-btn" id="vox-x" type="button" style="float:right;padding:2px 10px">✕</button><h2>Settings</h2>
    <label for="vox-sens">Look sensitivity <span id="vox-sens-val">${settings.sensitivity.toFixed(1)}×</span></label>
    <input id="vox-sens" type="range" min="0.3" max="2.5" step="0.1" value="${settings.sensitivity}">
    <label for="vox-vol">Volume <span id="vox-vol-val">${Math.round(settings.volume * 100)}%</span></label>
    <input id="vox-vol" type="range" min="0" max="1" step="0.05" value="${settings.volume}">
    <label><input id="vox-mute" type="checkbox" ${settings.muted ? 'checked' : ''}> Mute sounds &amp; music</label>
    <label>Camera</label>
    <div class="vox-row" style="margin-top:4px">
      <button class="vox-btn" id="vox-cam-first" type="button">First</button>
      <button class="vox-btn" id="vox-cam-third" type="button">Third back</button>
      <button class="vox-btn" id="vox-cam-front" type="button">Third front</button>
    </div>
    <div class="vox-row">
      <button class="vox-btn" id="vox-fullscreen" type="button">⛶ Fullscreen</button>
      <button class="vox-btn" id="vox-resume" type="button">Back to game</button>
      <button class="vox-btn red" id="vox-quit" type="button">Save &amp; quit to menu</button>
    </div>`;
  document.body.appendChild(panel);

  const sens = panel.querySelector('#vox-sens');
  sens.addEventListener('input', () => {
    settings.sensitivity = Number(sens.value);
    panel.querySelector('#vox-sens-val').textContent = `${settings.sensitivity.toFixed(1)}×`;
    saveSettings(); hooks.onSettings?.({ ...settings });
  });
  const vol = panel.querySelector('#vox-vol');
  vol.addEventListener('input', () => {
    settings.volume = Number(vol.value);
    panel.querySelector('#vox-vol-val').textContent = `${Math.round(settings.volume * 100)}%`;
    saveSettings(); hooks.onSettings?.({ ...settings });
  });
  panel.querySelector('#vox-mute').addEventListener('change', (e) => {
    settings.muted = e.target.checked;
    saveSettings(); hooks.onSettings?.({ ...settings });
  });
  panel.querySelector('#vox-cam-third').addEventListener('click', () => {
    settings.camera = 'third'; saveSettings(); hooks.setCamera?.('third');
  });
  panel.querySelector('#vox-cam-first').addEventListener('click', () => {
    settings.camera = 'first'; saveSettings(); hooks.setCamera?.('first');
  });
  panel.querySelector('#vox-cam-front')?.addEventListener('click', () => {
    settings.camera = 'front'; saveSettings(); hooks.setCamera?.('front');
  });
  panel.querySelector('#vox-fullscreen').addEventListener('click', () => {
    if (window.VoxShell?.toggleFullscreen) window.VoxShell.toggleFullscreen();
    else if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });
  panel.querySelector('#vox-x')?.addEventListener('click', closePanel);
  panel.querySelector('#vox-resume').addEventListener('click', closePanel);
  panel.querySelector('#vox-quit').addEventListener('click', () => {
    closePanel();
    hooks.quitToMenu?.();
  });
}

function openPlayerList(hooks) {
  closePanel();
  const players = hooks.players?.() || [];
  panel = document.createElement('div');
  panel.className = 'vox-panel';
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rows = players.length
    ? players.map((p) => {
        const nameStyle = /^#[0-9a-f]{6}$/i.test(p.teamColour || '')
          ? ` style="color:${p.teamColour}"` : '';
        const score = p.listObjective && p.listScore !== null &&
          p.listScore !== undefined
          ? ` · ${p.listCriterion === 'health' ? '❤️ ' : ''}${esc(p.listScore)}` : '';
        return `<div style="display:flex;justify-content:space-between;padding:8px 4px;` +
        `border-bottom:1px solid rgba(23,32,42,.1);font-weight:750">` +
        `<span${nameStyle}>${esc(p.username)}${p.gamemode ? ' · ' + esc(p.gamemode) : ''}${p.dead ? ' · ☠️' : ''}</span>` +
        `<span>❤️ ${p.health ?? '—'}${score} · ${p.ping ?? '—'} ms</span></div>`;
      }).join('')
    : '<p style="font-weight:700">Nobody else online yet.</p>';
  panel.innerHTML = `<h2>Players online (${players.length})</h2>${rows}
    <div class="vox-row"><button class="vox-btn" id="vox-close" type="button">Close</button></div>`;
  document.body.appendChild(panel);
  panel.querySelector('#vox-close').addEventListener('click', closePanel);
}

export function initVoxUI(hooks = {}) {
  injectStyles();
  hooks.onSettings?.({ ...settings }); // apply persisted sensitivity/volume/mute
  buildPresetGallery();

  // Pause/settings + player-list buttons (top-right, below online panel).
  if (!document.getElementById('vox-ui-buttons')) {
    const bar = document.createElement('div');
    bar.id = 'vox-ui-buttons';
    bar.style.cssText =
      'position:fixed;z-index:18;left:50%;transform:translateX(-50%);' +
      'top:max(8px,env(safe-area-inset-top));display:flex;gap:6px;';
    const mk = (label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText =
        'border:1px solid rgba(255,255,255,.5);border-radius:999px;padding:6px 10px;' +
        'font:900 11px system-ui,sans-serif;color:#fff;cursor:pointer;' +
        'background:rgba(18,38,58,.48);backdrop-filter:blur(8px);';
      b.addEventListener('click', fn);
      return b;
    };
    bar.append(
      mk('⏸', () => openSettings(hooks)),
      mk('👥', () => openPlayerList(hooks))
    );
    document.body.appendChild(bar);
  }

  document.addEventListener('fullscreenchange', () => {
    window.dispatchEvent(new Event('resize'));
  });
  let tabListOpen = false;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && panel) closePanel();
    else if (e.code === 'Escape' && !document.body.classList.contains('menu-open') &&
        !document.body.classList.contains('chat-open') &&
        !document.body.classList.contains('inventory-open') &&
        !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || ''))
      openSettings(hooks); // Minecraft: Esc = pause menu
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') ||
      document.activeElement?.isContentEditable;
    if (e.code === 'Tab' && !typing && !e.repeat) {
      e.preventDefault(); tabListOpen = true; openPlayerList(hooks);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Tab' && tabListOpen) { tabListOpen = false; closePanel(); }
  });

  window.VoxUI = {
    settings: () => ({ ...settings }),
    setSettings: (s) => { if (s && typeof s === 'object') {
      Object.assign(settings, s); saveSettings(); hooks.onSettings?.({ ...settings });
      if (settings.camera) hooks.setCamera?.(settings.camera); } },
    openSettings: () => openSettings(hooks),
    openPlayerList: () => openPlayerList(hooks),
    PRESET_AVATARS
  };
  return window.VoxUI;
}

export default initVoxUI;
