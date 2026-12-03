#Requires -Version 5.1
[CmdletBinding()]
param(
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

$base = 'https://raw.githubusercontent.com/ajacocks/harmonyos-sans-font/main/HarmonyOS_Sans_SC'
$userFontsDir = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\Fonts'
New-Item -ItemType Directory -Force -Path $userFontsDir | Out-Null

$fonts = @(
  @{ File = 'HarmonyOS_Sans_SC_Light.ttf';   RegName = 'HarmonyOS Sans SC Light (TrueType)' }
  @{ File = 'HarmonyOS_Sans_SC_Regular.ttf'; RegName = 'HarmonyOS Sans SC Regular (TrueType)' }
  @{ File = 'HarmonyOS_Sans_SC_Medium.ttf';  RegName = 'HarmonyOS Sans SC Medium (TrueType)' }
  @{ File = 'HarmonyOS_Sans_SC_Bold.ttf';    RegName = 'HarmonyOS Sans SC Bold (TrueType)' }
)

foreach ($item in $fonts) {
  $dest = Join-Path $userFontsDir $item.File
  $needsDownload = $Force -or -not (Test-Path -LiteralPath $dest) -or ((Get-Item -LiteralPath $dest).Length -lt 5000000)
  if ($needsDownload) {
    Write-Host "[fonts] Downloading $($item.File)..."
    curl.exe -sSL --fail "$base/$($item.File)" -o $dest
  } else {
    Write-Host "[fonts] Already present: $($item.File)"
  }

  # Verify SFNT TrueType/OpenType magic header
  $bytes = [System.IO.File]::ReadAllBytes($dest)
  if ($bytes.Length -lt 12) { throw "Invalid font file (too small): $($item.File)" }
  $magic = ($bytes[0] -shl 24) -bor ($bytes[1] -shl 16) -bor ($bytes[2] -shl 8) -bor $bytes[3]
  if ($magic -ne 0x00010000 -and $magic -ne 0x4F54544F) {
    throw "Invalid SFNT font header in $($item.File): 0x$($magic.ToString('X8'))"
  }
}

$regPath = 'HKCU:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts'
if (-not (Test-Path -LiteralPath $regPath)) {
  New-Item -Path $regPath -Force | Out-Null
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class AgyFontRegistrar {
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]
    public static extern int AddFontResourceW(string lpFileName);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern bool SendNotifyMessageW(IntPtr hWnd, uint Msg, UIntPtr wParam, IntPtr lParam);
}
"@

foreach ($item in $fonts) {
  $dest = Join-Path $userFontsDir $item.File
  Set-ItemProperty -Path $regPath -Name $item.RegName -Value $dest
  [void][AgyFontRegistrar]::AddFontResourceW($dest)
  Write-Host "[fonts] Registered $($item.RegName)"
}

# Broadcast WM_FONTCHANGE (0x001D) to HWND_BROADCAST (0xFFFF)
[void][AgyFontRegistrar]::SendNotifyMessageW([IntPtr]0xFFFF, 0x001D, [UIntPtr]::Zero, [IntPtr]::Zero)
Write-Host '[fonts] HarmonyOS Sans SC (4 weights) installed and activated.'
