# Third-Party Notices

This skill installs and configures upstream third-party projects directly from
their official repositories rather than redistributing their full codebases.
All upstream copyrights and licenses remain with their respective authors.

## 1. Agy Powertools
- **Repository**: https://github.com/WhiteBr1ck/agy-powertools
- **License**: MIT License
- **Usage**: Installed via the upstream installer (`install.ps1`). This skill
  merges a curated visual/telemetry settings preset, deploys `custom.css` into
  the user's `agy-powertools` plugin data directory, and applies an idempotent
  local patch (`scripts/apply-powertools-patches.mjs`) to `lib/session-parser.mjs`
  and `lib/native-ui.js` for the turn-end summary line, structured hover detail
  card, and top-left sidebar `flex-col` anchor fix.

## 2. Obsidian Prism
- **Repository**: https://github.com/RMvdesi/obsidian-prism
- **Author**: RMvdesi
- **License**: GNU General Public License v3.0 (GPL-3.0-only)
- **Usage**: Installed via the upstream installer (`tools/install-plugin.cjs`).
  `scripts/apply-prism-patches.mjs` applies two clearly marked local
  modifications to the user's installed copy of `obsidian-prism`:
  1. `vendor/periodic-picker/periodic-2d-picker.js`: passes normal clicks on the
     model-selector button straight through to the host menu (0ms latency) while
     keeping direct clicks on `.ag-pp-mini-keycap` opening the 2D Periodic Picker.
  2. `vendor/effort-slider/upstream-client.js`: replaces layout-reflow `width`
     updates with GPU `clip-path`, removes per-frame star teardown/rebuild during
     drag, and upgrades the `mono` accent palette (slider energy bar, Claude
     dither canvas, and max-tier flash) to bright brushed platinum-silver.
  3. `ripple-core.js` & `home-ripple-host.js`: eliminates rapid-click backdrop
     stutter via LUT `boostSpeeds`, click-source capping, zero CPU cloud noise
     in GPU mode, CFL-safe `1/400` stepping, and 60 FPS vsync during active
     conversation ripples.
  4. `dual-mascot-rig.js`: adds a permanent pure-white composer snow ridge with
     lightweight GPU snow motes, native `PX=3` pixel-art Santa hats & snow
     dusting on all 4 mascots (rider-aware), and keeps `.ag-v2-habitat-prop`
     always visible above the snow ridge.
- In compliance with GPL-3.0, this repository is licensed under GPL-3.0 and
  preserves upstream `LICENSE` and attribution notices untouched.

## 3. HarmonyOS Sans SC
- **Copyright**: Huawei Device Co., Ltd.
- **License**: HarmonyOS Sans Font License (free for personal and commercial use)
- **Download Source**: https://github.com/ajacocks/harmonyos-sans-font
- **Usage**: Downloaded on demand by `scripts/install-fonts.ps1` into the user's
  local Windows Fonts folder (`%LOCALAPPDATA%\Microsoft\Windows\Fonts`).
