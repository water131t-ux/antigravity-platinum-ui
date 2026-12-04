---
name: antigravity-platinum-ui
description: >-
  Installs, configures, patches, and verifies a unified Platinum White-Silver
  and Sapphire Blue UI suite for Google Antigravity Desktop (2.33+) on Windows,
  combining Agy Powertools, Obsidian Prism (with 0ms model-picker click and GPU
  clip-path effort-slider patches), HarmonyOS Sans SC multi-weight fonts,
  4-mascot composer pets, ASCII ripple background, and live CDP verification.
  Use when the user asks to replicate, install, restore, or troubleshoot this
  Antigravity Platinum Silver UI setup on a new machine or after an update.
---

# Antigravity Platinum UI Skill

Sets up a conflict-free dual-plugin Antigravity Desktop experience combining:

- **Agy Powertools** (`WhiteBr1ck/agy-powertools`, MIT): Chinese localization (`zh-CN`), HarmonyOS Sans SC multi-weight typography, `Powertools` sidebar & `进行中` running monitor group, 3D orb task progress, right-hand `当前额度` 5h/weekly panel, subagent telemetry, blue `tok/s` speed & context ring + harmonized blue-silver context breakdown popup, composer working beam, turn-end telemetry summary line + hover detail card, and custom CSS hot-reload.
- **Obsidian Prism** (`RMvdesi/obsidian-prism`, GPL-3.0): `host` native canvas + `mono` platinum-silver optical shaders, ASCII background ripple & airy bottom silver mist, Home Studio dashboard, `10Ne` periodic-table model badge, 4-pet pixel mascot roster (`Claude Clawd`, `Gemini Cat`, `GPT Dragon`, `DeepSeek Whale`), and starfield reasoning effort slider.
- **Local UX & Telemetry Patches**:
  - `agy-powertools` (`scripts/apply-powertools-patches.mjs`): exposes per-turn context window, thinking/text output split, and streaming duration in `session-parser.mjs`; upgrades `ResponseTurnMeta` in `native-ui.js` to show a compact turn-end summary line (`Model · In ... · Out ... · Cache ... · ... tok/s`) with a floating hover detail card (`当前上下文`, `本轮输出`, `本轮累计输入`, `速度与耗时` + step count badge); fixes top-left sidebar anchor resolution when Antigravity wraps `[data-testid="plugins-button"]` inside a horizontal `group/plugin-row` container; and eliminates conversation-switch forced synchronous reflows & full-DOM scans (`findNativeSpinners`, `resolveOverviewHost`, `isNativeScroll`, `isElementVisuallyHidden` during `outlineGracePending`, `clearViewportProps` Windows guard, `turnMeta`, `onResolved` async mount, replacing `:has()` on `conversation-view` & `.agy-composer-footer`, `native-i18n.js` `TreeWalker` `FILTER_REJECT` pruning of KaTeX/Markdown subtrees, and O(1) `pageSource`/`collectActiveChildren`).
  - `obsidian-prism` (`scripts/apply-prism-patches.mjs`, GPL-3.0): removes 420ms pointer-hold hijack on normal model-selector clicks (0ms native menu open; direct click on the `10Ne` keycap still opens the 2D Periodic Picker); replaces effort-slider layout-reflow `width` updates with GPU `clip-path` and adapts the effort slider + Claude dither canvas to bright brushed platinum-silver in `mono` mode; optimizes rapid background-click ASCII ripples (`ripple-core.js` + `home-ripple-host.js`, 60 FPS vsync, zero CSS `filter`); adds a permanent pure-white composer snow ridge with gentle white snowfall, native `PX=3` pixel Santa hats & snow tufts on all 4 mascots (rider-aware when Whale sits on Clawd), and preserves the right-side pixel habitat charm at `z-index: 16`; and eliminates conversation-switch stalls (`isHidEl`/`measureCardClr` + 650ms `__agPrismSwitchUntil` window guarding all `measureCrabClearanceAll` sites, deferring `home-ripple-host`/`prism-rim-canvas` ticks and `effort-slider`/`host-i18n` observers, caching `conv-aura`/`findTkCards`, atomically upgrading host Tailwind v4 `:has(:focus-visible)` rules in memory to `:focus-within` with full teardown restoration, and keeping `telemetryModule: "off"`).
- **Platinum White-Silver Stylesheet** (`resources/custom.css`): Keeps the original `#F9F9F9` light canvas and native sidebar color while delivering pearl-white machined-silver user bubbles, continuously highlighted pearl-white cards for **all** running and active sidebar conversations (with a pure GPU-composited platinum breathing rim replacing 12 main-thread blur animations), offscreen Markdown/KaTeX `content-visibility: auto` isolation (cutting math-heavy conversation switch `RecalcStyle` by >70%), opaque high-contrast blockquotes/tables/code blocks (zero ASCII bleed-through), zero-rainbow chrome sweeps, and full dark-mode parity.

> [!IMPORTANT]
> Never force-kill or terminate `Antigravity.exe` while running inside an active Antigravity session. Only restart the detached `obsidian-prism` sidecar daemon when refreshing patched channels, and ask the user to restart Antigravity manually if a fresh install needs its initial CDP attach.

## Prerequisites

- Windows 10/11 with PowerShell 5.1+ or PowerShell 7 (`pwsh`)
- Node.js `>= 22.13` and `git`
- Google Antigravity Desktop `2.33+` launched with `--remote-debugging-port=0` (or via `AntigravityLauncher`, which `apply-presets.mjs` can patch automatically)

## Procedure

### Option A: One-Command Full Setup (Recommended)

Run the PowerShell orchestrator from this skill directory:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ./scripts/install.ps1
```

Supported flags:
- `-SkipUpstream` — Skip cloning/installing `agy-powertools` and `obsidian-prism` (use when both plugins are already installed and you only want to re-apply presets, CSS, and patches).
- `-SkipFonts` — Skip downloading and registering HarmonyOS Sans SC fonts.
- `-DryRun` — Print planned steps without modifying files.

### Option B: Step-by-Step Execution

1. **Install upstream plugins** (if not already present under `~/.gemini/config/plugins/`):
   - Clone `https://github.com/WhiteBr1ck/agy-powertools.git` and run its `install.ps1`.
   - Clone `https://github.com/RMvdesi/obsidian-prism.git` (tag `v1.0.9-beta.2` or compatible release) and run `node tools/install-plugin.cjs --install --no-shortcuts`.
2. **Install HarmonyOS Sans SC multi-weight fonts** (Light, Regular, Medium, Bold into per-user Windows Fonts without UAC):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File ./scripts/install-fonts.ps1
   ```
3. **Apply clean presets & custom CSS** (non-destructive merge into Powertools `settings.json`, copies `resources/custom.css`, writes conflict-free `obsidian-prism/config.json`, creates `.bak` backups first):
   ```powershell
   node ./scripts/apply-presets.mjs
   ```
4. **Apply turn-end telemetry patches to `agy-powertools`** (idempotent; validates JS syntax with `node --check`, gracefully recycles only the Powertools sidecar):
   ```powershell
   node ./scripts/apply-powertools-patches.mjs
   ```
5. **Apply UX/performance patches to `obsidian-prism` and refresh daemon** (idempotent; validates JS syntax with `node --check`, clears `.bundle-cache.json`, restarts only the detached prism daemon):
   ```powershell
   node ./scripts/apply-prism-patches.mjs
   ```
6. **Verify live rendering over CDP**:
   ```powershell
   node ./scripts/verify-live.mjs
   ```
   Confirm:
   - `accent === "mono"` and `rainbowHitCount === 0`
   - `speed.color === "rgb(37, 99, 235)"` and `contextRing.color === "rgb(37, 99, 235)"` (light mode)
   - `composerQuotaExists === false` and `overviewQuotaExists === true`
   - `mascotCount === 4` (`Gemini Cat`, `Claude Clawd`, `GPT Dragon`, `DeepSeek Whale`)
   - `blockquoteOpaque === true`, `runningHighlightedAll !== false`, and `turnMetaCardRows >= 2` (on completed turns)

## Customization & Troubleshooting

See [references/architecture.md](./references/architecture.md) for the Powertools vs. Obsidian Prism ownership split, CSS specificity rules, Windows `prefers-reduced-motion` handling, and quick recipes (e.g., switching mascot count to 3 pets or reverting presets).
