param([ValidatePattern('^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$')][string]$Version = '0.1.0')

$ErrorActionPreference = 'Stop'
$stage = Join-Path $PSScriptRoot 'stage'
$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$iscc = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6/ISCC.exe'
if (!(Test-Path $iscc)) { throw 'Install Inno Setup 6 before building the installer.' }
if (!(Test-Path (Join-Path $root '.output/server/index.mjs'))) { throw 'Run npm ci and npm run build before building the installer.' }
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path "$stage/scripts" -Force | Out-Null
Copy-Item "$root/.output" "$stage/.output" -Recurse -Force
Copy-Item (Get-Command node.exe).Source "$stage/node.exe"
Copy-Item "$PSScriptRoot/launch.ps1" $stage
Copy-Item "$root/.env.example" "$stage/settings.env.example"
Copy-Item "$root/scripts/data-snapshot.mjs" "$stage/scripts/"

# Ship the license for the bundled Node executable.
$nodeVersion = & node --version
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/nodejs/node/$nodeVersion/LICENSE" -OutFile "$stage/Node-LICENSE.txt"
& $iscc "/DAppVersion=$Version" (Join-Path $PSScriptRoot 'installer.iss')
if ($LASTEXITCODE -ne 0) { throw "Inno Setup exited with code $LASTEXITCODE." }
