$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot

Push-Location $projectRoot
try {
    node database/scripts/pg.mjs ensure
    if ($LASTEXITCODE) { throw 'PostgreSQL could not start.' }
    node database/scripts/migrate.mjs
    if ($LASTEXITCODE) { throw 'Database migration failed.' }
    $url = 'http://127.0.0.1:4000/api/v1/health'
    function Test-DemoApi {
        try { return (Invoke-RestMethod $url -TimeoutSec 2).data.service -eq 'RO-Wise' }
        catch { return $false }
    }
    if (!(Test-DemoApi)) {
        $api = Start-Process -FilePath (Get-Command node).Source -ArgumentList 'backend/src/server.ts' -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru
        foreach ($attempt in 1..20) {
            if ((Test-DemoApi) -or $api.HasExited) { break }
            Start-Sleep -Milliseconds 500
        }
        if (!(Test-DemoApi)) { throw 'The local API could not start on port 4000. Run npm.cmd run dev:api to see the error.' }
    }
    node mobile/launch-android.mjs
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}
