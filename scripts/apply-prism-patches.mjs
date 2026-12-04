#!/usr/bin/env node
/**
 * Idempotently applies GPL-3.0 local UX & performance patches to an installed
 * RMvdesi/obsidian-prism copy:
 *   1. vendor/periodic-picker/periodic-2d-picker.js:
 *      0ms model-selector click pass-through (keycap click still opens 2D picker).
 *   2. vendor/effort-slider/upstream-client.js:
 *      GPU clip-path slider drag (zero layout reflow / zero drag stutter) +
 *      bright brushed platinum-silver mono palette for slider & Claude dither.
 * Then validates syntax with `node --check`, clears `.bundle-cache.json`,
 * restarts ONLY the detached obsidian-prism daemon (never Antigravity.exe),
 * and hot-refreshes the live effort-slider stylesheet if CDP is active.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const dryRun = process.argv.includes('--dry-run');
const noRestart = process.argv.includes('--no-restart');
const prismDir = join(homedir(), '.gemini', 'config', 'plugins', 'obsidian-prism');

const pickerPath = join(prismDir, 'vendor', 'periodic-picker', 'periodic-2d-picker.js');
const sliderPath = join(prismDir, 'vendor', 'effort-slider', 'upstream-client.js');
const sliderCoexistPath = join(prismDir, 'vendor', 'effort-slider', 'slider-coexist.js');
const hostI18nPath = join(prismDir, 'vendor', 'host-i18n', 'host-i18n-runtime.js');
const rippleCorePath = join(prismDir, 'ripple-core.js');
const rippleHostPath = join(prismDir, 'home-ripple-host.js');
const rimCanvasPath = join(prismDir, 'prism-rim-canvas.js');
const convAuraPath = join(prismDir, 'conv-aura.js');
const mascotRigPath = join(prismDir, 'dual-mascot-rig.js');
const uiRuntimePath = join(prismDir, 'ui-runtime.js');
const teardownPath = join(prismDir, 'src', 'channels', 'teardown.cjs');

if (!existsSync(pickerPath) || !existsSync(sliderPath) || !existsSync(rippleCorePath) || !existsSync(rippleHostPath) || !existsSync(mascotRigPath) || !existsSync(uiRuntimePath)) {
  console.error(`[patch] obsidian-prism not found under ${prismDir}`);
  process.exit(1);
}

function readNormalized(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  return { text: raw.replace(/\r\n/g, '\n'), eol };
}

function writeWithEol(filePath, text, eol) {
  writeFileSync(filePath, eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text, 'utf8');
}

function replaceExact(src, target, replacement, label) {
  if (!src.includes(target)) {
    throw new Error(`Patch target not found (${label}). Upstream obsidian-prism version may have changed.`);
  }
  return src.replace(target, replacement);
}

// 1. Patch periodic-2d-picker.js (0ms normal trigger click)
let pickerChanged = false;
{
  const { text, eol } = readNormalized(pickerPath);
  const marker = 'Pass normal model-button clicks straight through';
  if (text.includes(marker)) {
    console.log('[patch] periodic-2d-picker.js already patched.');
  } else {
    const target = [
      '      sy.stopEv(ev); cancelHold(false); pendLpBtn = null; trailMs = 0; trailBtn = null;',
      '      if (br.setHoldTooltipSuppression) br.setHoldTooltipSuppression(doc, true);',
      '      if (br.suppressNativeTooltip) br.suppressNativeTooltip(doc, trig, true);',
      '      var sx = Number(ev.clientX) || 0, sy0 = Number(ev.clientY) || 0;',
      '      var st = {',
      '        btn: trig, wasOpen: Boolean(view), wasNativeMenuOpen: sy.isNativeMenuOpen(doc, trig, view ? view.rootEl : null),',
      "        pid: ev.pointerId !== undefined ? ev.pointerId : 1, pt: typeof ev.pointerType === 'string' && ev.pointerType ? ev.pointerType : 'mouse',",
      '        sx: sx, sy: sy0, lx: sx, ly: sy0, drifted: false, longP: false, ring: null, rTm: 0, oTm: 0,',
      '      };',
      '      hold = st;',
      '      st.rTm = setT(function () {',
      '        if (hold !== st || dead || isLock(trig)) { cancelHold(false); return; }',
      '        st.rTm = 0;',
      '        st.ring = sy.spawnHoldRing(doc, rt, sty, trig, reqRaf, HOLD_OPEN_MS, HOLD_RING_MS);',
      '        if (st.ring) ringOn = true;',
      '      }, HOLD_RING_MS);',
      '      st.oTm = setT(function () {',
      '        if (hold !== st || dead || isLock(trig)) { cancelHold(false); return; }',
      '        st.longP = true; pendLpBtn = trig; cancelHold(true); armSup(trig);',
      '        if (st.wasOpen) close(); else open(trig);',
      '      }, HOLD_OPEN_MS);',
    ].join('\n');

    const replacement = [
      '      // Local modification (GPL-3.0): Pass normal model-button clicks straight through',
      '      // to native Radix pointerdown (0ms open latency). Direct clicks on .ag-pp-mini-keycap',
      '      // (handled above) still open the 2D Periodic Model Picker immediately.',
      '      cancelHold(false); pendLpBtn = null; trailMs = 0; trailBtn = null;',
      '      if (view) close(true);',
      '      scheduleBadgeSync(80);',
      '      return;',
    ].join('\n');

    const updated = replaceExact(text, target, replacement, 'periodic-2d-picker pointerdown');
    if (dryRun) {
      console.log('[dry-run] Would patch periodic-2d-picker.js');
    } else {
      writeWithEol(pickerPath, updated, eol);
      pickerChanged = true;
      console.log('[patch] Patched periodic-2d-picker.js (0ms native menu open).');
    }
  }
}

// 2. Patch upstream-client.js (GPU clip-path slider drag + bright platinum-silver mono palette)
let sliderChanged = false;
{
  const { text, eol } = readNormalized(sliderPath);
  const marker = 'GPU clip-path slider drag perf + platinum white-silver mono palette';
  if (text.includes(marker)) {
    console.log('[patch] upstream-client.js already patched.');
  } else {
    let out = text;

    out = replaceExact(
      out,
      '"use strict";',
      '/* Local modifications (GPL-3.0): GPU clip-path slider drag perf + platinum white-silver mono palette */\n"use strict";',
      'header'
    );

    out = replaceExact(
      out,
      'var _ditherLightLut = null;\nfunction _getLightLut() {',
      [
        'var _ditherLightLut = null;',
        'var _ditherLightLutMono = null;',
        'function _getLightLut(isMono) {',
        'if (isMono) {',
        'if (_ditherLightLutMono) return _ditherLightLutMono;',
        'var mlut = [], mcl = function (v, a, b) { return v < a ? a : v > b ? b : (v + 0.5) | 0; };',
        'for (var mi = 0; mi < 256; mi += 1) {',
        'var mtv = (mi >> 5) / 7, mov = -36 + (((mi >> 2) & 7) / 7) * 86, mpv = (mi & 3) / 3;',
        'var base = 206 - 24 * mtv + mov + 14 * mpv;',
        'mlut.push("rgb(" + mcl(base - 4, 154, 246) + "," + mcl(base, 160, 248) + "," + mcl(base + 6, 168, 252) + ")");',
        '}',
        'return (_ditherLightLutMono = mlut);',
        '}',
      ].join('\n'),
      '_getLightLut'
    );

    out = replaceExact(
      out,
      'var wash = null, wKey = progress >= 1 ? w + "|" + (dark ? 1 : 0) : "";',
      'var isMono = resolvePrismAccentTone(null, null) === "mono";\nvar wash = null, wKey = progress >= 1 ? w + "|" + (dark ? 1 : 0) + "|" + (isMono ? 1 : 0) : "";',
      'paintDither wKey'
    );

    out = replaceExact(
      out,
      'var stops = dark\n? [[0, "rgba(112,78,162,0)"], [s1, "rgba(112,78,162,0)"], [s2, "rgba(118,84,169,0.3)"], [1, "rgba(116,84,170,0.75)"]]\n: [[0, "rgba(142,118,192,0)"], [s1, "rgba(142,118,192,0)"], [s2, "rgba(142,118,192,0.45)"], [1, "rgba(142,118,192,1)"]];',
      [
        'var stops = isMono',
        '? (dark',
        '? [[0, "rgba(203,213,225,0)"], [s1, "rgba(203,213,225,0)"], [s2, "rgba(226,232,240,0.42)"], [1, "rgba(248,250,252,0.82)"]]',
        ': [[0, "rgba(180,192,208,0)"], [s1, "rgba(180,192,208,0)"], [s2, "rgba(203,213,225,0.48)"], [1, "rgba(241,245,249,0.92)"]])',
        ': dark',
        '? [[0, "rgba(112,78,162,0)"], [s1, "rgba(112,78,162,0)"], [s2, "rgba(118,84,169,0.3)"], [1, "rgba(116,84,170,0.75)"]]',
        ': [[0, "rgba(142,118,192,0)"], [s1, "rgba(142,118,192,0)"], [s2, "rgba(142,118,192,0.45)"], [1, "rgba(142,118,192,1)"]];',
      ].join('\n'),
      'paintDither stops'
    );

    out = replaceExact(
      out,
      'var purple = dark ? "rgb(208,192,246)" : "rgb(150,130,205)";',
      'var purple = isMono ? (dark ? "rgb(241,245,249)" : "rgb(180,192,208)") : (dark ? "rgb(208,192,246)" : "rgb(150,130,205)");',
      'paintDither purple'
    );

    out = replaceExact(out, 'var lightLut = !dark ? _getLightLut() : null;', 'var lightLut = !dark ? _getLightLut(isMono) : null;', 'paintDither lightLut');
    out = replaceExact(out, 'ctx.fillStyle = "rgb(247,243,255)";', 'ctx.fillStyle = isMono ? "rgb(248,250,252)" : "rgb(247,243,255)";', 'paintDither highlight light');
    out = replaceExact(out, 'ctx.fillStyle = "rgb(220, 204, 255)";', 'ctx.fillStyle = isMono ? "rgb(248,250,252)" : "rgb(220, 204, 255)";', 'paintDither highlight dark');

    out = replaceExact(out, 'mono: ["#71717a", "#a1a1aa", "#d4d4d8", ""],', 'mono: ["#94a3b8", "#cbd5e1", "#eef2f6", ""],', 'TONE_PAL.mono');
    out = replaceExact(
      out,
      'if (tone === "mono") return p <= 0.05 ? "rgba(161, 161, 170, 0.22)" : lg + " rgba(113, 113, 122, 0.45) 0%, " + fillColorFor(p, start, end, false, "mono") + " 100%)";',
      'if (tone === "mono") return p <= 0.05 ? "rgba(203, 213, 225, 0.30)" : lg + " #94a3b8 0%, #cbd5e1 46%, " + fillColorFor(p, start, end, false, "mono") + " 100%)";',
      'fillBackgroundFor mono'
    );

    const silverSliderCss =
      'var SLIDER_CSS = "@keyframes ces-sweep{0%{transform:translateX(100%)}100%{transform:translateX(-100%)}}@keyframes ces-star-sweep{0%{transform:translate3d(0,0,0);opacity:0}6%,94%{opacity:1}100%{transform:translate3d(-100%,0,0);opacity:0}}.ces-inline,.ces-root,.ces-track,.ces-ag-section,.ces-ag-effort-row{box-sizing:border-box}.ces-inline,.ces-root,.ces-ag-section{user-select:none!important;-webkit-user-select:none!important;-webkit-tap-highlight-color:transparent!important}.ces-inline{width:100%;padding-top:6px}.ces-root{position:relative;width:100%;outline:none!important;box-shadow:none!important}.ces-track{position:relative;contain:layout paint;width:100%;height:28px;border-radius:999px;background:rgba(148,163,184,.22);box-shadow:inset 0 1px 2px rgba(15,23,42,.18),inset 0 0 0 1px rgba(148,163,184,.22);cursor:pointer;touch-action:none;transition:opacity .15s,box-shadow .2s}.ces-root[data-energy=\'1\'] .ces-track{box-shadow:0 0 calc(var(--ces-energy,0) * 16px) rgba(203,213,225,.68),inset 0 1px 2px rgba(15,23,42,.16)}.ces-root[data-ces-dragging=\'1\'] :is(.ces-track,.ces-energy,.ces-stars,.ces-tick){transition:none!important}.ces-root[data-energy=\'0\'] .ces-star,.ces-root[data-energy=\'0\'] .ces-energy__sweep{animation-play-state:paused}.ces-track.is-locked{opacity:.45;cursor:not-allowed;filter:saturate(.25)}.ces-fill,.ces-energy,.ces-stars{position:absolute;inset:0;width:100%;border-radius:999px;clip-path:inset(0 calc(100% - var(--ces-fill,14px)) 0 0);will-change:clip-path,opacity;pointer-events:none}.ces-fill{background:var(--ces-fill-bg,#cbd5e1);overflow:hidden}.ces-energy{overflow:hidden;opacity:var(--ces-energy,0);transition:opacity .16s;background:linear-gradient(90deg,#8895a7,#bcc7d6 34%,#e2e8f0 68%,#f8fafc)}.ces-energy__sweep{position:absolute;inset:0;background:linear-gradient(100deg,transparent 16%,rgba(255,255,255,.72) 50%,transparent 84%);transform:translateX(100%);animation:ces-sweep 2.4s linear infinite;pointer-events:none}.ces-stars{opacity:var(--ces-star-opacity,0);transition:opacity .16s;overflow:hidden}.ces-star{position:absolute;left:0;right:0;height:3px;margin-top:-1.5px;pointer-events:none;animation:ces-star-sweep linear infinite}.ces-star__dot{position:absolute;left:100%;top:0;width:3px;height:3px;margin-left:-1.5px;border-radius:50%;background:#ffffff;box-shadow:0 0 6px rgba(255,255,255,1),0 0 10px rgba(226,232,240,.92);opacity:var(--ces-b,1);transform:scale(var(--ces-b,1))}.ces-ticks{position:absolute;inset:0;pointer-events:none}.ces-tick{position:absolute;top:50%;width:3px;height:3px;margin:-1.5px 0 0 -1.5px;border-radius:50%;background:rgba(255,255,255,.42);pointer-events:none;transition:background-color .12s}.ces-tick.is-on{background:rgba(255,255,255,.90)}.ces-tick.is-dim{background:rgba(255,255,255,.35)}.ces-knob{position:absolute;top:50%;left:var(--ces-fill,14px);width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;background:linear-gradient(180deg,#ffffff 0%,#f8fafc 100%);box-shadow:0 2px 6px rgba(15,23,42,.24),0 0 0 1px rgba(148,163,184,.38);will-change:transform,left;pointer-events:none}.ces-root[data-ces-dragging=\'1\'] .ces-knob{will-change:transform}.ces-root[data-theme=\'claude\'] .ces-stars,.ces-root[data-theme=\'claude\'] .ces-energy{display:none!important}.ces-root[data-theme=\'claude\'] .ces-track{background:rgba(148,163,184,.20);box-shadow:inset 0 1px 2px rgba(15,23,42,.18),inset 0 0 0 1px rgba(255,255,255,.14)}.ces-root[data-theme=\'claude\'][data-energy=\'1\'] .ces-track{box-shadow:0 0 16px rgba(203,213,225,.62),inset 0 1px 2px rgba(15,23,42,.16)}.ces-root[data-theme=\'claude\'] .ces-knob{width:24px;height:30px;margin:-15px 0 0 -12px;border-radius:7px;box-shadow:0 2px 6px rgba(15,23,42,.26),0 0 0 1px rgba(148,163,184,.38);display:flex;align-items:center;justify-content:center}.ces-knob-notch{display:none;width:2px;height:10px;border-radius:999px;background:rgba(100,116,139,.42)}.ces-root[data-theme=\'claude\'] .ces-knob-notch{display:block}.ces-claude-canvas{position:absolute;left:0;top:0;border-radius:14px 0 0 14px;display:none;pointer-events:none}.ces-root[data-theme=\'claude\'][data-energy=\'1\'] .ces-claude-canvas{display:block}@keyframes ces-claude-rise{0%{transform:translateY(20%) scale(.98);opacity:.15}60%{opacity:1}85%{transform:translateY(-2%) scale(1.01)}100%{transform:none;opacity:1}}.ces-ag-effort-value:is(.is-claude-changing,.ces-text-rise){animation:ces-claude-rise .24s cubic-bezier(.2,.85,.25,1)}[data-testid=\'model-selector-panel\'].ces-ag-panel-enhanced{max-height:26rem!important}.ces-ag-section,.ces-ag-effort-row,.ces-track{outline:none!important}.ces-ag-section,.ces-ag-effort-row{display:flex;flex-direction:column;width:100%}.ces-ag-section{flex-shrink:0}.ces-ag-effort-row{padding:6px 8px 8px;border-radius:6px;transition:box-shadow .2s,background-color .2s}.ces-ag-effort-row:hover{background:rgba(148,163,184,.08)}.ces-ag-effort-row[data-ces-max=\'true\'],[data-ces-effort-row=\'true\'][data-ces-max=\'true\']{box-shadow:inset 0 0 0 1px rgba(203,213,225,.56),0 0 14px -3px rgba(203,213,225,.48)!important;background:rgba(226,232,240,.10)}.ces-ag-effort-head{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:18px;padding:1px 0;font-size:12px;line-height:16px;overflow-y:clip;overflow-clip-margin:10px}.ces-ag-effort-title{display:inline-flex;align-items:center;gap:6px;color:inherit;font-weight:500;opacity:.9}.ces-ag-effort-value{position:relative;z-index:1;display:inline-block;font-size:12px;font-weight:600;transition:color .15s}.ces-ag-effort-value::before,.ces-ag-effort-value::after{content:\'\';position:absolute;border-radius:999px;pointer-events:none;opacity:0;z-index:-1}.ces-ag-effort-value::before{inset:-4px -8px;background:radial-gradient(ellipse,rgba(255,255,255,.72),var(--ces-glow-color,rgba(226,232,240,.72)) 48%,transparent 76%)}.ces-ag-effort-value::after{top:50%;left:50%;width:52px;height:26px;transform:translate(-50%,-50%) scale(.6);background:radial-gradient(ellipse,var(--ces-glow-color,rgba(241,245,249,.86)),var(--ces-glow-color,rgba(203,213,225,.48)) 45%,transparent 75%);filter:blur(8px)}@keyframes ces-glow-flash{0%{opacity:.95;transform:translate(-50%,-50%) scale(.65)}25%{opacity:1;transform:translate(-50%,-50%) scale(1.18)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.55)}}@keyframes ces-text-bloom{0%{opacity:.85;transform:scale(.92)}30%{opacity:1;transform:scale(1.12)}100%{opacity:0;transform:scale(1.24)}}.ces-ag-effort-value.is-glowing::before{animation:ces-text-bloom .4s cubic-bezier(.16,1,.3,1) forwards}.ces-ag-effort-value.is-glowing::after{animation:ces-glow-flash .4s cubic-bezier(.16,1,.3,1) forwards}@media (prefers-reduced-motion:reduce){:root:not([data-ag-cs-ignore-rm=\'1\']) :is(.ces-panel-shaking,.ces-ag-effort-value.is-glowing,.ces-ag-effort-value.is-glowing::before,.ces-ag-effort-value.is-glowing::after,.ces-ag-effort-value.ces-text-rise,.ces-ag-effort-value.is-claude-changing){animation:none!important}}html[data-ces-slider-ready=\'1\'] [data-ces-hide-panel=\'1\'],html[data-ces-slider-ready=\'1\'] [data-ag-cs-orch-l3=\'1\']{display:none!important;visibility:hidden!important;pointer-events:none!important;opacity:0!important}html[data-ces-slider-ready=\'1\'] [role=\'menuitem\'][data-ces-effort-group-item=\'1\']>span.shrink-0:last-child,html[data-ces-slider-ready=\'1\'] [data-ces-orch-row=\'1\']>svg:last-child:not(:first-child):not(.lucide-check),html[data-ces-slider-ready=\'1\'] [data-ces-orch-row=\'1\']>span[data-ces-has-icon=\'1\']:last-child:not(:first-child),html[data-ces-slider-ready=\'1\'] [data-ces-orch-row=\'1\']>:is(div,span):last-child>svg:last-child:not(.lucide-check){display:none!important}html[data-ces-slider-ready=\'1\'] [role=\'menuitem\'][data-ces-effort-group-item=\'1\']>.group-hover\\\\:hidden{display:flex!important}[role=\'menuitem\'][data-ces-model-selected=\'true\'],[data-ces-orch-row=\'1\'][data-ces-model-selected=\'true\']{background:rgba(148,163,184,.14)}.ces-set{position:fixed;z-index:2147483646;width:268px;padding:12px;border-radius:10px;background:rgba(24,24,28,.96);color:#f4f4f6;border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 32px rgba(0,0,0,.55);backdrop-filter:blur(12px);font-family:system-ui,-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;font-size:12px;box-sizing:border-box;user-select:none}.ces-set-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,.08);font-weight:600;font-size:12.5px}.ces-set-ver{font-size:11px;font-weight:400;opacity:.55}.ces-set-group{margin-bottom:10px}.ces-set-label{margin-bottom:5px;font-size:11px;opacity:.72}.ces-set-opts{display:flex;gap:4px}.ces-set-opt{flex:1;padding:5px 6px;border-radius:6px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:#d4d4d8;font-size:11.5px;cursor:pointer;text-align:center;transition:background-color .12s ease,border-color .12s ease,color .12s ease}.ces-set-opt:hover{background:rgba(255,255,255,.1);color:#fff}.ces-set-opt.is-on{background:rgba(241,245,249,.26);border-color:rgba(248,250,252,.78);color:#fff;font-weight:600}.ces-set-actions{display:flex;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08)}.ces-set-btn{flex:1;padding:5px 8px;border-radius:6px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#e4e4e7;font-size:11px;cursor:pointer}.ces-set-btn:hover{background:rgba(255,255,255,.14)}[data-testid=\'model-selector-panel\'] .ces-ag-section[data-effort-slot=\'true\']{grid-template-rows:auto auto}[data-testid=\'model-selector-panel\'] .ces-ag-section[data-effort-slot=\'true\']>[role=\'separator\']{grid-row:1;grid-column:1}[data-testid=\'model-selector-panel\'] .ces-ag-section[data-effort-slot=\'true\']>:is(.ces-ag-effort-row,[data-testid=\'orchestrator-effort-bar\']){grid-row:2!important;grid-column:1!important}html[data-ag-cs-style][data-ag-cs-win-blur=\'1\'] :is(.ces-star,.ces-energy__sweep){animation-play-state:paused!important}html[data-ag-cs-style][data-ag-cs-perf-mode=\'performance\'] :is(.ces-star,.ces-energy__sweep){animation-timing-function:steps(24)!important}html[data-ag-cs-style]:is([data-ag-cs-win-blur=\'1\'],[data-ag-cs-perf-mode=\'performance\'],[data-ag-cs-motion=\'off\']) .ces-set{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:rgba(24,24,28,.99)}";';

    if (!/^var SLIDER_CSS = ".*";$/m.test(out)) {
      throw new Error('SLIDER_CSS line not found in upstream-client.js');
    }
    out = out.replace(/^var SLIDER_CSS = ".*";$/m, () => silverSliderCss);

    out = replaceExact(
      out,
      'function applyVisualPct(snap, effectivePct, showIdx) {\nlastSnap = snap;\nvar p = clamp01(effectivePct), count = snap.count, safeIdx = Math.max(0, Math.min(Math.max(0, count - 1), showIdx));\nvar levelItem = snap.levels[safeIdx], label = levelItem ? levelItem.label : "", theme = snap.theme || "codex";\n_sa(rootEl, "data-theme", theme);',
      'var _starsInited = false;\nfunction applyVisualPct(snap, effectivePct, showIdx) {\nlastSnap = snap;\nvar p = clamp01(effectivePct), count = snap.count, safeIdx = Math.max(0, Math.min(Math.max(0, count - 1), showIdx));\nvar levelItem = snap.levels[safeIdx], label = levelItem ? levelItem.label : "", theme = snap.theme || "codex";\nif (!dragging) {\n_sa(rootEl, "data-theme", theme);',
      'applyVisualPct start'
    );

    out = replaceExact(
      out,
      'if (snap.locked) { if (!trackEl.classList.contains("is-locked")) trackEl.classList.add("is-locked"); }\nelse if (trackEl.classList.contains("is-locked")) trackEl.classList.remove("is-locked");\nvar curTone = resolvePrismAccentTone(doc, win), motOff = isPrismMotionOff(doc, win);\nvar offsetCss = knobOffsetOf(p, KNOB_RADIUS), fillBg = fillBackgroundFor(p, snap.energyStart, snap.energyEnd, snap.isClaude, curTone);\nif (offsetCss !== _lastFillCss) { _lastFillCss = offsetCss; trackEl.style.setProperty("--ces-fill", offsetCss); fillEl.style.setProperty("--ces-fill", offsetCss); energyEl.style.setProperty("--ces-fill", offsetCss); starsEl.style.setProperty("--ces-fill", offsetCss); knobEl.style.setProperty("--ces-fill", offsetCss); }\nif (fillBg !== _lastFillBg) { _lastFillBg = fillBg; trackEl.style.setProperty("--ces-fill-bg", fillBg); }\nvar kW = dragging ? (_dLW || trackEl.clientWidth || (dragTrackRect && dragTrackRect.width) || 0) : 0;',
      [
        'if (snap.locked) { if (!trackEl.classList.contains("is-locked")) trackEl.classList.add("is-locked"); }',
        'else if (trackEl.classList.contains("is-locked")) trackEl.classList.remove("is-locked");',
        '}',
        'var curTone = resolvePrismAccentTone(doc, win), motOff = isPrismMotionOff(doc, win);',
        'var kW = dragging ? (_dLW || trackEl.clientWidth || (dragTrackRect && dragTrackRect.width) || 0) : 0;',
        'var offsetCss = kW > 0 ? (KNOB_RADIUS + (kW - KNOB_RADIUS * 2) * p).toFixed(1) + "px" : knobOffsetOf(p, KNOB_RADIUS);',
        'var fillBg = fillBackgroundFor(p, snap.energyStart, snap.energyEnd, snap.isClaude, curTone);',
        'if (offsetCss !== _lastFillCss) { _lastFillCss = offsetCss; rootEl.style.setProperty("--ces-fill", offsetCss); }',
        'if (fillBg !== _lastFillBg) { _lastFillBg = fillBg; trackEl.style.setProperty("--ces-fill-bg", fillBg); }',
      ].join('\n'),
      'applyVisualPct fill'
    );

    out = replaceExact(
      out,
      [
        'if (Math.abs(energy - _lastEng) > 1e-5 || slowdown !== _lastSlow) {',
        '_lastEng = energy; _lastSlow = slowdown;',
        '_sa(rootEl, "data-energy", energy > 0 ? "1" : "0");',
        'var eStr = String(Math.round(energy * 1000) / 1000);',
        'rootEl.style.setProperty("--ces-energy", eStr);',
        'trackEl.style.setProperty("--ces-energy", eStr);',
        'energyEl.style.setProperty("--ces-energy", eStr);',
        'var slo = String(starLayerOpacityFor(energy)), vc = Math.round(energy * PARTICLES.length), sf = speedFor(p, snap.energyStart);',
        'trackEl.style.setProperty("--ces-star-opacity", slo);',
        'starsEl.style.setProperty("--ces-star-opacity", slo);',
        'starsEl.style.opacity = slo;',
        'starsEl.setAttribute("data-count", String(vc));',
        'for (var i = 0; i < starNodes.length; i += 1) {',
        'var st = starNodes[i].el.style, dur = starDurationFor(i, sf) * slowdown;',
        'st.display = i < vc ? "" : "none";',
        'st.animationDuration = dur.toFixed(3) + "s";',
        'st.animationDelay = starDelayFor(i, dur).toFixed(3) + "s";',
        '}',
        '}',
      ].join('\n'),
      [
        'if (!_starsInited || slowdown !== _lastSlow) {',
        '_starsInited = true; _lastSlow = slowdown;',
        'for (var i = 0; i < starNodes.length; i += 1) {',
        'var st0 = starNodes[i].el.style, dur0 = starDurationFor(i, 1.35) * slowdown;',
        'st0.display = "";',
        'st0.animationDuration = dur0.toFixed(3) + "s";',
        'st0.animationDelay = starDelayFor(i, dur0).toFixed(3) + "s";',
        '}',
        '}',
        'if (Math.abs(energy - _lastEng) > 0.008) {',
        '_lastEng = energy;',
        '_sa(rootEl, "data-energy", energy > 0.005 ? "1" : "0");',
        'var eStr = energy.toFixed(3);',
        'rootEl.style.setProperty("--ces-energy", eStr);',
        'var slo = String(starLayerOpacityFor(energy));',
        'rootEl.style.setProperty("--ces-star-opacity", slo);',
        'starsEl.style.opacity = slo;',
        '}',
      ].join('\n'),
      'applyVisualPct stars'
    );

    out = replaceExact(
      out,
      'var snap = readSeatSnapshot(), m = ensureMotion(snap), params = motionParamsForMode(motionMode(win, null, doc));',
      'var snap = lastSnap || readSeatSnapshot(), m = ensureMotion(snap), params = motionParamsForMode(motionMode(win, null, doc));',
      'stepFrame lastSnap'
    );

    out = replaceExact(
      out,
      'if (valEl.style && valEl.style.setProperty) valEl.style.setProperty("--ces-glow-color", isClaude ? "rgba(196, 181, 253, 0.9)" : "rgba(168, 85, 247, 0.9)");',
      'var isMonoTone = resolvePrismAccentTone(doc, win) === "mono";\nif (valEl.style && valEl.style.setProperty) valEl.style.setProperty("--ces-glow-color", isMonoTone ? "rgba(203, 213, 225, 0.85)" : isClaude ? "rgba(196, 181, 253, 0.9)" : "rgba(168, 85, 247, 0.9)");',
      'triggerMaxEffects mono glow'
    );

    if (dryRun) {
      console.log('[dry-run] Would patch upstream-client.js');
    } else {
      writeWithEol(sliderPath, out, eol);
      sliderChanged = true;
      console.log('[patch] Patched upstream-client.js (GPU clip-path drag + platinum-silver mono palette).');
    }
  }
}

// 3. Patch ripple-core.js (LUT boostSpeeds, click source cap, GPU-mode zero CPU cloud noise, CFL-safe 1/400 step)
let rippleCoreChanged = false;
{
  const { text, eol } = readNormalized(rippleCorePath);
  const marker = 'BOOST_EXP_LUT';
  if (text.includes(marker)) {
    console.log('[patch] ripple-core.js already patched.');
  } else {
    let out = text;
    out = replaceExact(
      out,
      '  const WAVE_STEP = 1 / 600;',
      [
        '  /* Local modifications (GPL-3.0): smooth rapid-click ripple perf (LUT boostSpeeds, click source cap, GPU-mode zero CPU cloud noise) */',
        '  const WAVE_STEP = 1 / 400;',
        '  const BOOST_EXP_LUT = new Float32Array(257);',
        '  for (let i = 0; i <= 256; i++) BOOST_EXP_LUT[i] = M.exp(-M.sqrt(i / 256) * 2.8);',
      ].join('\n'),
      'ripple-core WAVE_STEP + LUT'
    );
    out = replaceExact(
      out,
      '    let baseSpeedPrimed = false;\n    let actC0 = columns;',
      '    let baseSpeedPrimed = false;\n    let lastBoostC = -999, lastBoostR = -999;\n    let actC0 = columns;',
      'ripple-core lastBoost vars'
    );
    out = replaceExact(
      out,
      [
        '    function boostSpeeds(column, row, reachPx, boost, falloff) {',
        '      primeFarBaseline();',
        '      const maxSq = reachPx * reachPx, rC = M.ceil(reachPx / cellWidth), rR = M.ceil(reachPx / cellHeight);',
        '      const r0 = M.max(0, row - rR), r1 = M.min(rows - 1, row + rR), c0 = M.max(0, column - rC), c1 = M.min(columns - 1, column + rC);',
        '      for (let r = r0; r <= r1; r++) {',
        '        const dy = (r - row) * cellHeight, dy2 = dy * dy, rB = r * columns;',
        '        for (let c = c0; c <= c1; c++) {',
        '          const dx = (c - column) * cellWidth, d2 = dx * dx + dy2;',
        '          if (d2 > maxSq) continue;',
        '          const cell = rB + c, sp = (RIPPLE.speedFar + boost * M.exp(-M.sqrt(d2) / falloff)) * speedFactor[cell], sq = sp * sp;',
        '          if (sq > speedSquared[cell]) speedSquared[cell] = sq;',
        '        }',
        '      }',
        '    }',
        '    const raiseSpeeds = (c, r) => boostSpeeds(c, r, RIPPLE.speedFalloff * 4.6, RIPPLE.speedNear - RIPPLE.speedFar, RIPPLE.speedFalloff);',
        '    const raiseWakeSpeeds = (c, r, sn) => boostSpeeds(c, r, RIPPLE.speedFalloff * 0.65, (RIPPLE.speedNear - RIPPLE.speedFar) * (0.14 + 0.14 * sn), RIPPLE.speedFalloff * 0.55);',
      ].join('\n'),
      [
        '    function boostSpeeds(column, row, reachPx, boost, falloff, useLut) {',
        '      primeFarBaseline();',
        '      const maxSq = reachPx * reachPx, invMaxSq = maxSq > 0 ? 256 / maxSq : 0;',
        '      const rC = M.ceil(reachPx / cellWidth), rR = M.ceil(reachPx / cellHeight);',
        '      const r0 = M.max(0, row - rR), r1 = M.min(rows - 1, row + rR), c0 = M.max(0, column - rC), c1 = M.min(columns - 1, column + rC);',
        '      const far = RIPPLE.speedFar;',
        '      for (let r = r0; r <= r1; r++) {',
        '        const dy = (r - row) * cellHeight, dy2 = dy * dy, rB = r * columns;',
        '        for (let c = c0; c <= c1; c++) {',
        '          const dx = (c - column) * cellWidth, d2 = dx * dx + dy2;',
        '          if (d2 > maxSq) continue;',
        '          const cell = rB + c;',
        '          const k = useLut ? BOOST_EXP_LUT[(d2 * invMaxSq + 0.5) | 0] : M.exp(-M.sqrt(d2) / falloff);',
        '          const sp = (far + boost * k) * speedFactor[cell], sq = sp * sp;',
        '          if (sq > speedSquared[cell]) speedSquared[cell] = sq;',
        '        }',
        '      }',
        '    }',
        '    const raiseSpeeds = (c, r) => {',
        '      if (moving && baseSpeedPrimed && M.abs(c - lastBoostC) <= 6 && M.abs(r - lastBoostR) <= 4) return;',
        '      lastBoostC = c; lastBoostR = r;',
        '      boostSpeeds(c, r, RIPPLE.speedFalloff * 2.8, RIPPLE.speedNear - RIPPLE.speedFar, RIPPLE.speedFalloff, true);',
        '    };',
        '    const raiseWakeSpeeds = (c, r, sn) => boostSpeeds(c, r, RIPPLE.speedFalloff * 0.65, (RIPPLE.speedNear - RIPPLE.speedFar) * (0.14 + 0.14 * sn), RIPPLE.speedFalloff * 0.55, false);',
      ].join('\n'),
      'ripple-core boostSpeeds'
    );
    out = replaceExact(
      out,
      '        baseSpeedPrimed = false;\n        actC0 = columns;',
      '        baseSpeedPrimed = false;\n        lastBoostC = -999;\n        lastBoostR = -999;\n        actC0 = columns;',
      'ripple-core reset lastBoost'
    );
    out = replaceExact(
      out,
      [
        '        const delay = nP(o?.delay, 0);',
        '        sources.push({',
        '          column: c,',
        '          row: r,',
        '          time: 0,',
        '          delay,',
        '          duration,',
        '          radiusScale,',
        '          amplitudeScale: baseAmp * injectGain(),',
        '          frequency,',
        '          skimmer: false,',
        '        });',
        '        load += loadWeight;',
        '        moving = true;',
      ].join('\n'),
      [
        '        const delay = nP(o?.delay, 0);',
        '        const ampScaled = baseAmp * injectGain();',
        '        if (delay === 0) {',
        '          let clickCount = 0, oldestClick = -1;',
        '          for (let i = 0; i < sources.length; i++) {',
        '            const s = sources[i];',
        '            if (s.skimmer) continue;',
        '            clickCount++;',
        '            if (oldestClick < 0) oldestClick = i;',
        '            if (s.delay === 0 && s.time < 0.065 && M.abs(s.column - c) <= 4 && M.abs(s.row - r) <= 2) {',
        '              s.column = c; s.row = r; s.time = 0;',
        '              s.amplitudeScale = M.min(1.6, M.max(s.amplitudeScale, ampScaled) * 1.08);',
        '              load = M.min(4, load + loadWeight * 0.5);',
        '              moving = true;',
        '              return;',
        '            }',
        '          }',
        '          if (clickCount >= 6 && oldestClick >= 0) sources.splice(oldestClick, 1);',
        '        }',
        '        sources.push({',
        '          column: c,',
        '          row: r,',
        '          time: 0,',
        '          delay,',
        '          duration,',
        '          radiusScale,',
        '          amplitudeScale: ampScaled,',
        '          frequency,',
        '          skimmer: false,',
        '        });',
        '        load = M.min(5, load + loadWeight);',
        '        moving = true;',
      ].join('\n'),
      'ripple-core click source cap'
    );
    out = replaceExact(
      out,
      '        const needCpuCloud = !isGpuMod || waveActive || glowing || burst > 0;\n        const drift = needCpuCloud ? M.floor((seconds * RIPPLE.cloudDrift) / cellWidth) : 0;',
      '        const needCpuCloud = !isGpuMod;\n        const drift = needCpuCloud ? M.floor((seconds * RIPPLE.cloudDrift) / cellWidth) : 0;',
      'ripple-core skip GPU CPU cloud'
    );
    out = replaceExact(
      out,
      '            let alpha = isGpuMod && lit === 0 ? idleAlpha : idleAlpha * (colClouds[column] || (colClouds[column] = cloudColumn(column + drift)))[row] * breath;',
      '            let alpha = isGpuMod ? (lit === 0 ? idleAlpha : idleAlpha * (0.72 + 0.28 * patch[cell]) * breath) : idleAlpha * (colClouds[column] || (colClouds[column] = cloudColumn(column + drift)))[row] * breath;',
      'ripple-core lit alpha without cloudColumn'
    );
    if (dryRun) {
      console.log('[dry-run] Would patch ripple-core.js');
    } else {
      writeWithEol(rippleCorePath, out, eol);
      rippleCoreChanged = true;
      console.log('[patch] Patched ripple-core.js (LUT boostSpeeds + click cap + zero GPU CPU-cloud noise).');
    }
  }
}

// 4. Patch home-ripple-host.js (unlock smooth 60fps vsync + defer drawFrame during 650ms conversation switch)
let rippleHostChanged = false;
{
  const { text, eol } = readNormalized(rippleHostPath);
  let out = text;
  let hostDirty = false;
  if (out.includes('activeConvWave')) {
    console.log('[patch] home-ripple-host.js 60fps vsync already patched.');
  } else {
    const target = [
      '      const minGap = (!isC() || st.convLevel === \'full\') && (wv?.active?.() || (as.active && lsa > 0 && now - lsa < 650) || (tideAt > 0 && now - tideAt < 480)) ? (isC() ? max(16, rawGap) : rawGap) : max(33, rawGap);',
      '      if (!still && drawn && !f1 && minGap > 0 && lastDraw > 0 && now - lastDraw < minGap && !hP()) {',
      '        const rem = minGap - (now - lastDraw);',
      '        if (isST() && rem > max(8, vsDt + 2)) { timer = cT(timer); timer = ST(() => { timer = 0; wake(); }, max(4, ceil(rem))); } else wake();',
      '        return;',
      '      }',
      '      lastDraw = now;',
      '      const dt = still ? 0 : wSlp ? min(16, max(0, now - prev)) : cl(now - prev, 0, 50);',
      '      aT = aT === null ? now : aT + dt; wSlp = 0;',
      '      if (cv) wv.advance(still ? 0 : cl(dt / 1000, 0, 0.05), 12);',
    ].join('\n');
    const replacement = [
      '      // Local modification (GPL-3.0): unlock smooth 60fps vsync during active conv ripples in medium mode (no 30fps setTimeout stutter)',
      '      const activeConvWave = isC() && (st.convLevel === \'full\' || st.convLevel === \'medium\') && Boolean(wv?.active?.());',
      '      const minGap = (activeConvWave || ((!isC() || st.convLevel === \'full\') && (wv?.active?.() || (as.active && lsa > 0 && now - lsa < 650) || (tideAt > 0 && now - tideAt < 480)))) ? (isC() ? max(15, rawGap) : rawGap) : max(33, rawGap);',
      '      if (!still && drawn && !f1 && minGap > 0 && lastDraw > 0 && now - lastDraw < minGap && !hP()) {',
      '        const rem = minGap - (now - lastDraw);',
      '        if (!activeConvWave && isST() && rem > max(8, vsDt + 2)) { timer = cT(timer); timer = ST(() => { timer = 0; wake(); }, max(4, ceil(rem))); } else wake();',
      '        return;',
      '      }',
      '      lastDraw = now;',
      '      const dt = still ? 0 : wSlp ? min(16, max(0, now - prev)) : cl(now - prev, 0, 50);',
      '      aT = aT === null ? now : aT + dt; wSlp = 0;',
      '      if (cv) wv.advance(still ? 0 : cl(dt / 1000, 0, 0.05), activeConvWave ? 8 : 12);',
    ].join('\n');
    out = replaceExact(out, target, replacement, 'home-ripple-host 60fps conv waves');
    hostDirty = true;
  }
  if (out.includes('__agPrismSwitchUntil')) {
    console.log('[patch] home-ripple-host.js switch-window defer already patched.');
  } else {
    out = replaceExact(
      out,
      [
        '    function drawFrame(now) {',
        '      setRid(0); wanted = false;',
        '      if (dead() || (rm !== st && rm !== null)) return;',
        '      if (d.hidden) return reclaim();',
        '      if (isC() && isCB()) return parkRipple();',
      ].join('\n'),
      [
        '    function drawFrame(now) {',
        '      setRid(0); wanted = false;',
        '      if (dead() || (rm !== st && rm !== null)) return;',
        '      if (d.hidden) return reclaim();',
        '      if (isC() && isCB()) return parkRipple();',
        '      // Local modification (GPL-3.0): defer ripple CPU advance/draw during brief conversation-switch window',
        '      const swUntil = Number(winOf()?.__agPrismSwitchUntil || 0);',
        '      if (swUntil > now && drawn && !f1) {',
        '        if (isST()) { timer = cT(timer); timer = ST(() => { timer = 0; wake(); }, max(16, min(240, ceil(swUntil - now)))); }',
        '        return;',
        '      }',
      ].join('\n'),
      'home-ripple-host switch-window defer'
    );
    hostDirty = true;
  }
  if (hostDirty) {
    if (dryRun) {
      console.log('[dry-run] Would patch home-ripple-host.js');
    } else {
      writeWithEol(rippleHostPath, out, eol);
      rippleHostChanged = true;
      console.log('[patch] Patched home-ripple-host.js (60fps conv waves + switch-window defer).');
    }
  }
}

// 5. Patch dual-mascot-rig.js (permanent pure-white composer snow ridge, pixel Santa hats & snow tufts on all 4 mascots, right charm preserved at z-index 16)
let mascotChanged = false;
{
  const { text, eol } = readNormalized(mascotRigPath);
  const marker = 'const WINTER_HATS = {';
  if (text.includes(marker)) {
    console.log('[patch] dual-mascot-rig.js already patched.');
  } else {
    let out = text;
    out = replaceExact(
      out,
      "    'k9c958c;wfbf8f1;cecdfc6;ga8a194;B5b8fb9;bcfe3ee;rcc4f45;ye8b64a;hrgba(20, 20, 19, 0.20);d9a8e80;D6f8ca6;pef9aa6;n8b5e3c;l6a6158;e78716a;F9e3324;fc9642a;Ye0a23c;Vfff1dc;mrgba(120, 112, 104, 0.55);G7dff9b;trgba(125, 255, 155, 0.38);Nff6bd6;urgba(255, 107, 214, 0.38);Weffff3;Z232120;z756f69;A3d8bff;Ed6e8ff;C2753a8;irgba(80, 150, 255, 0.78);Irgba(80, 150, 255, 0.32);Lff3b30;Hffd6d2;xb3312a;jrgba(255, 80, 60, 0.78);Jrgba(255, 80, 60, 0.32);Pd87e64;Mded6cc;Rff3b4f;ac6d9f7;v788eac;K9b72f2;S3f7f5c'",
      "    'k9c958c;wfbf8f1;cecdfc6;ga8a194;B5b8fb9;bcfe3ee;rcc4f45;ye8b64a;hrgba(20, 20, 19, 0.20);d9a8e80;D6f8ca6;pef9aa6;n8b5e3c;l6a6158;e78716a;F9e3324;fc9642a;Ye0a23c;Vfff1dc;mrgba(120, 112, 104, 0.55);G7dff9b;trgba(125, 255, 155, 0.38);Nff6bd6;urgba(255, 107, 214, 0.38);Weffff3;Z232120;z756f69;A3d8bff;Ed6e8ff;C2753a8;irgba(80, 150, 255, 0.78);Irgba(80, 150, 255, 0.32);Lff3b30;Hffd6d2;xb3312a;jrgba(255, 80, 60, 0.78);Jrgba(255, 80, 60, 0.32);Pd87e64;Mded6cc;Rff3b4f;ac6d9f7;v788eac;K9b72f2;S3f7f5c;$ffffff;%dce4ef;&e53935;^b71c1c'",
      'dual-mascot-rig winter palette'
    );
    out = replaceExact(
      out,
      "      H + '{position:absolute;overflow:visible;pointer-events:none!important}' +\n      L + '{--ag-prism-ha0:.32;--ag-prism-ha1:.15;--ag-prism-ha2:.048;--ag-prism-ga0:.26;--ag-prism-ga1:.1;--ag-prism-hd:4.8s}' +",
      [
        "      H + '{position:absolute;overflow:visible;pointer-events:none!important}' +",
        "      '.ag-v2-snow-ridge{position:absolute;left:10px;right:10px;bottom:8px;height:14px;pointer-events:none!important;z-index:10;overflow:visible;filter:drop-shadow(0 -1px 1.5px rgba(255,255,255,.88)) drop-shadow(0 1px 1.5px rgba(15,23,42,.08))}' +",
        "      'html.dark .ag-v2-snow-ridge{filter:drop-shadow(0 -1px 3px rgba(255,255,255,.28)) drop-shadow(0 1px 2px rgba(0,0,0,.45))}' +",
        "      '.ag-v2-snow-ridge svg{display:block;width:100%;height:100%;overflow:visible}' +",
        "      '.ag-v2-snow-flakes{position:absolute;inset:-46px 6px 8px 6px;pointer-events:none!important;overflow:hidden;z-index:9}' +",
        "      '.ag-v2-snow-flake{position:absolute;top:-6px;left:var(--sf-x,50%);width:var(--sf-s,3px);height:var(--sf-s,3px);border-radius:1px;background:#ffffff;box-shadow:0 0 0 0.5px rgba(148,163,184,.48),0 0 3px rgba(255,255,255,.92);opacity:0;will-change:transform,opacity;animation:ag-v2-snow-fall var(--sf-d,6.8s) linear var(--sf-del,0s) infinite}' +",
        "      '@keyframes ag-v2-snow-fall{0%{transform:translate3d(0,0,0);opacity:0}14%{opacity:.92}50%{transform:translate3d(var(--sf-dx,6px),26px,0);opacity:.88}86%{opacity:.78}100%{transform:translate3d(calc(var(--sf-dx,6px) * -0.5),54px,0);opacity:0}}' +",
        "      'html:is([data-ag-cs-win-blur=\"1\"],[data-ag-cs-stream-active=\"1\"],[data-ag-cs-motion=\"off\"],[data-ag-cs-perf-mode=\"eco\"]) .ag-v2-snow-flake{animation-play-state:paused!important;opacity:0!important}' +",
        "      L + '{--ag-prism-ha0:.32;--ag-prism-ha1:.15;--ag-prism-ha2:.048;--ag-prism-ga0:.26;--ag-prism-ga1:.1;--ag-prism-hd:4.8s}' +",
      ].join('\n'),
      'dual-mascot-rig snow CSS'
    );
    out = replaceExact(
      out,
      [
        '  const RIGID_LAYERS = new WeakSet();',
        '  const SYM_LAYERS = new WeakSet();',
        '  Object.values(PROPS).forEach((l) => RIGID_LAYERS.add(l));',
        '  Object.values(SYMS).forEach((l) => {',
        '    RIGID_LAYERS.add(l);',
        '    SYM_LAYERS.add(l);',
        '  });',
      ].join('\n'),
      [
        '  const RIGID_LAYERS = new WeakSet();',
        '  const SYM_LAYERS = new WeakSet();',
        '  Object.values(PROPS).forEach((l) => RIGID_LAYERS.add(l));',
        '  Object.values(SYMS).forEach((l) => {',
        '    RIGID_LAYERS.add(l);',
        '    SYM_LAYERS.add(l);',
        '  });',
        '',
        '  // Local modification (GPL-3.0): Festive pixel Santa hats & snow tufts on the exact PX=3 mascot grid',
        '  const WINTER_HATS = {',
        '    cat: F([',
        "      '....&&&.....',",
        "      '...&&&^&$$..',",
        "      '...&&&&^$%..',",
        "      '$..&&&&^...$',",
        "      '..%$$$$$%...',",
        "      '..$$$$$$$...',",
        '    ], 2, -5),',
        '    dragon: F([',
        "      '...&&&..',",
        "      '$$&^&&&.',",
        "      '%$^&&&&.',",
        "      '..^&&&&.',",
        "      '.%$$$$$%',",
        "      '.$$$$$$$',",
        '    ], 4, -5),',
        '    whale: F([',
        "      '...&&&....',",
        "      '..&&&^&$$.',",
        "      '..&&&&^$%.',",
        "      '.%$$$$$%..',",
        "      '%$$$$$$$%.',",
        '    ], 3, -4),',
        '    clawd: F([',
        "      '....&&&.....',",
        "      '...&&&^&$$..',",
        "      '...&&&&^$%..',",
        "      '...&&&&^....',",
        "      '..%$$$$$$%..',",
        "      '%$$$$$$$$$$%',",
        '    ], 2, -6),',
        '    clawdRiderSnow: F([',
        "      '%$........$%',",
        '    ], 2, -1),',
        '  };',
        '  Object.values(WINTER_HATS).forEach((l) => RIGID_LAYERS.add(l));',
        '  const WINTER_HAT_HIDE_PROPS = /^(?:siren|iceCrystal|whaleSpout|bulb|spotlight|headband|goggles|bfRest)/;',
      ].join('\n'),
      'dual-mascot-rig WINTER_HATS'
    );
    out = replaceExact(
      out,
      [
        '    const sh = (f) => (s.sink ? shiftFrame(f, 0, s.sink) : f);',
        '    if (!isFelineRig) {',
        '      let clawL = resolvePart(p.clawL, s.clawL), clawR = resolvePart(p.clawR, s.clawR);',
        '      if (s.body === \'squash\') {',
        '        if (clawL === p.clawL.up) clawL = shiftFrame(clawL, 0, 2);',
        '        if (clawR === p.clawR.up) clawR = shiftFrame(clawR, 0, 2);',
        '      }',
        '      let crystal = null;',
        '      if (opts.crystal && !CRYSTAL_HIDE_POSES.has(poseKey) && !(extraSym && !CRYSTAL_OK_SYMS.has(extraSym))) {',
        '        crystal = opts.crystalBob ? PROPS.iceCrystalHi : PROPS.iceCrystal;',
        '      }',
        '      return [backProp, shadow, legs, sh(body), sh(mouth), sh(eyes), sh(clawL), sh(clawR), prop1, prop2, crystal, extraSym].filter(Boolean);',
        '    }',
        '',
        '    const ears = resolvePart(p.ears, s.ears), paws = resolvePart(p.paws, s.paws), tail = resolvePart(p.tail, s.tail);',
        '    return [backProp, shadow, sh(tail), legs, sh(body), sh(mouth), sh(ears), sh(eyes), sh(paws), prop1, prop2, extraSym].filter(Boolean);',
      ].join('\n'),
      [
        '    const sh = (f) => (s.sink ? shiftFrame(f, 0, s.sink) : f);',
        '    const hideWinterHat = s.body === \'flat\' || (typeof s.prop1 === \'string\' && WINTER_HAT_HIDE_PROPS.test(s.prop1));',
        '    const winterHatBase = hideWinterHat',
        '      ? null',
        '      : isCat',
        '        ? WINTER_HATS.cat',
        '        : isDragon',
        '          ? WINTER_HATS.dragon',
        '          : isWhale',
        '            ? WINTER_HATS.whale',
        '            : opts.hasRider',
        '              ? WINTER_HATS.clawdRiderSnow',
        '              : WINTER_HATS.clawd;',
        '    const baseBodyOy = isFelineRig ? 1 : 0;',
        '    const hatDy = (body ? body.oy - baseBodyOy : 0) + (s.sink || 0);',
        '    const winterHat = winterHatBase ? (hatDy ? shiftFrame(winterHatBase, 0, hatDy) : winterHatBase) : null;',
        '    if (!isFelineRig) {',
        '      let clawL = resolvePart(p.clawL, s.clawL), clawR = resolvePart(p.clawR, s.clawR);',
        '      if (s.body === \'squash\') {',
        '        if (clawL === p.clawL.up) clawL = shiftFrame(clawL, 0, 2);',
        '        if (clawR === p.clawR.up) clawR = shiftFrame(clawR, 0, 2);',
        '      }',
        '      let crystal = null;',
        '      if (opts.crystal && !CRYSTAL_HIDE_POSES.has(poseKey) && !(extraSym && !CRYSTAL_OK_SYMS.has(extraSym))) {',
        '        crystal = opts.crystalBob ? PROPS.iceCrystalHi : PROPS.iceCrystal;',
        '      }',
        '      return [backProp, shadow, legs, sh(body), sh(mouth), sh(eyes), winterHat, sh(clawL), sh(clawR), prop1, prop2, crystal, extraSym].filter(Boolean);',
        '    }',
        '',
        '    const ears = resolvePart(p.ears, s.ears), paws = resolvePart(p.paws, s.paws), tail = resolvePart(p.tail, s.tail);',
        '    return [backProp, shadow, sh(tail), legs, sh(body), sh(mouth), sh(ears), winterHat, sh(eyes), sh(paws), prop1, prop2, extraSym].filter(Boolean);',
      ].join('\n'),
      'dual-mascot-rig buildClipLayers winterHat'
    );
    out = replaceExact(
      out,
      [
        '    // 右侧角落微缩像素栖息地摆件（11 款 crispEdges SVG + 纯 GPU 三层氛围光，0 Canvas 0 innerHTML）',
        '    const habStyleTok = {};',
        '    ensureHabitatStyle(doc, habStyleTok);',
        '    const habitatEl = markNoTrOwned(doc.createElement(\'div\'));',
        '    habitatEl.className = \'ag-v2-habitat-prop\';',
        '    habitatEl.setAttribute(\'aria-hidden\', \'true\');',
        '    if (habitatEl.style) Object.assign(habitatEl.style, { position: \'absolute\', right: \'28px\', bottom: \'2px\', width: \'24px\', height: \'30px\', pointerEvents: \'none\', overflow: \'visible\', zIndex: \'14\', imageRendering: \'pixelated\', backgroundRepeat: \'no-repeat\', backgroundSize: \'24px 30px\' });',
        '    hostEl.appendChild(habitatEl);',
      ].join('\n'),
      [
        '    // 常驻纯白积雪层与轻量飘雪微粒（z-index: 9/10，位于宠物与右侧小挂件下方）',
        '    const snowFlakesEl = markNoTrOwned(doc.createElement(\'div\'));',
        '    snowFlakesEl.className = \'ag-v2-snow-flakes\';',
        '    snowFlakesEl.setAttribute(\'aria-hidden\', \'true\');',
        '    for (const [x, s, d, del, dx] of [',
        "      ['11%', '2.5px', '6.4s', '-1.2s', '7px'],",
        "      ['28%', '2px', '7.6s', '-4.1s', '-5px'],",
        "      ['46%', '3px', '6.9s', '-2.7s', '6px'],",
        "      ['63%', '2px', '8.1s', '-5.4s', '-6px'],",
        "      ['79%', '2.5px', '7.2s', '-0.8s', '5px'],",
        "      ['91%', '2px', '6.6s', '-3.5s', '-4px'],",
        '    ]) {',
        '      const flk = markNoTrOwned(doc.createElement(\'span\'));',
        '      flk.className = \'ag-v2-snow-flake\';',
        '      if (flk.style) {',
        "        flk.style.setProperty('--sf-x', x);",
        "        flk.style.setProperty('--sf-s', s);",
        "        flk.style.setProperty('--sf-d', d);",
        "        flk.style.setProperty('--sf-del', del);",
        "        flk.style.setProperty('--sf-dx', dx);",
        '      }',
        '      snowFlakesEl.appendChild(flk);',
        '    }',
        '    hostEl.appendChild(snowFlakesEl);',
        '',
        '    const snowRidgeEl = markNoTrOwned(doc.createElement(\'div\'));',
        '    snowRidgeEl.className = \'ag-v2-snow-ridge\';',
        '    snowRidgeEl.setAttribute(\'data-testid\', \'ag-permanent-white-snow\');',
        '    snowRidgeEl.setAttribute(\'aria-hidden\', \'true\');',
        '    const snowSvgUri = `url("data:image/svg+xml,${encodeURIComponent(\'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 14" preserveAspectRatio="none"><defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffffff"/><stop offset="68%" stop-color="#f8fafc"/><stop offset="100%" stop-color="#e8eef6"/></linearGradient></defs><path d="M2,13 C18,6 42,5 68,8 C94,11 118,5 152,6 C188,7 210,11 246,8 C282,5 314,6 346,9 C378,12 408,5 446,6 C482,7 508,11 544,8 C580,5 612,6 646,9 C680,11 714,5 742,8 C751,9 756,11 758,13 Z" fill="url(#sg)" stroke="rgba(148,163,184,0.48)" stroke-width="0.9"/><path d="M8,11.5 C26,6.5 46,6.2 68,8.5 C94,11 120,6.2 152,7 C186,7.8 212,11 246,8.5 C282,6 314,7 346,9.5 C378,11.8 410,6.2 446,7 C480,7.8 508,11 544,8.5 C580,6 612,7 646,9.5 C678,11.2 712,6.4 742,8.8" fill="none" stroke="rgba(255,255,255,0.96)" stroke-width="1.2" stroke-linecap="round"/></svg>\')}")`;',
        "    if (snowRidgeEl.style) Object.assign(snowRidgeEl.style, { backgroundImage: snowSvgUri, backgroundRepeat: 'no-repeat', backgroundSize: '100% 100%' });",
        '    hostEl.appendChild(snowRidgeEl);',
        '',
        '    // 右侧角落微缩像素栖息地摆件（11 款 crispEdges SVG + 纯 GPU 三层氛围光，0 Canvas 0 innerHTML）',
        '    const habStyleTok = {};',
        '    ensureHabitatStyle(doc, habStyleTok);',
        '    const habitatEl = markNoTrOwned(doc.createElement(\'div\'));',
        '    habitatEl.className = \'ag-v2-habitat-prop\';',
        '    habitatEl.setAttribute(\'aria-hidden\', \'true\');',
        '    if (habitatEl.style) Object.assign(habitatEl.style, { position: \'absolute\', right: \'28px\', bottom: \'2px\', width: \'24px\', height: \'30px\', pointerEvents: \'none\', overflow: \'visible\', zIndex: \'16\', imageRendering: \'pixelated\', backgroundRepeat: \'no-repeat\', backgroundSize: \'24px 30px\' });',
        '    hostEl.appendChild(habitatEl);',
      ].join('\n'),
      'dual-mascot-rig permanent white snow mount'
    );
    out = replaceExact(
      out,
      "          crystal: crystalActive, crystalBob: cBob, eyeScan, noShadow: noSh,\n          dir: a.faceDir || (a.vx < 0 || a.patrolDir < 0 ? 'left' : 'right'),",
      "          crystal: crystalActive, crystalBob: cBob, eyeScan, noShadow: noSh, hasRider,\n          dir: a.faceDir || (a.vx < 0 || a.patrolDir < 0 ? 'left' : 'right'),",
      'dual-mascot-rig pass hasRider'
    );
    if (dryRun) {
      console.log('[dry-run] Would patch dual-mascot-rig.js');
    } else {
      writeWithEol(mascotRigPath, out, eol);
      mascotChanged = true;
      console.log('[patch] Patched dual-mascot-rig.js (permanent white snow + mascot Santa hats/snow + right charm).');
    }
  }
}

// 5b. Patch ui-runtime.js (zero forced-sync getComputedStyle / offsetHeight during conversation switch)
let uiRuntimeChanged = false;
{
  const { text, eol } = readNormalized(uiRuntimePath);
  const marker = 'const recentSwitch = sw || (lastConvSwitchAt > 0 && (pNow() - lastConvSwitchAt) < 650);';
  if (text.includes(marker)) {
    console.log('[patch] ui-runtime.js already patched.');
  } else {
    let out = text;
    out = replaceExact(
      out,
      [
        'const isHidEl = (el, lay, m) => {',
        "if (!isElementLike(el) || el.hidden || ha(el, 'hidden') || ga(el, 'aria-hidden') === 'true' || /(?:^|\\s)(?:hidden|sr-only|grid-rows-\\[0fr\\]|h-0|max-h-0)(?:\\s|$)/.test(clsOf(el))) return true;",
        "const sd = gp(el, 'display'), sv = gp(el, 'visibility');",
        "if (sd === 'none' || sv === 'hidden') return true;",
        "const cs = !sd || !sv ? csOf(el, m) : null, dp = sd || cs?.display || '', vs = sv || cs?.visibility || '';",
        "if (dp === 'none' || vs === 'hidden') return true;",
        "if (dp === 'contents' || (!dp && clHas(el, 'contents')) || !lay || isRunOpen(el)) return false;",
        'if (isFn(el.checkVisibility) && !el.checkVisibility()) return true;',
        'const r = rc(el);',
        'return !!(r && (r.height <= 1 || r.width <= 1));',
        '};',
      ].join('\n'),
      [
        'const isHidEl = (el, lay, m) => {',
        "if (!isElementLike(el) || el.hidden || ha(el, 'hidden') || ga(el, 'aria-hidden') === 'true' || /(?:^|\\s)(?:hidden|sr-only|grid-rows-\\[0fr\\]|h-0|max-h-0)(?:\\s|$)/.test(clsOf(el))) return true;",
        "const sd = gp(el, 'display'), sv = gp(el, 'visibility');",
        "if (sd === 'none' || sv === 'hidden') return true;",
        'if (!lay) return false;',
        "const cs = !sd || !sv ? csOf(el, m) : null, dp = sd || cs?.display || '', vs = sv || cs?.visibility || '';",
        "if (dp === 'none' || vs === 'hidden') return true;",
        "if (dp === 'contents' || (!dp && clHas(el, 'contents')) || isRunOpen(el)) return false;",
        'if (isFn(el.checkVisibility) && !el.checkVisibility()) return true;',
        'const r = rc(el);',
        'return !!(r && (r.height <= 1 || r.width <= 1));',
        '};',
      ].join('\n'),
      'ui-runtime isHidEl zero-reflow when !lay'
    );
    out = replaceExact(
      out,
      [
        'for (let cur = c, d = 0; cur && cur !== scope && cur !== D.body && d < 5; cur = cur[K_PE], d++) {',
        'if (isHidEl(cur, false, m)) hid = true;',
        'if (wrap && cur[K_PE] === wrap && cur !== slot && !isCt(cur, m) && !qs(cur, S_IB)) tgt = cur;',
        '}',
        'if (tgt === c) {',
        'const p = c[K_PE];',
        'if (p && p !== scope && p !== wrap && p !== D.body && p !== ib && !tidOf(p) && chOf(p)?.length === 1 && !isCt(p, m) && !qs(p, S_IB)) {',
        "const pos = styV(p, 'position', m);",
        "if (!(pos ? pos === 'absolute' || pos === 'fixed' : /(?:^|\\s)(?:absolute|fixed)(?:\\s|$)/.test(clsOf(p)))) tgt = p;",
        '}',
        '}',
      ].join('\n'),
      [
        'for (let cur = c, d = 0; cur && cur !== scope && cur !== D.body && d < 5; cur = cur[K_PE], d++) {',
        'if (isHidEl(cur, false, m)) hid = true;',
        "const curIsCt = skipLay ? (gp(cur, 'display') === 'contents' || clHas(cur, 'contents')) : isCt(cur, m);",
        'if (wrap && cur[K_PE] === wrap && cur !== slot && !curIsCt && !qs(cur, S_IB)) tgt = cur;',
        '}',
        'if (tgt === c) {',
        'const p = c[K_PE];',
        "const pIsCt = p && (skipLay ? (gp(p, 'display') === 'contents' || clHas(p, 'contents')) : isCt(p, m));",
        'if (p && p !== scope && p !== wrap && p !== D.body && p !== ib && !tidOf(p) && chOf(p)?.length === 1 && !pIsCt && !qs(p, S_IB)) {',
        "const pos = skipLay ? gp(p, 'position') : styV(p, 'position', m);",
        "if (!(pos ? pos === 'absolute' || pos === 'fixed' : /(?:^|\\s)(?:absolute|fixed)(?:\\s|$)/.test(clsOf(p)))) tgt = p;",
        '}',
        '}',
      ].join('\n'),
      'ui-runtime measureCardClr skipLay zero-reflow'
    );
    out = replaceExact(
      out,
      [
        '  const measureSyncPhase = (flags, isFullSync = false) => {',
        "    const inHome = !!(qs(D, '.agy-home')), ih = inHome && !!(qs(D, '.agy-home [data-testid=\"home-greeting\"]')), sc = streamChoreoCtl, hs = sc.heroState;",
        '    const formalConv = !inHome ? (isLiveMainConv(activeConvView) ? activeConvView : sc.findFormalConvView()) : null;',
        "    const ci = formalConv ? ga(formalConv, 'data-cascade-id') || resolveCascadeId(null) || '' : '';",
        '    const prevDetached = !!(lastFormalConvEl && lastFormalConvEl[K_IC] === false);',
        '    const sw = !!(',
        '      formalConv &&',
        '      ((lastFormalConvEl && formalConv !== lastFormalConvEl && prevDetached) ||',
        '        (ci && lastFormalCascadeId && ci !== lastFormalCascadeId && (!lastFormalConvEl || formalConv === lastFormalConvEl || prevDetached)))',
        '    );',
        '    const ae = !isFullSync && !inHome && !!formalConv && (!hs.wasInFormalConv || sw);',
        '    const homeComposerSampled = inHome && (flags.f || flags.r || flags.c) ? (sc.sampleHomeComposerRect(), true) : false;',
        '    const convInputRect = hs.routeInitialized && hs.wasInHome && !inHome && formalConv && isMotionUltra() && !sc.isEntryMotionSuppressed?.() ? rc(qs(formalConv, S_IB) || qs(D, S_IB)) : null;',
        '    const sidebarSnap = cfg.sidebarRestyle !== false && (flags.f || flags.s || flags.r) ? sc.measureSidebarSelectionSnapshot() : null;',
        '    const visibleChangedHeaders = isMotionStandardOrUltra() && !ae && (flags.f || flags.cf || flags.r) ? sc.measureVisibleChangedHeaders() : [];',
        '    const lo = (flags.f || flags.o) && isMotionStandardOrUltra() ? sc.measureNewLensOverlays() : [];',
        '    const clList = !ae && (flags.f || flags.c) && isCaretOn() ? smoothCaretCtl.measureSnapshot(false, false) : null;',
        '    const mp = isFullSync || flags.c || flags.o ? qs(D, MODEL_PANEL_SEL) : null;',
        '    const mc = !!(flags.o) && (!!mp || hadModelPanelOpen);',
        '    const cp = isFullSync || flags.c ? measureCrabClearanceAll(sw) : null;',
      ].join('\n'),
      [
        '  let lastConvSwitchAt = 0;',
        '  const measureSyncPhase = (flags, isFullSync = false) => {',
        "    const inHome = !!(qs(D, '.agy-home')), ih = inHome && !!(qs(D, '.agy-home [data-testid=\"home-greeting\"]')), sc = streamChoreoCtl, hs = sc.heroState;",
        '    const formalConv = !inHome ? (isLiveMainConv(activeConvView) ? activeConvView : sc.findFormalConvView()) : null;',
        "    const ci = formalConv ? ga(formalConv, 'data-cascade-id') || resolveCascadeId(null) || '' : '';",
        '    const prevDetached = !!(lastFormalConvEl && lastFormalConvEl[K_IC] === false);',
        '    const sw = !!(',
        '      formalConv &&',
        '      ((lastFormalConvEl && formalConv !== lastFormalConvEl && prevDetached) ||',
        '        (ci && lastFormalCascadeId && ci !== lastFormalCascadeId && (!lastFormalConvEl || formalConv === lastFormalConvEl || prevDetached)))',
        '    );',
        '    if (sw) lastConvSwitchAt = pNow();',
        '    const recentSwitch = sw || (lastConvSwitchAt > 0 && (pNow() - lastConvSwitchAt) < 650);',
        '    const ae = !isFullSync && !inHome && !!formalConv && (!hs.wasInFormalConv || sw);',
        '    const homeComposerSampled = inHome && (flags.f || flags.r || flags.c) ? (sc.sampleHomeComposerRect(), true) : false;',
        '    const convInputRect = hs.routeInitialized && hs.wasInHome && !inHome && formalConv && isMotionUltra() && !sc.isEntryMotionSuppressed?.() ? rc(qs(formalConv, S_IB) || qs(D, S_IB)) : null;',
        '    const sidebarSnap = cfg.sidebarRestyle !== false && (flags.f || flags.s || flags.r) ? sc.measureSidebarSelectionSnapshot() : null;',
        '    const visibleChangedHeaders = isMotionStandardOrUltra() && !ae && (flags.f || flags.cf || flags.r) ? sc.measureVisibleChangedHeaders() : [];',
        '    const lo = (flags.f || flags.o) && isMotionStandardOrUltra() ? sc.measureNewLensOverlays() : [];',
        '    const clList = !ae && (flags.f || flags.c) && isCaretOn() ? smoothCaretCtl.measureSnapshot(false, false) : null;',
        '    const mp = isFullSync || flags.c || flags.o ? qs(D, MODEL_PANEL_SEL) : null;',
        '    const mc = !!(flags.o) && (!!mp || hadModelPanelOpen);',
        '    const cp = isFullSync || flags.c ? measureCrabClearanceAll(recentSwitch) : null;',
      ].join('\n'),
      'ui-runtime recentSwitch skipLay window'
    );
    if (dryRun) {
      console.log('[dry-run] Would patch ui-runtime.js (zero-reflow clearance)');
    } else {
      writeWithEol(uiRuntimePath, out, eol);
      uiRuntimeChanged = true;
      console.log('[patch] Patched ui-runtime.js (zero-reflow conversation switch clearance).');
    }
  }
}

// 5b. Patch ui-runtime.js Round 4 (atomic Tailwind :has(:focus-visible)->:focus-within + switch window + O(1) findTkCards)
{
  const { text, eol } = readNormalized(uiRuntimePath);
  if (text.includes('optimizeHostFocusHas') && text.includes('tkDocSnap')) {
    console.log('[patch] ui-runtime.js Round 4 switch & CSS optimizer already patched.');
  } else {
    let out = text;
    if (!out.includes('optimizeHostFocusHas')) {
      out = replaceExact(
        out,
        'const cp = measured?.cp || measureCrabClearanceAll(), cards = cp.cs, primaryCard = cp.pc, primaryConv = cp.pv, ui = uiText(getLang()), mascotOn = isMascotEnabled(), hs = streamChoreoCtl.heroState, mg = modelGlyphCtl;',
        'const cp = measured?.cp || measureCrabClearanceAll(lastConvSwitchAt > 0 && (pNow() - lastConvSwitchAt) < 650), cards = cp.cs, primaryCard = cp.pc, primaryConv = cp.pv, ui = uiText(getLang()), mascotOn = isMascotEnabled(), hs = streamChoreoCtl.heroState, mg = modelGlyphCtl;',
        'ui-runtime syncComposers switch guard'
      );
      out = replaceExact(
        out,
        'const syncHostTurbo = (roots) => {\nlet sawRtl = false;',
        [
          'const focusHasDoneSheets = new WeakSet();',
          'const focusHasBackups = [];',
          'const FOCUS_HAS_RE = /:has\\(\\s*:is\\([^()]*:focus-visible[^()]*\\)\\s*\\)|:has\\([^()]*:focus-visible[^()]*\\)/g;',
          'const optimizeHostFocusHas = () => {',
          '  // Local modification (GPL-3.0): upgrade Tailwind v4 :has(...:focus-visible...) rules in-memory',
          '  // to semantically equivalent :focus-within so DOM inserts never trigger Blink whole-subtree recalcs.',
          '  safe(() => {',
          '    for (const sheet of AF(D.styleSheets || [])) {',
          "      if (!sheet || focusHasDoneSheets.has(sheet) || !sheet.href || !incS(sheet.href, 'compiled_tailwind')) continue;",
          '      focusHasDoneSheets.add(sheet);',
          '      const walk = (parent) => {',
          '        let rules;',
          '        try { rules = parent.cssRules; } catch { return; }',
          '        if (!rules) return;',
          '        for (let i = rules.length - 1; i >= 0; i--) {',
          '          const r = rules[i];',
          '          if (r && r.cssRules && r.cssRules.length && !r.selectorText) {',
          '            walk(r);',
          "          } else if (r && typeof r.cssText === 'string' && incS(r.cssText, ':has(') && incS(r.cssText, ':focus-visible')) {",
          '            const orig = r.cssText;',
          "            const repl = orig.replace(FOCUS_HAS_RE, ':focus-within');",
          '            if (repl !== orig) {',
          '              try {',
          '                parent.insertRule(repl, i);',
          '                parent.deleteRule(i + 1);',
          '                focusHasBackups.push({ parent, idx: i, orig });',
          '              } catch {}',
          '            }',
          '          }',
          '        }',
          '      };',
          '      walk(sheet);',
          '    }',
          '    W.__agPrismRestoreFocusHas = restoreHostFocusHas;',
          '    W.__agPrismFocusHasCount = focusHasBackups.length;',
          '  });',
          '};',
          'const restoreHostFocusHas = () => {',
          '  while (focusHasBackups.length) {',
          '    const b = focusHasBackups.pop();',
          '    safe(() => { b.parent.insertRule(b.orig, b.idx); b.parent.deleteRule(b.idx + 1); });',
          '  }',
          '  safe(() => { delete W.__agPrismRestoreFocusHas; delete W.__agPrismFocusHasCount; });',
          '};',
          'const syncHostTurbo = (roots) => {',
          'optimizeHostFocusHas();',
          'let sawRtl = false;',
        ].join('\n'),
        'ui-runtime optimizeHostFocusHas'
      );
      out = replaceExact(
        out,
        'const restoreHostTurbo = () => {\nconst css = savedAlertCss || byId(AH_ID)?.[K_TC];',
        'const restoreHostTurbo = () => {\nrestoreHostFocusHas();\nconst css = savedAlertCss || byId(AH_ID)?.[K_TC];',
        'ui-runtime restoreHostFocusHas'
      );
      out = replaceExact(
        out,
        '    if (sw) lastConvSwitchAt = pNow();\n    const recentSwitch = sw || (lastConvSwitchAt > 0 && (pNow() - lastConvSwitchAt) < 650);',
        '    if (sw) { lastConvSwitchAt = pNow(); W.__agPrismSwitchUntil = lastConvSwitchAt + 650; }\n    const recentSwitch = sw || (lastConvSwitchAt > 0 && (pNow() - lastConvSwitchAt) < 650);',
        'ui-runtime publish __agPrismSwitchUntil'
      );
      out = replaceExact(
        out,
        '          const cp = qs(cv, `${TK_SUB_SEL}, ${S_RP}`) ? measureCrabClearanceAll() : null;',
        '          const cp = qs(cv, `${TK_SUB_SEL}, ${S_RP}`) ? measureCrabClearanceAll(lastConvSwitchAt > 0 && (pNow() - lastConvSwitchAt) < 650) : null;',
        'ui-runtime deferred entry switch guard'
      );
      out = replaceExact(
        out,
        'const cp = measureCrabClearanceAll(), clList = isCaretOn() ? smoothCaretCtl.measureSnapshot(false, false) : null;',
        'const cp = measureCrabClearanceAll(lastConvSwitchAt > 0 && (pNow() - lastConvSwitchAt) < 650), clList = isCaretOn() ? smoothCaretCtl.measureSnapshot(false, false) : null;',
        'ui-runtime syncTakeoverNow switch guard'
      );
    }
    if (!out.includes('tkDocSnap')) {
      out = replaceExact(
        out,
        [
          'const findTkCards = (sc) => {',
          'if (!sc) return [];',
          'const out = [], seen = new Set(), add = (e) => { if (e && !seen.has(e)) { seen.add(e); out.push(e); } };',
          'for (const e of qa(sc, TK_SEL)) { if (!e[K_PE] || !cl(e[K_PE], TK_SEL)) add(e); }',
          "for (const o of qa(sc, S_AQO)) { const h = cl(o, TK_SEL) || cl(o, '.agy-takeover-card') || o[K_PE]; if (h && h !== sc && h !== D.body && !qs(h, S_IB)) add(h); }",
          'return out;',
          '};',
        ].join('\n'),
        [
          "const TK_ALL_SEL = TK_SEL + ',' + S_AQO;",
          'let tkDocSnap = null, tkDocSnapAt = -1;',
          'const findTkCards = (sc) => {',
          'if (!sc) return [];',
          'if (sc === D && tkDocSnap && pNow() - tkDocSnapAt < 24) return tkDocSnap;',
          'if (sc !== D && tkDocSnap && pNow() - tkDocSnapAt < 24) return tkDocSnap.length ? tkDocSnap.filter((c) => sc.contains?.(c)) : [];',
          'const out = [], seen = new Set(), add = (e) => { if (e && !seen.has(e)) { seen.add(e); out.push(e); } };',
          'for (const n of qa(sc, TK_ALL_SEL)) {',
          "  if (tidOf(n) === 'ask-question-option') {",
          "    const h = cl(n, TK_SEL) || cl(n, '.agy-takeover-card') || n[K_PE];",
          '    if (h && h !== sc && h !== D.body && !qs(h, S_IB)) add(h);',
          '  } else if (!n[K_PE] || !cl(n[K_PE], TK_SEL)) {',
          '    add(n);',
          '  }',
          '}',
          'if (sc === D) { tkDocSnap = out; tkDocSnapAt = pNow(); }',
          'return out;',
          '};',
        ].join('\n'),
        'ui-runtime cached single-pass findTkCards'
      );
      out = replaceExact(
        out,
        [
          'const measureCrabClearanceAll = (skipLay = false) => {',
          'const cs = AF(qa(D, S_IBCC)), pc = resolveActivePrimaryCard(cs), pv = findConvForTarget(pc, pc);',
          'const mOn = isMascotEnabled(), m = new Map(), pTk = new Set(), bc = new Map();',
          'for (const c of pc ? [pc, ...cs.filter((x) => x !== pc)] : cs) bc.set(c, measureCardClr(c, cl(c, S_IB), c === pc && mOn, c === pc, m, pTk, skipLay));',
          'const ad = detectVisibleDecisionTakeover(m, pv);',
          'return { cs, pc, pv, bc, ad, awA: ad || detectVisibleDecisionTakeover(m, pv, true) };',
          '};',
        ].join('\n'),
        [
          'const measureCrabClearanceAll = (skipLay = false) => {',
          'tkDocSnap = null; tkDocSnapAt = -1;',
          'const docTk = findTkCards(D);',
          "const cs = typeof D.getElementsByClassName === 'function' ? AF(D.getElementsByClassName('surface-composer-card')).filter((c) => !!cl(c, S_IB)) : AF(qa(D, S_IBCC));",
          'const pc = resolveActivePrimaryCard(cs), pv = findConvForTarget(pc, pc);',
          'const mOn = isMascotEnabled(), m = new Map(), pTk = new Set(), bc = new Map();',
          'for (const c of pc ? [pc, ...cs.filter((x) => x !== pc)] : cs) bc.set(c, measureCardClr(c, cl(c, S_IB), c === pc && mOn, c === pc, m, pTk, skipLay));',
          'const ad = docTk.length ? detectVisibleDecisionTakeover(m, pv) : false;',
          'return { cs, pc, pv, bc, ad, awA: ad || (docTk.length ? detectVisibleDecisionTakeover(m, pv, true) : AF(qa(D, `[${A_TK}="1"]`)).some((el) => isTkInScope(el, pv) && !isHidEl(el, false, m))) };',
          '};',
        ].join('\n'),
        'ui-runtime O(1) measureCrabClearanceAll'
      );
    }
    if (dryRun) {
      console.log('[dry-run] Would patch ui-runtime.js (Round 4 switch & focus-within optimizer)');
    } else {
      writeWithEol(uiRuntimePath, out, eol);
      uiRuntimeChanged = true;
      console.log('[patch] Patched ui-runtime.js (focus-within optimizer + switch window + O(1) clearance).');
    }
  }
}

// 5c. Patch prism-rim-canvas.js, conv-aura.js, slider-coexist.js, host-i18n-runtime.js, and teardown.cjs
let extraSwitchChanged = false;
if (existsSync(rimCanvasPath)) {
  const { text, eol } = readNormalized(rimCanvasPath);
  if (text.includes('__agPrismSwitchUntil')) {
    console.log('[patch] prism-rim-canvas.js already patched.');
  } else {
    const out = replaceExact(
      text,
      "      const now = typeof rafNow === 'number' && rafNow > 0 ? rafNow : performance.now();",
      [
        "      const now = typeof rafNow === 'number' && rafNow > 0 ? rafNow : performance.now();",
        '      // Local modification (GPL-3.0): defer rim getComputedStyle/getBoundingClientRect during conversation-switch window',
        '      const swUntil = Number(G.__agPrismSwitchUntil || 0);',
        '      if (swUntil > now) {',
        '        if (isFn(G.setTimeout)) { if (!gapT) gapT = setTimeout(() => { gapT = 0; if (!isDestroyed() && canDraw()) schedRaf(); }, mx(16, Math.min(240, Math.ceil(swUntil - now)))); }',
        '        else schedRaf();',
        '        return;',
        '      }',
      ].join('\n'),
      'prism-rim-canvas switch defer'
    );
    if (dryRun) console.log('[dry-run] Would patch prism-rim-canvas.js');
    else { writeWithEol(rimCanvasPath, out, eol); extraSwitchChanged = true; console.log('[patch] Patched prism-rim-canvas.js.'); }
  }
}
if (existsSync(convAuraPath)) {
  const { text, eol } = readNormalized(convAuraPath);
  if (text.includes('__agPrismSwitchUntil')) {
    console.log('[patch] conv-aura.js already patched.');
  } else {
    const out = replaceExact(
      text,
      [
        '    const syncVis = wantSyncVis(syncOpt), now = readNowMs();',
        '    const cur = cache.get(scope);',
        '    if (cur && cur.ep === cacheEpoch && cur.at >= 0 && M.abs(now - cur.at) < 200 && (!syncVis || cur.sync)) return cur.val;',
      ].join('\n'),
      [
        '    const syncVis = wantSyncVis(syncOpt), now = readNowMs();',
        '    const inSwitch = Number(G.__agPrismSwitchUntil || 0) > now;',
        '    const cur = cache.get(scope);',
        '    if (cur && (cur.ep === cacheEpoch || inSwitch) && cur.at >= 0 && M.abs(now - cur.at) < (inSwitch ? 280 : 200) && (!syncVis || cur.sync)) return cur.val;',
      ].join('\n'),
      'conv-aura switch cache'
    );
    if (dryRun) console.log('[dry-run] Would patch conv-aura.js');
    else { writeWithEol(convAuraPath, out, eol); extraSwitchChanged = true; console.log('[patch] Patched conv-aura.js.'); }
  }
}
if (existsSync(sliderCoexistPath)) {
  const { text, eol } = readNormalized(sliderCoexistPath);
  if (text.includes('__agPrismSwitchUntil')) {
    console.log('[patch] slider-coexist.js already patched.');
  } else {
    const out = replaceExact(
      text,
      [
        '        const open = isMenu(doc), closed = wasOpen && !open;',
        '        if (!closed && !touchesModel(recs, new Map())) { stats.skippedIrrelevant += 1; return; }',
      ].join('\n'),
      [
        '        const open = isMenu(doc), closed = wasOpen && !open;',
        '        const swUntil = Number(doc?.defaultView?.__agPrismSwitchUntil || 0);',
        '        if (!open && !closed && swUntil > 0 && (doc?.defaultView?.performance?.now?.() || 0) < swUntil) { stats.skippedIrrelevant += 1; return; }',
        '        if (!closed && !touchesModel(recs, new Map())) { stats.skippedIrrelevant += 1; return; }',
      ].join('\n'),
      'slider-coexist switch guard'
    );
    if (dryRun) console.log('[dry-run] Would patch slider-coexist.js');
    else { writeWithEol(sliderCoexistPath, out, eol); extraSwitchChanged = true; console.log('[patch] Patched slider-coexist.js.'); }
  }
}
if (existsSync(hostI18nPath)) {
  const { text, eol } = readNormalized(hostI18nPath);
  if (text.includes('__agPrismSwitchUntil')) {
    console.log('[patch] host-i18n-runtime.js already patched.');
  } else {
    const out = replaceExact(
      text,
      'var onDomMutations = function (mutations) {\n if (!observing || !state.active || state.destroyed) return;',
      "var onDomMutations = function (mutations) {\n if (!observing || !state.active || state.destroyed) return;\n if (win && Number(win.__agPrismSwitchUntil || 0) > (win.performance && typeof win.performance.now === 'function' ? win.performance.now() : 0)) return;",
      'host-i18n switch guard'
    );
    if (dryRun) console.log('[dry-run] Would patch host-i18n-runtime.js');
    else { writeWithEol(hostI18nPath, out, eol); extraSwitchChanged = true; console.log('[patch] Patched host-i18n-runtime.js.'); }
  }
}
if (existsSync(teardownPath)) {
  const { text, eol } = readNormalized(teardownPath);
  if (text.includes('__agPrismRestoreFocusHas')) {
    console.log('[patch] teardown.cjs already patched.');
  } else {
    const out = replaceExact(
      text,
      "  document.querySelectorAll('style[data-ag-turbo-dedup]').forEach((s) => {",
      "  try { window.__agPrismRestoreFocusHas?.(); delete window.__agPrismRestoreFocusHas; } catch (e) {}\n  document.querySelectorAll('style[data-ag-turbo-dedup]').forEach((s) => {",
      'teardown restore focus-has'
    );
    if (dryRun) console.log('[dry-run] Would patch teardown.cjs');
    else { writeWithEol(teardownPath, out, eol); extraSwitchChanged = true; console.log('[patch] Patched teardown.cjs.'); }
  }
}

if (dryRun) process.exit(0);

// 6. Validate syntax with `node --check`
for (const file of [pickerPath, sliderPath, rippleCorePath, rippleHostPath, mascotRigPath, uiRuntimePath, rimCanvasPath, convAuraPath, sliderCoexistPath, hostI18nPath, teardownPath].filter(existsSync)) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}
console.log('[patch] Syntax check passed for all patched obsidian-prism modules.');

// 7. Refresh detached obsidian-prism daemon (never touches Antigravity.exe)
if (!noRestart && (pickerChanged || sliderChanged || rippleCoreChanged || rippleHostChanged || mascotChanged || uiRuntimeChanged || extraSwitchChanged)) {
  const pidPath = join(prismDir, '.daemon.pid');
  const cacheFile = join(prismDir, '.bundle-cache.json');
  const cacheDir = join(prismDir, '.bundle-cache');
  if (existsSync(pidPath)) {
    const raw = readFileSync(pidPath, 'utf8').trim();
    let oldPid = Number(raw);
    if (!Number.isInteger(oldPid) || oldPid <= 0) {
      try { oldPid = Number(JSON.parse(raw)?.pid); } catch {}
    }
    if (Number.isInteger(oldPid) && oldPid > 0) {
      try {
        process.kill(oldPid);
        console.log(`[daemon] Stopped previous obsidian-prism daemon PID ${oldPid}`);
      } catch {}
    }
    try { rmSync(pidPath, { force: true }); } catch {}
  }
  for (const cacheTarget of [cacheFile, cacheDir]) {
    if (existsSync(cacheTarget)) {
      rmSync(cacheTarget, { recursive: true, force: true });
      console.log(`[daemon] Cleared ${cacheTarget}`);
    }
  }

  const daemonMain = join(prismDir, 'sidecars', 'daemon', 'main.mjs');
  if (existsSync(daemonMain)) {
    const child = spawn(process.execPath, [daemonMain], {
      cwd: prismDir,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    console.log(`[daemon] Respawned detached obsidian-prism daemon (PID ${child.pid}).`);
  }
}
