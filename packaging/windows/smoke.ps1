param([Parameter(Mandatory)][string]$Installer)

$ErrorActionPreference = 'Stop'
$target = Join-Path ([System.IO.Path]::GetTempPath()) "pce-install-$([guid]::NewGuid())"
$data = Join-Path $env:LOCALAPPDATA 'PriceChangeExplainerExtended/data'
$db = Join-Path $data 'procurement.sqlite'
$launcher = Join-Path $target 'launch.ps1'
$uninstaller = Join-Path $target 'unins000.exe'
$origin = 'http://127.0.0.1:3001'
if (Test-Path (Split-Path $data)) { throw 'Run the installer smoke check under a fresh Windows user profile.' }

try {
    $installed = Start-Process -FilePath $Installer -ArgumentList @('/VERYSILENT', '/NORESTART', "/DIR=`"$target`"") -PassThru -Wait
    if ($installed.ExitCode -ne 0) { throw "Installer exited with code $($installed.ExitCode)." }
    & powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $launcher -NoBrowser
    if ($LASTEXITCODE -ne 0) { throw 'Installed launcher failed.' }
    $status = Invoke-RestMethod "$origin/api/workspace/setup-status"
    if (!$status.needsAdmin -or $status.terminalSetup) { throw 'Expected a fresh browser-based administrator setup.' }
    $password = "Windows-Smoke-$([guid]::NewGuid())"
    $email = 'windows-smoke@example.invalid'
    $details = @{name = 'Windows Smoke'; email = $email; password = $password} | ConvertTo-Json
    $admin = Invoke-RestMethod "$origin/api/setup/admin" -Method Post -ContentType 'application/json' -Body $details
    if (!$admin.ok) { throw 'Initial administrator creation failed.' }
    $login = @{email = $email; password = $password} | ConvertTo-Json
    $null = Invoke-RestMethod "$origin/api/auth/login" -Method Post -ContentType 'application/json' -Body $login -SessionVariable browser
    $workspace = Invoke-RestMethod "$origin/api/workspace" -WebSession $browser
    if ($workspace.user.email -ne $email -or $workspace.user.role -ne 'admin') { throw 'Could not authenticate as the first administrator.' }
    & powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $launcher -Stop -NoBrowser
    if ($LASTEXITCODE -ne 0) { throw 'Installed stop shortcut failed.' }
    & powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $launcher -NoBrowser
    if ($LASTEXITCODE -ne 0) { throw 'Installed restart failed.' }
    if ((Invoke-RestMethod "$origin/api/workspace/setup-status").needsAdmin) { throw 'Administrator did not persist across a restart.' }
    Write-Host 'PASS Windows x64 silent install, launcher, first administrator, authenticated workspace and restart.'
} finally {
    if (Test-Path $uninstaller) {
        $removed = Start-Process $uninstaller -ArgumentList @('/VERYSILENT', '/NORESTART') -Wait -PassThru
        if ($removed.ExitCode -ne 0) { throw "Uninstall exited with code $($removed.ExitCode)." }
        if (!(Test-Path $db)) { throw 'Uninstall removed application data.' }
        Write-Host 'PASS Windows silent uninstall preserves the application database.'
    }
    if (Test-Path $data) { Remove-Item (Split-Path $data) -Recurse -Force }
}
