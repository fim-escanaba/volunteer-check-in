# Builds the frontend, the server (with the frontend embedded) and the Windows
# installer. Output: dist\MIESCVolunteerCheckIn-Setup-<version>.exe
#
#   powershell -ExecutionPolicy Bypass -File scripts\build.ps1 [-SkipInstaller]

param(
    [switch]$SkipInstaller
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Invoke-Step([string]$name, [scriptblock]$block) {
    Write-Host "==> $name" -ForegroundColor Cyan
    & $block
    if ($LASTEXITCODE -ne 0) { throw "$name failed (exit code $LASTEXITCODE)" }
}

Push-Location "$root\web"
try {
    Invoke-Step 'Installing frontend dependencies' { npm ci }
    Invoke-Step 'Building frontend' { npm run build }
} finally { Pop-Location }

Push-Location "$root\server"
try {
    Invoke-Step 'Running server tests' { cargo test --release }
    Invoke-Step 'Building server' { cargo build --release }
} finally { Pop-Location }

if ($SkipInstaller) { return }

$version = (Select-String -Path "$root\server\Cargo.toml" -Pattern '^version\s*=\s*"([^"]+)"' |
    Select-Object -First 1).Matches[0].Groups[1].Value

$iscc = @(
    (Get-Command ISCC.exe -ErrorAction SilentlyContinue).Source,
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
    "$env:ProgramFiles\Inno Setup 6\ISCC.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $iscc) { throw 'Inno Setup 6 (ISCC.exe) not found. Install it from https://jrsoftware.org/isdl.php' }

Invoke-Step "Building installer v$version" { & $iscc "/DAppVersion=$version" "$root\installer\setup.iss" }
Write-Host "Installer written to $root\dist" -ForegroundColor Green
