param([Parameter(Mandatory = $true)][string]$Version)
$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
$root = Split-Path -Parent $PSScriptRoot
$target = (Get-Item -LiteralPath (Join-Path $root "release\$Version\Engineering Studio-win32-x64\Engineering Studio.exe")).FullName
$icon = (Get-Item -LiteralPath (Join-Path $PSScriptRoot 'studio.ico')).FullName
$path = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Engineering Studio.lnk'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($path)
if ((Test-Path -LiteralPath $path) -and !$link.TargetPath.StartsWith((Join-Path $root 'release\'),[StringComparison]::OrdinalIgnoreCase)) { throw 'An unrelated shortcut already exists.' }
$link.TargetPath=$target
$link.Arguments=''
$link.WorkingDirectory=Split-Path -Parent $target
$link.Description="Open Engineering Studio $Version"
$link.IconLocation="$icon,0"
$link.Save()
if (-not ('StudioDesktopRefresh' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class StudioDesktopRefresh {
    [DllImport("shell32.dll", CharSet=CharSet.Unicode)]
    public static extern void SHChangeNotify(int eventId, uint flags, string path, IntPtr unused);
}
'@
}
[StudioDesktopRefresh]::SHChangeNotify(0x00001000,0x0005,(Split-Path -Parent $path),[IntPtr]::Zero)
$check=$shell.CreateShortcut($path)
if ($check.TargetPath -ne $target -or $check.Arguments -or !(Test-Path -LiteralPath $check.TargetPath) -or !$check.IconLocation.StartsWith($icon)) { throw 'Could not verify desktop shortcut.' }
$check | Select-Object FullName,TargetPath,IconLocation,WorkingDirectory | Format-List
