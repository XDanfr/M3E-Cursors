// M3E-Cursors Live Interactive Playground Application Logic
(function () {
  'use strict';

  const DATA = window.M3E_PLAYGROUND_DATA;
  const Color = window.M3EColor;
  if (!DATA || !Color) {
    console.error('M3E Playground data or color math not loaded.');
    return;
  }

  const byName = Object.fromEntries(DATA.cursors.map((c) => [c.name, c]));
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FALLBACKS = Color.CURSOR_CSS_FALLBACKS;

  const state = {
    variant: DATA.variants.find((v) => v.id === 'tempo') || DATA.variants[0],
    customSeed: '#5B4BDB',
    customStyle: 'standard',
    isCustom: false,
    scale: 32,
    theme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    badgeTone: 'tertiary',
    highContrastRim: false,
    cssScope: 'active', // 'active' | 'theme'
    reducedMotion: prefersReduced,
    showHotspots: false,
    wallpaperCursor: 'arrow',
    groupFilter: 'All',
    search: '',
    selectedCursor: 'arrow',
    animPlaying: !prefersReduced,
    animSpeed: 1,
    scrubTarget: 'wait',
    animIndex: { wait: 0, progress: 0, upload: 0 },
    hoveredAnimCursor: null,
    activePlatform: 'macos',
    installOpen: true,
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const toastEl = $('toast');
  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2200);
  }

  async function copyText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(okMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast(okMsg);
      } catch {
        showToast('Clipboard restricted — copy from preview box');
      } finally {
        ta.remove();
      }
    }
  }

  function effectiveColors() {
    return state.highContrastRim
      ? Color.applyHighContrastRim(state.variant.colors)
      : state.variant.colors;
  }

  function effectiveContrast() {
    return Color.contrastReportColors(effectiveColors());
  }

  function renderCursorMarkup(cursor, { size = 32, frameIdx = 0 } = {}) {
    const tmpl = (cursor.animFrames && cursor.animFrames.length)
      ? cursor.animFrames[frameIdx % cursor.animFrames.length]
      : cursor.template;
    return Color.renderSvgTemplate(tmpl, effectiveColors(), {
      size,
      badgeTone: state.badgeTone,
      highContrastRim: false, // already applied via effectiveColors()
    });
  }

  function cursorCssValue(name, frameIdx = 0, fallback = 'auto') {
    const c = byName[name];
    if (!c) return fallback;
    const svg = renderCursorMarkup(c, { size: state.scale, frameIdx });
    return Color.toCursorCss(svg, c.hotspot, state.scale, fallback);
  }

  function applyUiTheme() {
    const root = document.documentElement;
    root.dataset.theme = state.theme;
    const tokens = Color.uiThemeTokens(state.variant, state.theme === 'dark');
    root.style.setProperty('--md-surface', tokens.surface);
    root.style.setProperty('--md-surface-low', tokens.surfaceLow);
    root.style.setProperty('--md-surface-container', tokens.surfaceContainer);
    root.style.setProperty('--md-surface-high', tokens.surfaceHigh);
    root.style.setProperty('--md-surface-highest', tokens.surfaceHighest);
    root.style.setProperty('--md-on-surface', tokens.onSurface);
    root.style.setProperty('--md-on-surface-variant', tokens.onSurfaceVariant);
    root.style.setProperty('--md-outline', tokens.outline);
    root.style.setProperty('--md-outline-variant', tokens.outlineVariant);
    root.style.setProperty('--md-primary', tokens.primary);
    root.style.setProperty('--md-on-primary', tokens.onPrimary);
    root.style.setProperty('--md-primary-container', tokens.primaryContainer);
    root.style.setProperty('--md-on-primary-container', tokens.onPrimaryContainer);
    root.style.setProperty('--md-tertiary-container', tokens.tertiaryContainer);
    root.style.setProperty('--md-on-tertiary-container', tokens.onTertiaryContainer);
  }

  function applyLiveCursors() {
    const root = document.documentElement;
    for (const c of DATA.cursors) {
      const idx = c.animFrames ? (state.reducedMotion ? 0 : (state.animIndex[c.name] || 0)) : 0;
      const css = cursorCssValue(c.name, idx, FALLBACKS[c.name] || 'auto');
      root.style.setProperty(`--cur-${c.name}`, css);
    }
    const dpiLabel = (state.scale / 32).toFixed(state.scale % 32 === 0 ? 0 : 2).replace(/\.00$/, '');
    $('statScale').textContent = `${state.scale} px · ${dpiLabel}×${state.highContrastRim ? ' · HC Rim' : ''}`;
    $('heroEmblem').innerHTML = renderCursorMarkup(byName.arrow, { size: 44 });
  }

  function renderPaletteSwatches() {
    const container = $('paletteGroups');
    const order = ['Axis Expressive', 'Classic', 'Light & Pale', 'High Contrast'];
    const grouped = new Map(order.map((g) => [g, []]));
    for (const v of DATA.variants) {
      const g = grouped.has(v.group) ? v.group : 'Classic';
      grouped.get(g).push(v);
    }
    container.innerHTML = '';
    for (const [groupName, items] of grouped) {
      if (!items.length) continue;
      const block = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'palette-group-title';
      title.textContent = `${groupName} (${items.length})`;
      const grid = document.createElement('div');
      grid.className = 'swatch-grid';

      for (const v of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch-btn';
        btn.dataset.variantId = v.id;
        btn.setAttribute('aria-pressed', String(!state.isCustom && state.variant.id === v.id));
        const c = v.colors;
        btn.innerHTML = `<span class="swatch-dot" style="background:${c.primary};--swatch-rim:${c.rim};--swatch-hair:${c.hairline};--swatch-accent:${c.tertiaryContainer}"></span><span>${v.name}</span>`;
        btn.addEventListener('click', () => {
          state.isCustom = false;
          state.variant = v;
          if (Color.normalizeHex(v.seed)) {
            state.customSeed = Color.normalizeHex(v.seed);
            $('seedColorPicker').value = state.customSeed;
            $('seedHexInput').value = state.customSeed;
          }
          syncAll();
        });
        grid.appendChild(btn);
      }
      block.append(title, grid);
      container.appendChild(block);
    }
  }

  function activeCliCommand() {
    return Color.buildCliCommand(state.variant, {
      isCustom: state.isCustom,
      customStyle: state.customStyle,
      badgeTone: state.badgeTone,
      highContrastRim: state.highContrastRim,
      scale: state.scale,
    });
  }

  function activeCssExport() {
    if (state.cssScope === 'theme') {
      return Color.buildFullThemeCss(DATA.cursors, state.variant, {
        size: state.scale,
        badgeTone: state.badgeTone,
        highContrastRim: state.highContrastRim,
      });
    }
    const c = byName[state.selectedCursor] || byName.arrow;
    const idx = c.animFrames ? (state.animIndex[c.name] || 0) : 0;
    return Color.buildCursorCssSnippet(c, state.variant.colors, {
      size: state.scale,
      badgeTone: state.badgeTone,
      highContrastRim: state.highContrastRim,
      frameIdx: idx,
    });
  }

  function updatePaletteSelection() {
    document.querySelectorAll('.swatch-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(!state.isCustom && btn.dataset.variantId === state.variant.id));
    });
    const v = state.variant;
    const cr = effectiveContrast();
    const rimTag = state.highContrastRim ? ' · HC Rim' : '';
    $('activeVariantTag').textContent = (state.isCustom ? `custom · ${state.customStyle}` : v.id) + rimTag;

    const items = [
      ['Rim vs Body', cr.bodyRim],
      ['Rim vs Hairline', cr.rimHairline],
      ['Badge vs Glyph', cr.primaryBadge],
      ['Accent vs Glyph', cr.tertiaryBadge],
    ];
    $('contrastGrid').innerHTML = items.map(([label, val]) => {
      const grade = Color.wcagGrade(val);
      return `
      <div class="contrast-chip">
        <span>${label}</span>
        <span><strong>${val.toFixed(1)}:1</strong> <span class="cr-badge${grade === 'AAA' ? ' aaa' : ''}">${grade}</span></span>
      </div>`;
    }).join('');

    $('cliCommand').textContent = activeCliCommand();
    const sel = byName[state.selectedCursor] || byName.arrow;
    $('copyCssSnippetBtn').textContent = state.cssScope === 'theme'
      ? `Copy Full CSS Theme (${state.scale}px)`
      : `Copy CSS Cursor Snippet (${sel.name})`;
  }

  function renderWallpaperStrips() {
    const c = byName[state.wallpaperCursor] || byName.arrow;
    const size = Math.min(64, Math.max(32, state.scale));
    const idx = c.animFrames ? (state.animIndex[c.name] || 0) : 0;
    const css = cursorCssValue(c.name, idx, FALLBACKS[c.name] || 'auto');
    const [hx, hy] = Color.scaleHotspot(c.hotspot, size);
    const svg = renderCursorMarkup(c, { size, frameIdx: idx });

    document.querySelectorAll('#wallpaperGrid .wallpaper-strip').forEach((strip) => {
      strip.style.cursor = css;
      const box = strip.querySelector('.wallpaper-preview-box');
      box.innerHTML = `${svg}<span class="hotspot-dot" style="left:${hx}px;top:${hy}px"></span>`;
    });
  }

  function renderAnimStages() {
    for (const name of ['wait', 'progress', 'upload']) {
      const c = byName[name];
      const stage = $(`stage-${name}`);
      if (!c || !stage) continue;
      const idx = state.animIndex[name] || 0;
      stage.innerHTML = renderCursorMarkup(c, { size: 56, frameIdx: idx });
      const tile = document.querySelector(`[data-scrub-select="${name}"]`);
      if (tile) tile.setAttribute('aria-selected', String(state.scrubTarget === name));
    }
    const fps = state.reducedMotion
      ? '0 fps (reduced)'
      : state.animPlaying
        ? `${Math.round(60 * state.animSpeed)} fps · ${(4.666 / state.animSpeed).toFixed(2)}s`
        : 'Paused · Scrubbing';
    $('animTelemetry').textContent = fps;
    updateScrubberUi();
  }

  function updateScrubberUi() {
    const target = byName[state.scrubTarget] || byName.wait;
    const total = target.animFrames ? target.animFrames.length : 1;
    const idx = (state.animIndex[target.name] || 0) % total;
    const slider = $('animScrubber');
    slider.max = String(total - 1);
    slider.value = String(idx);

    const meta = target.animMeta && target.animMeta[idx];
    const pad = (n) => String(n).padStart(2, '0');
    const cycleSec = ((target.cycleMs || 4666) / 1000).toFixed(2);
    const timeSec = meta ? (meta.timeMs / 1000).toFixed(2) : '0.00';
    $('scrubFrameLabel').textContent = `Frame ${pad(idx + 1)} / ${pad(total)} · ${timeSec}s / ${cycleSec}s`;

    if (meta && meta.totalDeg != null) {
      $('scrubMorphLabel').textContent = `${meta.from} → ${meta.to} · ${meta.totalDeg}°`;
    } else if (meta && meta.phase) {
      $('scrubMorphLabel').textContent = `${meta.from} → ${meta.to} · ${meta.phase}`;
    } else {
      $('scrubMorphLabel').textContent = `${target.label}`;
    }

    document.querySelectorAll('#scrubberTargetControls button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.scrubTarget === state.scrubTarget));
    });
  }

  function setScrubFrame(targetName, nextIndex) {
    const c = byName[targetName];
    if (!c?.animFrames) return;
    const len = c.animFrames.length;
    const wrapped = ((nextIndex % len) + len) % len;
    state.animIndex[targetName] = wrapped;
    // Keep wait & progress phase-locked when scrubbing either loading indicator
    if (targetName === 'wait' || targetName === 'progress') {
      state.animIndex.wait = wrapped;
      state.animIndex.progress = wrapped;
      document.documentElement.style.setProperty('--cur-wait', cursorCssValue('wait', wrapped, 'wait'));
      document.documentElement.style.setProperty('--cur-progress', cursorCssValue('progress', wrapped, 'progress'));
    } else {
      document.documentElement.style.setProperty(
        `--cur-${targetName}`,
        cursorCssValue(targetName, wrapped, FALLBACKS[targetName] || 'auto'),
      );
    }
    renderAnimStages();
    if (state.selectedCursor === targetName || (state.selectedCursor === 'progress' && targetName === 'wait')) {
      renderInspector();
    }
    if (state.wallpaperCursor === targetName) {
      renderWallpaperStrips();
    }
  }

  function renderInstallGuide() {
    const slug = `M3E-${state.variant.slug}`;
    const themeName = `M3E ${state.variant.name}`;
    const scale = state.scale;
    const cliBuild = activeCliCommand();
    $('installActiveThemeLabel').textContent = slug;
    $('installActiveScaleLabel').textContent = `${scale}px`;

    const buildCard = (title, code) => `
      <div class="cmd-card">
        <div class="cmd-card-head">
          <span>${title}</span>
          <button type="button" class="m3-btn tonal small copy-cmd-btn" data-copy="${code.replace(/"/g, '&quot;')}">Copy</button>
        </div>
        <pre class="cmd-code">${code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>
      </div>`;

    $('panel-macos').innerHTML = `
      <div>
        <ol class="install-steps">
          <li>Install <strong>MaCursor</strong> (macOS 13+) and open its library window.</li>
          <li>Download <code>M3E-Cursors-macOS.zip</code> and double-click <code>${slug}.cursor</code> (or <code>${slug}-ReducedMotion.cursor</code>).</li>
          <li>Select <strong>M3E Cursor ${state.variant.name}</strong> and click <strong>Apply</strong>.</li>
          <li>Adjust size in <strong>MaCursor → Settings → Cursor Control → Cursor Scale</strong> (crisp up to 5× / 10× Retina).</li>
        </ol>
        <p class="install-note">Tip: Custom hex seeds can be built into a full MaCursor theme with <code>--add --build</code>.</p>
      </div>
      <div class="install-cmds">
        ${buildCard('Open theme in MaCursor (Terminal)', `open "dist/macos/${slug}.cursor"`)}
        ${buildCard('Generate & build custom seed for macOS', `${cliBuild} --add --build`)}
      </div>`;

    $('panel-windows').innerHTML = `
      <div>
        <ol class="install-steps">
          <li>Unzip <code>M3E-Cursors-Windows.zip</code> and open the <code>${slug}</code> folder.</li>
          <li>Right-click <code>install.inf</code> → <strong>Install</strong> (on Windows 11, open <em>Show more options</em> first).</li>
          <li>Open <strong>Settings → Bluetooth &amp; devices → Mouse → Additional mouse settings → Pointers</strong>.</li>
          <li>Choose <strong>${themeName}</strong> in the Scheme dropdown and click <strong>Apply</strong>.</li>
        </ol>
        <p class="install-note">Includes multi-DPI <code>.cur</code> (32–256 px) and animated <code>.ani</code> (32–128 px) assets for all 17 Windows roles.</p>
      </div>
      <div class="install-cmds">
        ${buildCard('Install .inf via PowerShell (Admin)', `rundll32.exe setupapi.dll,InstallHinfSection DefaultInstall 132 .\\${slug}\\install.inf`)}
        ${buildCard('Open Windows Mouse Pointers control panel', `control.exe main.cpl,,1`)}
      </div>`;

    $('panel-linux').innerHTML = `
      <div>
        <ol class="install-steps">
          <li>Extract <code>${slug}.tar.gz</code> into <code>~/.local/share/icons/</code> (creates <code>~/.local/share/icons/${slug}/</code>).</li>
          <li><strong>KDE Plasma:</strong> Open <em>System Settings → Colors &amp; Themes → Cursors → Install from File…</em> or run <code>plasma-apply-cursortheme</code>.</li>
          <li><strong>GNOME:</strong> Apply via GNOME Tweaks or run the <code>gsettings</code> command on the right.</li>
        </ol>
        <p class="install-note">Ships nominal Xcursor sizes 24, 32, 48, 64, and 96 px with full freedesktop alias coverage.</p>
      </div>
      <div class="install-cmds">
        ${buildCard('Extract into ~/.local/share/icons', `mkdir -p ~/.local/share/icons && tar -xzf ${slug}.tar.gz -C ~/.local/share/icons/`)}
        ${buildCard('Apply on GNOME', `gsettings set org.gnome.desktop.interface cursor-theme '${slug}'\ngsettings set org.gnome.desktop.interface cursor-size ${scale}`)}
        ${buildCard('Apply on KDE Plasma', `plasma-apply-cursortheme ${slug}`)}
      </div>`;

    $('panel-hyprland').innerHTML = `
      <div>
        <ol class="install-steps">
          <li>Extract <code>${slug}.tar.gz</code> into <code>~/.local/share/icons/</code> — each archive bundles native SVG <strong>Hyprcursor</strong> (<code>manifest.hl</code> + <code>hyprcursors/*.hlc</code>) alongside Xcursor fallbacks.</li>
          <li>Add both <code>HYPRCURSOR_*</code> and <code>XCURSOR_*</code> lines to <code>~/.config/hypr/hyprland.conf</code> so XWayland apps match seamlessly.</li>
          <li>Reload Hyprland or apply immediately with <code>hyprctl setcursor</code>.</li>
        </ol>
        <p class="install-note">Static cursors &amp; upload animations stay infinitely sharp SVG vectors at any HiDPI scale.</p>
      </div>
      <div class="install-cmds">
        ${buildCard('~/.config/hypr/hyprland.conf', `env = HYPRCURSOR_THEME,${slug}\nenv = HYPRCURSOR_SIZE,${scale}\nenv = XCURSOR_THEME,${slug}\nenv = XCURSOR_SIZE,${scale}`)}
        ${buildCard('Apply live with hyprctl', `hyprctl setcursor ${slug} ${scale}`)}
      </div>`;

    document.querySelectorAll('#installPanels .copy-cmd-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        copyText(btn.dataset.copy, 'Copied install command');
      });
    });
  }

  function renderInspector() {
    const c = byName[state.selectedCursor] || byName.arrow;
    const stage = $('inspectorStage');
    const idx = c.animFrames ? (state.animIndex[c.name] || 0) : 0;
    const svg = renderCursorMarkup(c, { size: 112, frameIdx: idx });
    const [hx, hy] = Color.scaleHotspot(c.hotspot, 112);
    stage.innerHTML = `${svg}<span class="hotspot-dot" style="left:${hx + 8}px;top:${hy + 8}px;display:block"></span>`;
    stage.style.cursor = cursorCssValue(c.name, idx, FALLBACKS[c.name] || 'auto');

    $('inspectorTitle').textContent = `${c.label} (${c.name})`;
    const [sHx, sHy] = Color.scaleHotspot(c.hotspot, state.scale);
    $('inspectorDesc').textContent = `Hotspot ${c.hotspot[0]}, ${c.hotspot[1]} pt → ${sHx}, ${sHy} px at ${state.scale}px`
      + (c.frames > 1 ? ` · ${c.frames} frames (${(c.cycleMs / 1000).toFixed(2)}s loop)` : ' · Static vector');

    const pills = [
      `Group: ${c.group}`,
      c.macosRoles.length ? `macOS: ${c.macosRoles.slice(0, 3).join(', ')}${c.macosRoles.length > 3 ? ` +${c.macosRoles.length - 3}` : ''}` : 'macOS: —',
      c.windowsRoles.length ? `Win: ${c.windowsRoles.map((w) => w.file).join(', ')}` : 'Win: —',
      c.linuxNames.length ? `Linux: ${c.linuxNames.slice(0, 3).join(', ')}${c.linuxNames.length > 3 ? ` +${c.linuxNames.length - 3}` : ''}` : 'Linux: —',
    ];
    $('inspectorMeta').innerHTML = pills.map((p) => `<span class="role-tag">${p}</span>`).join('');
    updatePaletteSelection();
  }

  function renderGroupFilters() {
    const groups = ['All', ...new Set(DATA.cursors.map((c) => c.group))];
    const wrap = $('groupFilterControls');
    wrap.innerHTML = '';
    for (const g of groups) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = g;
      btn.setAttribute('aria-pressed', String(state.groupFilter === g));
      btn.addEventListener('click', () => {
        state.groupFilter = g;
        renderGroupFilters();
        renderCursorMatrix();
      });
      wrap.appendChild(btn);
    }
  }

  function renderCursorMatrix() {
    const grid = $('cursorGrid');
    const q = state.search.trim().toLowerCase();
    const list = DATA.cursors.filter((c) => {
      if (state.groupFilter !== 'All' && c.group !== state.groupFilter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q)
        || c.label.toLowerCase().includes(q)
        || c.group.toLowerCase().includes(q)
        || c.linuxNames.some((n) => n.toLowerCase().includes(q))
        || c.macosRoles.some((r) => r.toLowerCase().includes(q));
    });

    grid.innerHTML = '';
    for (const c of list) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'cursor-card';
      card.setAttribute('aria-selected', String(state.selectedCursor === c.name));
      card.style.cursor = cursorCssValue(c.name, 0, FALLBACKS[c.name] || 'auto');

      const previewSize = Math.min(64, Math.max(24, state.scale));
      const [hx, hy] = Color.scaleHotspot(c.hotspot, previewSize);
      const offset = (68 - previewSize) / 2;
      const svg = renderCursorMarkup(c, { size: previewSize, frameIdx: 0 });
      card.innerHTML = `
        <span class="cursor-preview-wrap">
          ${svg}
          <span class="hotspot-dot" style="left:${offset + hx}px;top:${offset + hy}px"></span>
        </span>
        <span class="cursor-name">${c.label}${c.frames > 1 ? ' ●' : ''}</span>
        <span class="cursor-sub">${c.name}</span>`;

      card.addEventListener('click', () => {
        state.selectedCursor = c.name;
        renderInspector();
        document.querySelectorAll('.cursor-card').forEach((el) => el.setAttribute('aria-selected', 'false'));
        card.setAttribute('aria-selected', 'true');
      });
      grid.appendChild(card);
    }
  }

  function syncAll() {
    document.body.dataset.reducedMotion = String(state.reducedMotion);
    document.body.dataset.showHotspots = String(state.showHotspots);
    applyUiTheme();
    applyLiveCursors();
    updatePaletteSelection();
    renderWallpaperStrips();
    renderAnimStages();
    renderInstallGuide();
    renderInspector();
    renderCursorMatrix();
  }

  // ---- Controls wiring ----
  function wireSegmented(containerId, attr, onSelect) {
    const wrap = $(containerId);
    wrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || !wrap.contains(btn)) return;
      wrap.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      onSelect(btn.getAttribute(attr));
    });
  }

  wireSegmented('scaleControls', 'data-scale', (val) => {
    state.scale = Number(val);
    syncAll();
  });

  wireSegmented('themeControls', 'data-theme', (val) => {
    state.theme = val;
    syncAll();
  });

  wireSegmented('badgeControls', 'data-badge', (val) => {
    state.badgeTone = val;
    syncAll();
  });

  wireSegmented('hcRimControls', 'data-hc-rim', (val) => {
    state.highContrastRim = val === 'true';
    syncAll();
    showToast(state.highContrastRim ? 'High-Contrast Rim enabled (WCAG AAA)' : 'Standard M3E Rim restored');
  });

  wireSegmented('motionControls', 'data-motion', (val) => {
    state.reducedMotion = val === 'reduced';
    state.animPlaying = !state.reducedMotion;
    $('animPlayBtn').textContent = state.animPlaying ? 'Pause' : 'Play';
    $('animPlayBtn').setAttribute('aria-pressed', String(state.animPlaying));
    syncAll();
  });

  wireSegmented('wallpaperCursorControls', 'data-wp-cursor', (val) => {
    state.wallpaperCursor = val;
    renderWallpaperStrips();
  });

  wireSegmented('seedStyleControls', 'data-style', (val) => {
    state.customStyle = val;
    applyCustomSeed(state.customSeed);
  });

  wireSegmented('cssScopeControls', 'data-scope', (val) => {
    state.cssScope = val;
    updatePaletteSelection();
  });

  wireSegmented('scrubberTargetControls', 'data-scrub-target', (val) => {
    state.scrubTarget = val;
    renderAnimStages();
  });

  wireSegmented('animSpeedControls', 'data-speed', (val) => {
    state.animSpeed = Number(val);
    renderAnimStages();
  });

  $('hotspotToggle').addEventListener('click', (e) => {
    state.showHotspots = !state.showHotspots;
    e.currentTarget.setAttribute('aria-pressed', String(state.showHotspots));
    e.currentTarget.textContent = `Hotspots: ${state.showHotspots ? 'On' : 'Off'}`;
    document.body.dataset.showHotspots = String(state.showHotspots);
  });

  // Custom Hex Seed Studio
  function applyCustomSeed(hexStr) {
    const norm = Color.normalizeHex(hexStr);
    if (!norm) return;
    state.customSeed = norm;
    state.isCustom = true;
    state.variant = Color.deriveCustomVariant(norm, state.customStyle, `Seed ${norm.slice(1)}`);
    $('seedColorPicker').value = norm;
    $('seedHexInput').value = norm;
    syncAll();
  }

  $('seedColorPicker').addEventListener('input', (e) => applyCustomSeed(e.target.value));
  $('seedHexInput').addEventListener('input', (e) => {
    const norm = Color.normalizeHex(e.target.value);
    if (norm) applyCustomSeed(norm);
  });

  const SURPRISE_SEEDS = ['#5B4BDB', '#00838F', '#D84315', '#7B1FA2', '#2E7D32', '#C2185B', '#F9A825', '#1565C0', '#00695C', '#AD1457'];
  $('randomSeedBtn').addEventListener('click', () => {
    const pick = SURPRISE_SEEDS[Math.floor(Math.random() * SURPRISE_SEEDS.length)];
    applyCustomSeed(pick);
    showToast(`Derived M3E palette from ${pick}`);
  });

  $('copyCssSnippetBtn').addEventListener('click', () => {
    const css = activeCssExport();
    const label = state.cssScope === 'theme'
      ? `Copied full web CSS theme (${state.variant.name}, ${state.scale}px)`
      : `Copied CSS cursor snippet (${state.selectedCursor}, ${state.scale}px)`;
    copyText(css, label);
  });

  $('copyCliBtn').addEventListener('click', () => {
    copyText(activeCliCommand(), 'Copied CLI build command');
  });

  $('downloadCssBtn').addEventListener('click', () => {
    const css = Color.buildFullThemeCss(DATA.cursors, state.variant, {
      size: state.scale,
      badgeTone: state.badgeTone,
      highContrastRim: state.highContrastRim,
    });
    const blob = new Blob([css], { type: 'text/css' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `m3e-cursors-${state.variant.slug.toLowerCase()}-${state.scale}px.css`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(`Downloaded CSS theme (${state.scale}px)`);
  });

  $('demoActionBtn').addEventListener('click', () => showToast('Crisp click with exact fingertip hotspot!'));

  // Inspector download / copy
  $('downloadSvgBtn').addEventListener('click', () => {
    const c = byName[state.selectedCursor];
    const svg = renderCursorMarkup(c, { size: 32, frameIdx: state.animIndex[c.name] || 0 });
    const blob = new Blob([svg + '\n'], { type: 'image/svg+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `m3e-${state.variant.slug.toLowerCase()}-${c.name}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(`Downloaded ${c.name}.svg`);
  });

  $('copyCssBtn').addEventListener('click', () => {
    const c = byName[state.selectedCursor];
    const rule = Color.buildCursorCssSnippet(c, state.variant.colors, {
      size: state.scale,
      badgeTone: state.badgeTone,
      highContrastRim: state.highContrastRim,
      frameIdx: state.animIndex[c.name] || 0,
    });
    copyText(rule, `Copied CSS snippet for ${c.name}`);
  });

  $('cursorSearch').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderCursorMatrix();
  });

  // ---- Platform Install Guide Drawer & Accessible Tabs ----
  $('installDrawerToggle').addEventListener('click', (e) => {
    state.installOpen = !state.installOpen;
    $('installDrawerBody').hidden = !state.installOpen;
    e.currentTarget.setAttribute('aria-expanded', String(state.installOpen));
    e.currentTarget.textContent = state.installOpen ? 'Hide Guide' : 'Show Guide';
  });

  const installTabs = Array.from(document.querySelectorAll('#installTabs [role="tab"]'));
  function activateInstallTab(platform) {
    state.activePlatform = platform;
    for (const tab of installTabs) {
      const selected = tab.dataset.platform === platform;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = $(tab.getAttribute('aria-controls'));
      if (panel) panel.hidden = !selected;
    }
  }
  installTabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => activateInstallTab(tab.dataset.platform));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = installTabs[(idx + (e.key === 'ArrowRight' ? 1 : -1) + installTabs.length) % installTabs.length];
        activateInstallTab(next.dataset.platform);
        next.focus();
      }
    });
  });

  // ---- Interactive Draggable Chip (grab -> grabbing) ----
  const chip = $('draggableChip');
  const dragStage = $('dragStage');
  let dragOffset = null;

  chip.addEventListener('pointerdown', (e) => {
    const rect = chip.getBoundingClientRect();
    dragOffset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    chip.classList.add('dragging');
    chip.setPointerCapture(e.pointerId);
  });
  chip.addEventListener('pointermove', (e) => {
    if (!dragOffset) return;
    const stageRect = dragStage.getBoundingClientRect();
    const maxX = stageRect.width - chip.offsetWidth - 8;
    const maxY = stageRect.height - chip.offsetHeight - 8;
    const x = Math.max(8, Math.min(maxX, e.clientX - stageRect.left - dragOffset.x));
    const y = Math.max(8, Math.min(maxY, e.clientY - stageRect.top - dragOffset.y));
    chip.style.left = `${x}px`;
    chip.style.top = `${y}px`;
  });
  const endDrag = () => { dragOffset = null; chip.classList.remove('dragging'); };
  chip.addEventListener('pointerup', endDrag);
  chip.addEventListener('pointercancel', endDrag);

  // ---- Interactive 8-handle Resizable Box ----
  const rbox = $('resizableBox');
  const boxDims = $('boxDims');
  let resizeState = null;

  rbox.querySelectorAll('.rh').forEach((handle) => {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      resizeState = {
        dir: handle.dataset.dir,
        startX: e.clientX,
        startY: e.clientY,
        w: rbox.offsetWidth,
        h: rbox.offsetHeight,
      };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!resizeState) return;
      const dx = e.clientX - resizeState.startX;
      const dy = e.clientY - resizeState.startY;
      let w = resizeState.w;
      let h = resizeState.h;
      if (resizeState.dir.includes('e')) w += dx * 2;
      if (resizeState.dir.includes('w')) w -= dx * 2;
      if (resizeState.dir.includes('s')) h += dy * 2;
      if (resizeState.dir.includes('n')) h -= dy * 2;
      w = Math.max(120, Math.min(280, Math.round(w)));
      h = Math.max(82, Math.min(148, Math.round(h)));
      rbox.style.width = `${w}px`;
      rbox.style.height = `${h}px`;
      boxDims.textContent = `${w} × ${h} px`;
    });
    const endResize = () => { resizeState = null; };
    handle.addEventListener('pointerup', endResize);
    handle.addEventListener('pointercancel', endResize);
  });

  // ---- Interactive Split-Pane Divider ----
  const splitPane = $('splitPane');
  const splitDivider = $('splitDivider');
  const splitReadout = $('splitReadout');
  let splitDragging = false;

  splitDivider.addEventListener('pointerdown', (e) => {
    splitDragging = true;
    splitDivider.setPointerCapture(e.pointerId);
  });
  splitDivider.addEventListener('pointermove', (e) => {
    if (!splitDragging) return;
    const rect = splitPane.getBoundingClientRect();
    const pct = Math.max(25, Math.min(75, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    splitPane.style.setProperty('--split-x', `${pct}%`);
    splitReadout.textContent = `${pct}% / ${100 - pct}%`;
  });
  const endSplit = () => { splitDragging = false; };
  splitDivider.addEventListener('pointerup', endSplit);
  splitDivider.addEventListener('pointercancel', endSplit);

  // ---- Animated Motion Loop + Frame-by-Frame Scrubber ----
  function setAnimPlaying(playing) {
    state.animPlaying = playing;
    $('animPlayBtn').setAttribute('aria-pressed', String(playing));
    $('animPlayBtn').textContent = playing ? 'Pause' : 'Play';
    renderAnimStages();
  }

  $('animPlayBtn').addEventListener('click', () => {
    setAnimPlaying(!state.animPlaying);
  });

  document.querySelectorAll('[data-scrub-select]').forEach((tile) => {
    tile.addEventListener('click', () => {
      state.scrubTarget = tile.dataset.scrubSelect;
      renderAnimStages();
    });
    tile.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        state.scrubTarget = tile.dataset.scrubSelect;
        renderAnimStages();
      }
    });
  });

  $('animScrubber').addEventListener('input', (e) => {
    if (state.animPlaying) setAnimPlaying(false);
    setScrubFrame(state.scrubTarget, Number(e.target.value));
  });

  $('scrubPrevBtn').addEventListener('click', () => {
    if (state.animPlaying) setAnimPlaying(false);
    setScrubFrame(state.scrubTarget, (state.animIndex[state.scrubTarget] || 0) - 1);
  });

  $('scrubNextBtn').addEventListener('click', () => {
    if (state.animPlaying) setAnimPlaying(false);
    setScrubFrame(state.scrubTarget, (state.animIndex[state.scrubTarget] || 0) + 1);
  });

  document.querySelectorAll('[data-anim-hover]').forEach((el) => {
    el.addEventListener('pointerenter', () => { state.hoveredAnimCursor = el.dataset.animHover; });
    el.addEventListener('pointerleave', () => { state.hoveredAnimCursor = null; });
  });

  let lastTick = 0;
  function animLoop(ts) {
    if (state.animPlaying && !state.reducedMotion) {
      const interval = Math.max(40, Math.round(110 / state.animSpeed));
      if (ts - lastTick >= interval) {
        lastTick = ts;
        for (const name of ['wait', 'progress', 'upload']) {
          const c = byName[name];
          if (!c?.animFrames) continue;
          state.animIndex[name] = (state.animIndex[name] + 1) % c.animFrames.length;
        }
        renderAnimStages();
        if (state.hoveredAnimCursor) {
          const name = state.hoveredAnimCursor;
          document.documentElement.style.setProperty(
            `--cur-${name}`,
            cursorCssValue(name, state.animIndex[name], FALLBACKS[name] || 'auto'),
          );
        }
      }
    }
    requestAnimationFrame(animLoop);
  }

  // ---- Init ----
  $('statPalettes').textContent = `${DATA.variants.length} palettes`;
  $('statCursors').textContent = `${DATA.cursors.length} cursors`;
  document.querySelectorAll('#themeControls button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.theme === state.theme));
  });
  document.querySelectorAll('#motionControls button').forEach((b) => {
    b.setAttribute('aria-pressed', String((b.dataset.motion === 'reduced') === state.reducedMotion));
  });
  if (state.reducedMotion) {
    $('animPlayBtn').textContent = 'Play';
    $('animPlayBtn').setAttribute('aria-pressed', 'false');
  }

  renderPaletteSwatches();
  renderGroupFilters();
  syncAll();
  requestAnimationFrame(animLoop);
})();
