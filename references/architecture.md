# Architecture & Customization Notes

## 1. Dual-Plugin Coexistence Boundary

To avoid DOM conflicts and double-rendering between **Agy Powertools** and **Obsidian Prism**, each plugin owns a non-overlapping set of features:

| Feature Area | Owner | Notes |
| :--- | :--- | :--- |
| Localization (`zh-CN`), typography (`HarmonyOS Sans SC`), compact line height | **Agy Powertools** | Prism `hostLocalization: "off"` |
| Left sidebar layout, `Powertools` nav, `进行中` running group, running pulse rim | **Agy Powertools** | Prism `sidebarRestyle: false`, `sidebar: "off"` |
| Context ring, `tok/s` speed, right-hand 3D orb task progress & `当前额度` | **Agy Powertools** | `composerQuota: false` (keeps right overview quota, removes bottom duplicate); Prism `telemetryModule: "auto"` yields automatically |
| Home Studio dashboard, ASCII background ripple, bottom horizon mist | **Obsidian Prism** | `homeLayout: "studio"`, `convRipple: "medium"`, `ambientIntensity: "100"`, `ignoreReducedMotion: true` |
| 4-pet pixel mascot stage, `10Ne` element badge, reasoning effort slider | **Obsidian Prism** | `mascot: "quad"`, `periodicModelPicker: "standard"`, `effortSliderModule: "on"` |
| Context menu, Omni bar, smooth caret, thought translate | **Disabled in Prism** | Avoids hijacking native Antigravity editing and Powertools shortcuts |

## 2. Important Windows & CSS Engineering Details

1. **Stylesheet Injection Order & Specificity**:
   - Obsidian Prism injects `#ag-prism-css` into `<head>` *after* `#agy-powertools-custom-css`.
   - Any rule in `resources/custom.css` overriding an Obsidian Prism selector uses resilient attribute specificity (`html[lang][data-ag-cs-style]...` or `html[lang]:not(.dark):not(#_) body ...`) so rules never drop if the window reloads unfocused before async font detection attaches `data-agy-custom-font`.
2. **Windows `prefers-reduced-motion`**:
   - Many Windows installations have `prefers-reduced-motion: reduce` enabled (e.g., remote desktop or performance profiles), which silently disables `convRipple` and animations unless `ignoreReducedMotion: true` is set in `obsidian-prism/config.json`.
3. **Antigravity Proxy Launchers & CDP Port**:
   - Both plugins attach via Antigravity's `DevToolsActivePort` (`--remote-debugging-port=0`).
   - If you launch Antigravity through `%LOCALAPPDATA%\AntigravityLauncher\Antigravity-proxy.ps1`, `scripts/apply-presets.mjs` ensures `--remote-debugging-port=0` is appended automatically if absent.
4. **Daemon Hot-Swap Rule**:
   - Obsidian Prism caches compiled channel bundles in `.bundle-cache.json` and daemon memory.
   - After modifying `vendor/periodic-picker/periodic-2d-picker.js` or `vendor/effort-slider/upstream-client.js`, stop **only** the detached prism daemon PID (from `.daemon.pid`), delete `.bundle-cache.json`, respawn the daemon detached, and hot-reload the channel—never kill `Antigravity.exe`.

## 3. Quick Customization Recipes

- **Change mascot lineup** (`~/.gemini/config/plugins/obsidian-prism/config.json` → `"mascot"`):
  - `"quad"` — All 4: Claude Crab + Gemini Cat + GPT Dragon + DeepSeek Whale (default)
  - `"r:c1,k1,d1"` — 3 pets: Claude Crab + Gemini Cat + GPT Dragon (no Whale)
  - `"crab"` — Classic 2 pets: Claude Crab + Gemini Cat
  - `"off"` — Disable composer pets
- **Restore bottom composer quota ring**:
  - Set `"composerQuota": true` in `~/.gemini/antigravity/plugin_data/agy-powertools/settings.json` (already pre-styled to match crisp blue in `custom.css`).
- **Adjust bottom silver mist intensity**:
  - Edit `.ag-cs-conv-aura-host` (`opacity` and `brightness`) in `~/.gemini/antigravity/plugin_data/agy-powertools/custom.css` — Powertools hot-reloads CSS changes within ~1 second.
