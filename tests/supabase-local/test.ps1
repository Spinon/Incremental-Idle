param([ValidateSet('all','browser')] [string] $Suite = 'all')
# Run only against the dedicated ADM-04 stack. Never use project .env keys.
$ErrorActionPreference = 'Stop'
$status = & npx.cmd --offline supabase status --workdir $PSScriptRoot -o json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $status.API_URL -ne 'http://127.0.0.1:55421' -or
    -not $status.ANON_KEY -or -not $status.SERVICE_ROLE_KEY) {
    throw 'Expected the local ADM-04 API and local credentials.'
}
$port = & docker port supabase_kong_ii-adm04 8000/tcp
if ($LASTEXITCODE -ne 0 -or -not ($port -match ':55421$')) {
    throw 'The API port does not belong to the ADM-04 container.'
}
foreach ($script in 'check.mjs', 'otp.mjs', 'browser.mjs') {
    if ($Suite -eq 'browser' -and $script -ne 'browser.mjs') { continue }
    $start = [System.Diagnostics.ProcessStartInfo]::new()
    $start.FileName = 'node'
    $start.WorkingDirectory = $PSScriptRoot
    $start.Arguments = $script
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.EnvironmentVariables['II_LOCAL_ANON_KEY'] = $status.ANON_KEY
    $start.EnvironmentVariables['II_LOCAL_SERVICE_KEY'] = $status.SERVICE_ROLE_KEY
    $process = [System.Diagnostics.Process]::Start($start)
    $stdout = $process.StandardOutput.ReadToEndAsync()
    $stderr = $process.StandardError.ReadToEndAsync()
    $process.WaitForExit()
    $stdout.Result
    if ($stderr.Result) { Write-Warning $stderr.Result }
    if ($process.ExitCode -ne 0) { throw "Failed: $script" }
}
