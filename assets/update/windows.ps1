$ErrorActionPreference = 'Stop'
$plan = Get-Content -LiteralPath $env:STANDIN_UPDATE_PLAN -Raw | ConvertFrom-Json
Remove-Item Env:STANDIN_UPDATE_PLAN
$stageName = Split-Path -Leaf $plan.stage
if (-not [IO.Path]::IsPathRooted($plan.parent) -or
    (Split-Path -Parent $plan.stage) -ne $plan.parent -or (Split-Path -Parent $plan.current) -ne $plan.parent -or
    $stageName -notmatch '^\.standin-stage-[a-zA-Z0-9]+$' -or $plan.next -ne (Join-Path $plan.stage next) -or
    $plan.entry -ne (Split-Path -Leaf $plan.entry) -or
    $plan.version -notmatch '^\d+\.\d+\.\d+$' -or !(Test-Path -LiteralPath $plan.next -PathType Container)) {
  exit 1
}

$backup = Join-Path $plan.stage previous
$executable = Join-Path $plan.current $plan.entry
function Start-StandIn([string] $healthMarker) {
  $start = [Diagnostics.ProcessStartInfo]::new($executable)
  $start.WorkingDirectory = $plan.current
  $start.UseShellExecute = $false
  if ($healthMarker) {
    $start.EnvironmentVariables['STANDIN_UPDATE_HEALTH'] = $healthMarker
  } else {
    $start.EnvironmentVariables.Remove('STANDIN_UPDATE_HEALTH')
  }
  return [Diagnostics.Process]::Start($start)
}
$old = Get-Process -Id $plan.pid -ErrorAction SilentlyContinue
if ($old -and !$old.WaitForExit(20000)) {
  Set-Content -LiteralPath $plan.receipt -Encoding ascii -Value ('failed ' + $plan.version)
  exit 1
}

$candidate = $null
$movedOld = $false
$movedNew = $false
$committed = $false
try {
  Move-Item -LiteralPath $plan.current -Destination $backup
  $movedOld = $true
  Move-Item -LiteralPath $plan.next -Destination $plan.current
  $movedNew = $true
  $candidate = Start-StandIn $plan.health
  for ($i = 0; $i -lt 90; $i++) {
    if ($candidate.HasExited) { throw ('The updated app exited with code ' + $candidate.ExitCode + '.') }
    if (Test-Path -LiteralPath $plan.health -PathType Leaf) {
      $committed = $true
      Set-Content -LiteralPath $plan.receipt -Encoding ascii -Value ('installed ' + $plan.version)
      break
    }
    Start-Sleep -Seconds 1
  }
  if (!$committed) { throw 'The updated app did not become ready.' }
} catch {
  if (!$committed) {
    Set-Content -LiteralPath $plan.receipt -Encoding ascii -Value @(
      ('failed ' + $plan.version), $_.Exception.Message
    )
    if ($candidate -and !$candidate.HasExited) {
      & (Join-Path $env:SystemRoot 'System32\taskkill.exe') /T /F /PID $candidate.Id | Out-Null
      $null = $candidate.WaitForExit(10000)
    }
    if ($movedNew) { Move-Item -LiteralPath $plan.current -Destination (Join-Path $plan.stage failed) }
    if ($movedOld) { Move-Item -LiteralPath $backup -Destination $plan.current }
    $null = Start-StandIn ''
  }
} finally {
  if (Test-Path -LiteralPath $plan.health -PathType Leaf) { Remove-Item -LiteralPath $plan.health -Force }
  if ($committed -or !(Test-Path -LiteralPath $backup)) {
    Remove-Item -LiteralPath $plan.stage -Recurse -Force -ErrorAction SilentlyContinue
  }
}
