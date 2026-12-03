#Requires -Version 5.1
[CmdletBinding()]
param(
  [switch]$SkipUpstream,
  [switch]$SkipFonts,
  [switch]$DryRun,
  [string]$PrismRef = 'v1.0.9-beta.2'
)

$ErrorActionPreference = 'Stop'
$skillRoot = Split-Path -Parent $PSScriptRoot
$pluginsRoot = Join-Path $env:USERPROFILE '.gemini\config\plugins'
$nodeExe = (Get-Command node -ErrorAction Stop).Source

Write-Host '=== Antigravity Platinum UI Installer ==='
Write-Host "Skill root : $skillRoot"
Write-Host "Node.js    : $nodeExe"

if (-not $SkipUpstream) {
  $tmpRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("agy-platinum-install-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
  try {
    if ($DryRun) {
      Write-Host "[dry-run] Would clone & install WhiteBr1ck/agy-powertools"
      Write-Host "[dry-run] Would clone & install RMvdesi/obsidian-prism ($PrismRef)"
    } else {
      New-Item -ItemType Directory -Force -Path $tmpRoot | Out-Null

      # 1. Agy Powertools (MIT)
      $ptClone = Join-Path $tmpRoot 'agy-powertools'
      Write-Host '[1/6] Installing upstream WhiteBr1ck/agy-powertools...'
      git clone --depth 1 https://github.com/WhiteBr1ck/agy-powertools.git $ptClone
      powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ptClone 'install.ps1')

      # 2. Obsidian Prism (GPL-3.0)
      $prismClone = Join-Path $tmpRoot 'obsidian-prism'
      Write-Host "[2/6] Installing upstream RMvdesi/obsidian-prism ($PrismRef)..."
      git clone --depth 1 --branch $PrismRef https://github.com/RMvdesi/obsidian-prism.git $prismClone
      Push-Location $prismClone
      try {
        & $nodeExe tools/install-plugin.cjs --install --no-shortcuts
      } finally {
        Pop-Location
      }
    }
  } finally {
    if (-not $DryRun -and (Test-Path -LiteralPath $tmpRoot)) {
      Remove-Item -LiteralPath $tmpRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
} else {
  Write-Host '[1-2/6] Skipping upstream plugin installation (-SkipUpstream).'
}

# 3. HarmonyOS Sans SC fonts
if (-not $SkipFonts) {
  if ($DryRun) {
    Write-Host '[dry-run] Would install HarmonyOS Sans SC (4 weights) via scripts/install-fonts.ps1'
  } else {
    Write-Host '[3/6] Installing HarmonyOS Sans SC fonts...'
    powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'install-fonts.ps1')
  }
} else {
  Write-Host '[3/6] Skipping HarmonyOS Sans SC font installation (-SkipFonts).'
}

# 4. Presets & custom CSS
Write-Host '[4/6] Applying presets and Platinum White-Silver custom.css...'
$presetArgs = @((Join-Path $PSScriptRoot 'apply-presets.mjs'))
if ($DryRun) { $presetArgs += '--dry-run' }
& $nodeExe @presetArgs

# 5. Agy Powertools turn-end telemetry summary & hover detail card patches
Write-Host '[5/6] Applying agy-powertools turn-end telemetry summary & hover card patches...'
$ptPatchArgs = @((Join-Path $PSScriptRoot 'apply-powertools-patches.mjs'))
if ($DryRun) { $ptPatchArgs += '--dry-run' }
& $nodeExe @ptPatchArgs

# 6. Obsidian Prism local UX/perf patches
Write-Host '[6/6] Applying obsidian-prism 0ms click + GPU silver slider patches...'
$patchArgs = @((Join-Path $PSScriptRoot 'apply-prism-patches.mjs'))
if ($DryRun) { $patchArgs += '--dry-run' }
& $nodeExe @patchArgs

if (-not $DryRun) {
  Write-Host ''
  Write-Host 'Done! If this was a fresh plugin install, restart Antigravity once.'
  Write-Host 'Then run live CDP verification:'
  Write-Host "  node `"$(Join-Path $PSScriptRoot 'verify-live.mjs')`""
}
