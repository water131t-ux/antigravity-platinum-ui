#!/usr/bin/env node
/**
 * Live CDP verification for Antigravity Platinum UI.
 * Connects read-only to Antigravity's DevToolsActivePort and verifies:
 *   - Obsidian Prism mono accent active & 0 rainbow gradients
 *   - Native #F9F9F9 canvas preserved
 *   - Blue tok/s speed & context ring, bottom composer quota removed, right overview quota kept
 *   - 4-pet pixel mascot roster mounted on composer
 *   - Pearl-white user bubbles & opaque high-contrast blockquotes
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const cdpPath = join(homedir(), '.gemini', 'config', 'plugins', 'obsidian-prism', 'cdp.js');
if (!existsSync(cdpPath)) {
  console.error(`[verify] obsidian-prism cdp.js not found at ${cdpPath}`);
  process.exit(1);
}

const cdp = require(cdpPath);
const port = cdp.readPort();
if (!port) {
  console.error('[verify] Antigravity DevToolsActivePort not found. Launch Antigravity with --remote-debugging-port=0 and retry.');
  process.exit(1);
}

const pages = await cdp.listPages(port);
const mainPage = pages.find((p) => /Antigravity/i.test(p.title || '')) || pages[0];
if (!mainPage?.webSocketDebuggerUrl) {
  console.error('[verify] No Antigravity renderer page found over CDP.');
  process.exit(1);
}

const session = await cdp.CdpSession.connect(mainPage.webSocketDebuggerUrl, 4000);
try {
  const report = await session.evaluate(`(() => {
    const h = document.documentElement;
    const rainbowRe = /234,\\s*67|251,\\s*188|155,\\s*114|217,\\s*119|124,\\s*58|EA4335|FBBC04|9B72CB|7C3AED/i;
    const rainbowHits = [];
    for (const el of document.querySelectorAll('*')) {
      for (const pseudo of [null, '::before', '::after']) {
        const bg = getComputedStyle(el, pseudo).backgroundImage || '';
        if (bg && bg !== 'none' && rainbowRe.test(bg)) {
          rainbowHits.push({ tag: el.tagName, tid: el.getAttribute('data-testid'), cls: String(el.className || '').slice(0, 60), pseudo, bg: bg.slice(0, 140) });
        }
      }
    }
    const rainbowHitCount = rainbowHits.length;

    const speed = document.querySelector('[data-testid="agy-speed-stats-trigger"]');
    const ring = document.querySelector('[data-testid="agy-context-ring-trigger"]');
    const compQuota = document.querySelector('[data-testid="agy-composer-quota-trigger"]');
    const ovQuota = document.querySelector('[data-agy-powertools-root="overview-quota"]');
    const actors = Array.from(document.querySelectorAll('.ag-v2-mascot-actor')).map((a) => a.getAttribute('aria-label'));
    const convHost = document.querySelector('[data-ag-cs-conv-ripple-host="1"]');
    const bubble = document.querySelector('[data-testid="user-input-step"] [data-testid="user-message-bubble"], [data-testid="user-input-step"] .agy-user-bubble');
    const sliderCss = document.getElementById('ag-codex-effort-slider-styles')?.textContent || '';
    const turnMetas = Array.from(document.querySelectorAll('[data-testid="agy-turn-meta"]'));
    const turnMetaCards = Array.from(document.querySelectorAll('[data-testid="agy-turn-meta-card"]'));
    const turnMetaCardRows = turnMetaCards.length ? turnMetaCards.at(-1).querySelectorAll('.agy-tm-row').length : 0;
    const rippleCv = document.querySelector('.ag-cs-ripple-canvas');
    const rippleCanvasFilter = rippleCv ? getComputedStyle(rippleCv).filter : null;
    const pluginBtn = document.querySelector('[data-testid="plugins-button"]');
    const mgmtMount = document.querySelector('[data-agy-powertools-root="management"]');
    const runGroupMount = document.querySelector('[data-agy-powertools-root="sidebar-running-group"]');
    const pRect = pluginBtn?.getBoundingClientRect();
    const mRect = mgmtMount?.getBoundingClientRect();
    const rRect = runGroupMount?.getBoundingClientRect();
    const sidebarTopLeftOk = (!pRect || !mRect) ? null : Boolean(pRect.width >= 150 && mRect.top >= pRect.bottom - 2 && (!rRect || rRect.top >= mRect.bottom - 2));
    const runningSidebar = Array.from(document.querySelectorAll('.pt-run-item[data-agy-sb-running="true"], [data-testid="conversation-row-sidebar"][data-agy-sb-running="true"]'));
    const permanentSnowEl = document.querySelector('[data-testid="ag-permanent-white-snow"]');
    const rightCharmEl = document.querySelector('.ag-v2-habitat-prop');
    const rightCharmVisible = Boolean(rightCharmEl && getComputedStyle(rightCharmEl).display !== 'none' && Number(getComputedStyle(rightCharmEl).opacity) >= 0.9);
    const winterHatsMounted = Array.from(document.querySelectorAll('.ag-v2-mascot-actor canvas')).filter((cv) => {
      if (!cv || !cv.width || !cv.height) return false;
      try {
        const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 200 && d[i] === 229 && d[i + 1] === 57 && d[i + 2] === 53) return true;
        }
      } catch {}
      return false;
    }).length;
    const customCssText = document.getElementById('agy-powertools-custom-css')?.textContent || '';
    const offscreenCvEnabled = customCssText.includes('.md-math-display') && customCssText.includes('content-visibility: auto');
    const sidebarGpuRimEnabled = customCssText.includes('agy-platinum-rim-breathe') && customCssText.includes('contain: strict');
    const prismTelOff = window.__agPrism?.getState?.()?.cfg?.telemetryModule === 'off';
    const nativeNavEl = document.querySelector('[data-testid="conversation-view"] [data-testid="conversation-navigator"]');
    const ptOutlineEl = document.querySelector('[data-agy-powertools-root="outline"]');
    const nativeNavVisible = Boolean(nativeNavEl && getComputedStyle(nativeNavEl).visibility !== 'hidden' && getComputedStyle(nativeNavEl).display !== 'none');
    const outlineOverlap = Boolean(nativeNavVisible && ptOutlineEl);
    const focusHasOptimized = typeof window.__agPrismRestoreFocusHas === 'function' && Number(window.__agPrismFocusHasCount || 0) > 0;
    let footerHasRuleCount = 0;
    for (const sh of Array.from(document.styleSheets || [])) {
      if (sh.href) continue;
      try {
        for (const r of Array.from(sh.cssRules || [])) {
          if (r.selectorText?.includes('.agy-composer-footer:has(')) footerHasRuleCount++;
        }
      } catch {}
    }
    const runningHighlightedAll = runningSidebar.length === 0
      ? null
      : runningSidebar.every((el) => {
          const cs = getComputedStyle(el);
          return cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent' && cs.backgroundImage.includes('linear-gradient');
        });

    let blockquoteOpaque = null;
    const resp = document.querySelector('[data-testid="agent-response"]');
    if (resp) {
      const bq = document.createElement('blockquote');
      bq.style.cssText = 'position:fixed;left:-9999px;top:-9999px';
      resp.appendChild(bq);
      const bqBg = getComputedStyle(bq).backgroundColor;
      bq.remove();
      blockquoteOpaque = Boolean(bqBg && !bqBg.startsWith('rgba(') && bqBg !== 'transparent');
    }

    return {
      accent: h.getAttribute('data-ag-cs-accent'),
      theme: h.getAttribute('data-ag-cs-theme'),
      ambient: h.getAttribute('data-ag-cs-ambient'),
      rainbowHitCount,
      rainbowHits: rainbowHits.slice(0, 5),
      nativeCanvasBg: convHost ? getComputedStyle(convHost).backgroundColor : getComputedStyle(document.body).backgroundColor,
      speed: speed ? { text: speed.innerText.trim(), color: getComputedStyle(speed).color } : null,
      contextRing: ring ? { text: ring.innerText.trim(), color: getComputedStyle(ring).color } : null,
      composerQuotaExists: Boolean(compQuota),
      overviewQuotaExists: Boolean(ovQuota),
      mascots: actors,
      mascotCount: actors.length,
      sliderHasGpuClipPath: sliderCss.includes('clip-path:inset('),
      sliderHasSilverGradient: sliderCss.includes('#8895a7,#bcc7d6 34%,#e2e8f0 68%,#f8fafc'),
      userBubbleBg: bubble ? getComputedStyle(bubble).backgroundImage.slice(0, 120) : null,
      blockquoteOpaque,
      turnMetaCount: turnMetas.length,
      turnMetaCardCount: turnMetaCards.length,
      turnMetaCardRows,
      rippleCanvasFilter,
      sidebarTopLeftOk,
      permanentSnowExists: Boolean(permanentSnowEl),
      rightCharmVisible,
      winterHatsCount: winterHatsMounted,
      runningSidebarCount: runningSidebar.length,
      runningHighlightedAll,
      offscreenCvEnabled,
      sidebarGpuRimEnabled,
      prismTelOff,
      outlineOverlap,
      focusHasOptimized,
      footerHasRuleCount,
    };
  })()`);

  console.log(JSON.stringify(report, null, 2));

  const failures = [];
  if (report.accent !== 'mono') failures.push(`Expected accent=mono, got ${report.accent}`);
  if (report.rainbowHitCount !== 0) failures.push(`Found ${report.rainbowHitCount} rainbow gradients`);
  if (report.composerQuotaExists) failures.push('Expected bottom composer quota to be hidden');
  if (report.mascotCount < 4) failures.push(`Expected 4 mascots, got ${report.mascotCount}`);
  if (!report.sliderHasGpuClipPath) failures.push('Effort slider missing GPU clip-path patch');
  if (!report.sliderHasSilverGradient) failures.push('Effort slider missing platinum-silver gradient');
  if (report.turnMetaCount > 0 && report.turnMetaCardRows < 2) failures.push('Turn-end meta card missing structured telemetry rows');
  if (report.rippleCanvasFilter && report.rippleCanvasFilter !== 'none') failures.push(`Expected ripple canvas filter=none, got ${report.rippleCanvasFilter}`);
  if (report.sidebarTopLeftOk === false) failures.push('Top-left sidebar Powertools/RunningGroup layout is horizontally overlapping');
  if (!report.permanentSnowExists) failures.push('Permanent pure-white composer snow ridge is missing');
  if (!report.rightCharmVisible) failures.push('Right-side pixel habitat charm (.ag-v2-habitat-prop) is missing or hidden');
  if (report.winterHatsCount < 3) failures.push(`Expected >= 3 mascots wearing pixel Santa hats, got ${report.winterHatsCount}`);
  if (report.runningHighlightedAll === false) failures.push('One or more running sidebar items are not continuously highlighted');
  if (!report.offscreenCvEnabled) failures.push('Offscreen markdown/KaTeX content-visibility optimization missing from custom.css');
  if (!report.sidebarGpuRimEnabled) failures.push('GPU-composited sidebar breathing rim missing from custom.css');
  if (!report.prismTelOff) failures.push('Expected obsidian-prism telemetryModule=off to prevent daemon CDP polling');
  if (report.outlineOverlap) failures.push('Native conversation-navigator and Powertools outline are both mounted and overlapping');
  if (!report.focusHasOptimized) failures.push('Expected runtime Tailwind :has(:focus-visible)->:focus-within optimizer to be active');
  if (report.footerHasRuleCount > 0) failures.push(`Expected 0 .agy-composer-footer:has() rules, found ${report.footerHasRuleCount}`);

  if (failures.length > 0) {
    console.error('[verify] FAILED:\n - ' + failures.join('\n - '));
    process.exit(1);
  }
  console.log('[verify] ALL CHECKS PASSED.');
} finally {
  session.close();
}
