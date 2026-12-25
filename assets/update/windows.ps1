$ErrorActionPreference = 'Stop'
# Taking the plan tells Stand-In that this helper is running. If Stand-In gave up waiting, the plan is gone.
$claimed = Join-Path (Split-Path -Parent $env:STANDIN_UPDATE_PLAN) 'claimed.json'
[IO.File]::Move($env:STANDIN_UPDATE_PLAN, $claimed)
$plan = Get-Content -LiteralPath $claimed -Raw -Encoding UTF8 | ConvertFrom-Json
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
$taskkill = Join-Path $env:SystemRoot 'System32\taskkill.exe'

function Start-StandIn([string] $folder, [string] $healthMarker) {
  $start = [Diagnostics.ProcessStartInfo]::new((Join-Path $folder $plan.entry))
  $start.WorkingDirectory = $folder
  $start.UseShellExecute = $false
  if ($healthMarker) {
    $start.EnvironmentVariables['STANDIN_UPDATE_HEALTH'] = $healthMarker
  } else {
    $start.EnvironmentVariables.Remove('STANDIN_UPDATE_HEALTH')
  }
  return [Diagnostics.Process]::Start($start)
}

function Write-Receipt([string] $text) {
  try { [IO.File]::WriteAllText($plan.receipt, $text) } catch {}
}

# Stops only programs that run from the installed folder, because they keep it from being moved.
function Stop-InstalledProcess {
  $prefix = $plan.current + '\'
  Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($prefix, 'OrdinalIgnoreCase') } |
    Stop-Process -Force -ErrorAction SilentlyContinue
}

# A virus scan or an exiting process can hold the folder for a moment. A folder move is all or nothing.
function Move-Folder([string] $from, [string] $to) {
  for ($attempt = 1; ; $attempt++) {
    try {
      [IO.Directory]::Move($from, $to)
      return
    } catch {
      if ($attempt -ge 30) { throw ('Windows kept the Stand-In folder in use. ' + $_.Exception.GetBaseException().Message) }
      Stop-InstalledProcess
      Start-Sleep -Seconds 1
    }
  }
}

$candidate = $null
$movedOld = $false
$movedNew = $false
$committed = $false
try {
  # The ID may belong to another program by now, so check the path before waiting for it or stopping it.
  $old = Get-Process -Id $plan.pid -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $executable }
  if ($old -and !$old.WaitForExit(20000)) {
    try { & $taskkill /T /F /PID $old.Id 2>&1 | Out-Null } catch {}
    if (!$old.WaitForExit(10000)) { throw 'The running Stand-In did not close.' }
  }
  Move-Folder $plan.current $backup
  $movedOld = $true
  Move-Folder $plan.next $plan.current
  $movedNew = $true
  $candidate = Start-StandIn $plan.current $plan.health
  for ($i = 0; $i -lt 90; $i++) {
    if ($candidate.HasExited) { throw ('The updated app exited with code ' + $candidate.ExitCode + '.') }
    if (Test-Path -LiteralPath $plan.health -PathType Leaf) {
      $committed = $true
      Write-Receipt ('installed ' + $plan.version)
      break
    }
    Start-Sleep -Seconds 1
  }
  if (!$committed) { throw 'The updated app did not become ready.' }
} catch {
  if (!$committed) {
    $reason = ($_.Exception.Message -replace '\s+', ' ').Trim()
    Write-Receipt ('failed ' + $plan.version + "`n" + $reason)
    if ($candidate -and !$candidate.HasExited) {
      try { & $taskkill /T /F /PID $candidate.Id 2>&1 | Out-Null } catch {}
      $null = $candidate.WaitForExit(10000)
    }
    try {
      if ($movedNew) { Move-Folder $plan.current (Join-Path $plan.stage failed) }
      if ($movedOld) { Move-Folder $backup $plan.current }
    } catch {}
    # Always bring Stand-In back, from the backup folder if that could not be moved into place.
    $folder = if (Test-Path -LiteralPath (Join-Path $backup $plan.entry)) { $backup } else { $plan.current }
    try {
      $null = Start-StandIn $folder ''
    } catch {
      $null = (New-Object -ComObject WScript.Shell).Popup(
        "Stand-In could not be updated or restarted. Install it again with the latest Setup file.`n`n" + $reason, 0, 'Stand-In', 16)
    }
  }
} finally {
  if (Test-Path -LiteralPath $plan.health -PathType Leaf) { Remove-Item -LiteralPath $plan.health -Force }
  if ($committed -or !(Test-Path -LiteralPath $backup)) {
    Remove-Item -LiteralPath $plan.stage -Recurse -Force -ErrorAction SilentlyContinue
  }
}

if ($committed) {
  # Windows Settings would otherwise keep listing the version that Setup installed.
  try {
    Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | Where-Object {
      ([string] $_.GetValue('UninstallString')).StartsWith('"' + $plan.current + '\', 'OrdinalIgnoreCase')
    } | ForEach-Object {
      $name = ([string] $_.GetValue('DisplayName')) -replace '\d+\.\d+\.\d+$', $plan.version
      Set-ItemProperty -LiteralPath $_.PSPath -Name DisplayName -Value $name
      Set-ItemProperty -LiteralPath $_.PSPath -Name DisplayVersion -Value $plan.version
    }
  } catch {}
}
