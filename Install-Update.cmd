@echo off
setlocal
set "RITO_INSTALLER=%~f0"
powershell.exe -NoProfile -Command "$source = [IO.File]::ReadAllText($env:RITO_INSTALLER); & ([scriptblock]::Create(($source -split '(?m)^# POWERSHELL-START', 2)[1]))"
if errorlevel 1 (
  echo Installation failed. Check the message above and retry.
  pause
  exit /b 1
)
start "" explorer.exe "%LOCALAPPDATA%\RitoChatbot"
exit /b 0
# POWERSHELL-START
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Join-Path $env:LOCALAPPDATA 'RitoChatbot'
$runtime = Join-Path $root 'node-v22.23.1-win-x64'
$userDir = Join-Path $root 'Chatbot-AI'
$active = Join-Path $root 'current.txt'
$projects = @('Chatbot-AI', 'LoanCorp-API')

function Get-Archive([string]$url, [string]$folder, [string]$checksum) {
    $archive = Join-Path $root 'download.zip'
    & curl.exe -fsSL --retry 3 --connect-timeout 20 -o $archive $url
    if ($LASTEXITCODE) { throw "Download failed: $url" }
    if ($checksum) {
        $sha256 = [Security.Cryptography.SHA256]::Create()
        try {
            $hash = $sha256.ComputeHash([IO.File]::ReadAllBytes($archive))
            if ([BitConverter]::ToString($hash).Replace('-','') -ne $checksum) {
                throw 'Node.js checksum mismatch.'
            }
        } finally { $sha256.Dispose() }
    }
    if ($checksum) {
        # npm includes deeply nested package paths beyond .NET Framework MAX_PATH.
        [IO.Directory]::CreateDirectory($folder) | Out-Null
        & tar.exe -xf $archive -C $folder
        if ($LASTEXITCODE) { throw 'Could not extract Node.js.' }
    } else {
        [IO.Compression.ZipFile]::ExtractToDirectory($archive, $folder, [Text.Encoding]::UTF8)
    }
    Remove-Item -LiteralPath $archive
}

function Install-Projects([string]$slot, $versions) {
    $target = Join-Path $root $slot
    if (Test-Path -LiteralPath $target) {
        $existing = Get-Item -LiteralPath $target
        if ($slot -notin 'app-A','app-B' -or $existing.FullName -ne $target -or
            ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            !(Test-Path -LiteralPath "$target\.managed")) {
            throw "Unexpected folder: $target"
        }
        Remove-Item -LiteralPath $target -Recurse -Force
    }
    [IO.Directory]::CreateDirectory($target) | Out-Null
    [IO.File]::WriteAllText("$target\.managed", 'RitoChatbot')
    foreach ($project in $projects) {
        $sha = $versions[$project]
        Write-Host "Installing $project $sha"
        Get-Archive "https://codeload.github.com/Rito1207/$project/zip/$sha" $target
        Rename-Item -LiteralPath "$target\$project-$sha" -NewName $project
        $dir = Join-Path $target $project
        if (!(Test-Path -LiteralPath "$dir\database\portable.js")) {
            throw "Portable support missing on $project main. Publish both projects first."
        }
        Push-Location -LiteralPath $dir
        try {
            & "$runtime\npm.cmd" ci --no-fund --no-audit
            if ($LASTEXITCODE) { throw "npm ci failed in $project" }
            & "$runtime\node.exe" --check server.js
            if ($LASTEXITCODE) { throw "Invalid server.js in $project" }
            & "$runtime\node.exe" -e "require('@electric-sql/pglite'); require('proper-lockfile'); require('dotenv')"
            if ($LASTEXITCODE) { throw "Missing dependencies in $project" }
        } finally { Pop-Location }
    }
    & "$runtime\node.exe" --check "$target\Chatbot-AI\portable.js"
    if ($LASTEXITCODE) { throw 'Invalid portable launcher.' }
    [IO.File]::WriteAllText("$target\versions.json", ($versions | ConvertTo-Json))
}

function Invoke-Install {
    $versions = [ordered]@{}
    foreach ($project in $projects) {
        $response = & curl.exe -fsSL --retry 2 --connect-timeout 20 "https://api.github.com/repos/Rito1207/$project/commits/main"
        if ($LASTEXITCODE) { throw "Cannot check $project on GitHub." }
        $sha = ($response | ConvertFrom-Json).sha
        if ($sha -notmatch '^[0-9a-f]{40}$') { throw "Invalid revision for $project" }
        $versions[$project] = $sha
    }

    if (!(Test-Path -LiteralPath "$runtime\node.exe")) {
        Write-Host 'Downloading portable Node.js ...'
        $stage = Join-Path $root ([guid]::NewGuid().ToString())
        Get-Archive 'https://nodejs.org/dist/v22.23.1/node-v22.23.1-win-x64.zip' $stage '7df0bc9375723f4a86b3aa1b7cc73342423d9677a8df4538aca31a049e309c29'
        Move-Item -LiteralPath "$stage\node-v22.23.1-win-x64" -Destination $runtime
        Remove-Item -LiteralPath $stage
    }
    $env:Path = "$runtime;$env:Path"
    $slot = 'app-A'
    if (Test-Path -LiteralPath $active) {
        $current = [IO.File]::ReadAllText($active)
        if ($current -notin 'app-A','app-B') { throw 'Invalid current.txt' }
        $previous = [IO.File]::ReadAllText("$root\$current\versions.json") | ConvertFrom-Json
        if ($previous.'Chatbot-AI' -eq $versions['Chatbot-AI'] -and
            $previous.'LoanCorp-API' -eq $versions['LoanCorp-API']) {
            Write-Host 'Both projects are up to date.'
            return
        }
        if ($current -eq 'app-A') { $slot = 'app-B' }
    }
    Install-Projects $slot $versions
    $source = Join-Path $root "$slot\Chatbot-AI"
    foreach ($name in 'Start.cmd','Start-Ngrok.cmd','ngrok-facebook.yml','Install-Update.cmd') {
        Copy-Item -LiteralPath "$source\$name" -Destination "$root\$name" -Force
    }
    [IO.File]::WriteAllText("$active.tmp", $slot)
    if (Test-Path -LiteralPath $active) {
        [IO.File]::Replace("$active.tmp", $active, "$active.bak")
    } else {
        [IO.File]::Move("$active.tmp", $active)
    }
    Write-Host 'Ready. Open Start.cmd to run both projects.'
}

[IO.Directory]::CreateDirectory($userDir) | Out-Null
$lock = [IO.File]::Open("$root\update.lock", 'OpenOrCreate', 'ReadWrite', 'None')
try { Invoke-Install } finally { $lock.Dispose() }
