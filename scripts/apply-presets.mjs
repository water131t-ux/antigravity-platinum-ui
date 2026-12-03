#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const dryRun = process.argv.includes('--dry-run');

const home = homedir();
const geminiDir = join(home, '.gemini');
const powertoolsDataDir = join(geminiDir, 'antigravity', 'plugin_data', 'agy-powertools');
const powertoolsSettingsPath = join(powertoolsDataDir, 'settings.json');
const powertoolsCssPath = join(powertoolsDataDir, 'custom.css');
const prismPluginDir = join(geminiDir, 'config', 'plugins', 'obsidian-prism');
const prismConfigPath = join(prismPluginDir, 'config.json');

const presetSettings = JSON.parse(readFileSync(join(rootDir, 'resources', 'powertools-preset.json'), 'utf8'));
const presetPrism = JSON.parse(readFileSync(join(rootDir, 'resources', 'prism-config.json'), 'utf8'));
const customCss = readFileSync(join(rootDir, 'resources', 'custom.css'), 'utf8');

function backupIfExists(filePath) {
  if (!existsSync(filePath)) return;
  const bak = `${filePath}.bak`;
  if (!existsSync(bak)) {
    if (dryRun) {
      console.log(`[dry-run] Would back up ${filePath} -> ${bak}`);
    } else {
      copyFileSync(filePath, bak);
      console.log(`[backup] Created ${bak}`);
    }
  }
}

// 1. Merge Powertools visual/telemetry preset non-destructively
let existingSettings = {};
if (existsSync(powertoolsSettingsPath)) {
  try {
    existingSettings = JSON.parse(readFileSync(powertoolsSettingsPath, 'utf8'));
  } catch (err) {
    throw new Error(`Failed to parse existing ${powertoolsSettingsPath}: ${err.message}`);
  }
}
const mergedSettings = { ...existingSettings, ...presetSettings };

if (dryRun) {
  console.log(`[dry-run] Would merge ${Object.keys(presetSettings).length} keys into ${powertoolsSettingsPath}`);
  console.log(`[dry-run] Would write ${customCss.length} bytes to ${powertoolsCssPath}`);
} else {
  mkdirSync(powertoolsDataDir, { recursive: true });
  backupIfExists(powertoolsSettingsPath);
  backupIfExists(powertoolsCssPath);
  writeFileSync(powertoolsSettingsPath, `${JSON.stringify(mergedSettings, null, 2)}\n`, 'utf8');
  writeFileSync(powertoolsCssPath, customCss, 'utf8');
  console.log(`[powertools] Merged visual preset -> ${powertoolsSettingsPath}`);
  console.log(`[powertools] Deployed Platinum Silver stylesheet -> ${powertoolsCssPath}`);
}

// 2. Write conflict-free Obsidian Prism config
let existingPrism = {};
if (existsSync(prismConfigPath)) {
  try {
    existingPrism = JSON.parse(readFileSync(prismConfigPath, 'utf8'));
  } catch {
    existingPrism = {};
  }
}
const mergedPrism = { ...existingPrism, ...presetPrism };

if (dryRun) {
  console.log(`[dry-run] Would write ${Object.keys(mergedPrism).length} keys to ${prismConfigPath}`);
} else {
  mkdirSync(prismPluginDir, { recursive: true });
  backupIfExists(prismConfigPath);
  writeFileSync(prismConfigPath, `${JSON.stringify(mergedPrism, null, 2)}\n`, 'utf8');
  console.log(`[prism] Applied conflict-free mono/quad preset -> ${prismConfigPath}`);
}

// 3. Optional Windows AntigravityLauncher proxy script CDP flag check
if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
  const proxyScript = join(process.env.LOCALAPPDATA, 'AntigravityLauncher', 'Antigravity-proxy.ps1');
  if (existsSync(proxyScript)) {
    const raw = readFileSync(proxyScript, 'utf8');
    if (!raw.includes('--remote-debugging-port=')) {
      const target = /\$argsList\s*=\s*@\(\)/;
      if (target.test(raw)) {
        const patched = raw.replace(
          target,
          `$argsList = @()\n# Ensure Antigravity exposes DevToolsActivePort for Powertools and Obsidian Prism\nif (-not ($args -match '^--remote-debugging-port=')) { $argsList += '--remote-debugging-port=0' }`
        );
        if (dryRun) {
          console.log(`[dry-run] Would add --remote-debugging-port=0 to ${proxyScript}`);
        } else {
          backupIfExists(proxyScript);
          writeFileSync(proxyScript, patched, 'utf8');
          console.log(`[launcher] Added --remote-debugging-port=0 guard -> ${proxyScript}`);
        }
      } else {
        console.log(`[launcher] Detected ${proxyScript} without --remote-debugging-port=0; inspect manually if plugins do not attach.`);
      }
    } else {
      console.log(`[launcher] CDP flag already present in ${proxyScript}`);
    }
  }
}
