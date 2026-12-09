param([switch]$Stop, [switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$node = Join-Path $PSScriptRoot 'node.exe'
$dataHome = Join-Path $env:LOCALAPPDATA 'PriceChangeExplainerExtended'
$origin = 'http://127.0.0.1:3001'

function Get-AppProcess {
    Get-Process -Name node -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -eq $node }
}

function Test-AppHealth {
    try {
        $health = Invoke-RestMethod -Uri "$origin/api/health" -TimeoutSec 2
        return ($health.ok -and $health.application -eq 'Price Change Explainer Extended')
    } catch {
        return $false
    }
}

try {
    $existing = @(Get-AppProcess)
    if ($Stop) {
        $existing | Stop-Process
        $existing | Wait-Process -Timeout 10 -ErrorAction SilentlyContinue
        exit 0
    }

    if ($existing.Count -eq 0) {
        $busyPort = Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue
        if ($busyPort) { throw 'Port 3001 is in use. Close the application using that port and try again.' }
        $env:APP_ORIGIN = $origin
        $env:HOST = '127.0.0.1'
        $env:NITRO_HOST = '127.0.0.1'
        $env:PORT = '3001'
        $env:NITRO_PORT = '3001'
        $env:DATA_DIR = Join-Path $dataHome 'data'
        $env:NODE_ENV = 'production'
        $env:COOKIE_SECURE = 'false'
        $env:PCE_TERMINAL_SETUP = 'false'
        New-Item -ItemType Directory -Path $dataHome -Force | Out-Null
        $settings = Join-Path $dataHome 'settings.env'
        $arguments = @("--env-file-if-exists=`"$settings`"", '.output/server/index.mjs')
        $started = Start-Process -FilePath $node -WorkingDirectory $PSScriptRoot -ArgumentList $arguments `
            -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $dataHome 'server.log') `
            -RedirectStandardError (Join-Path $dataHome 'server-error.log')
    }

    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        if ($started -and $started.HasExited) { throw "The application exited early. See $dataHome\server-error.log." }
        if (Test-AppHealth) {
            if (!$NoBrowser) { Start-Process $origin }
            exit 0
        }
        Start-Sleep -Milliseconds 250
    }
    throw "The application did not become ready. See $dataHome\server-error.log."
} catch {
    if (!$NoBrowser) {
        Add-Type -AssemblyName System.Windows.Forms
        [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Price Change Explainer Extended')
    }
    Write-Error $_.Exception.Message
    exit 1
}
