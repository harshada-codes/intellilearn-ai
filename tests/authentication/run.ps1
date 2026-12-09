[CmdletBinding()]
param(
  [switch]$ProbeOnly,
  [switch]$GenerateTypes,
  [switch]$Institution,
  [switch]$Upgrade,
  [switch]$Academics,
  [switch]$DashboardScreenshots,
  [switch]$AcademicUpgrade,
  [switch]$PredictionUpgrade,
  [switch]$WeakAreaUpgrade,
  [switch]$Tutor,
  [switch]$TutorEligibility,
  [switch]$TutorUpgrade,
  [switch]$LearningUpgrade,
  [switch]$Production,
  [ValidateRange(55001, 55990)][int]$ApiPort = 55621,
  [ValidateRange(3100, 3999)][int]$AppPort = 3180
)

$ErrorActionPreference = 'Stop'
$upgradeModes = @(@($Upgrade, $AcademicUpgrade, $PredictionUpgrade, $WeakAreaUpgrade, $TutorUpgrade, $LearningUpgrade) | Where-Object { $_ }).Count
if ($upgradeModes -gt 1 -or ($upgradeModes -gt 0 -and ($ProbeOnly -or $Institution -or $GenerateTypes -or $Academics -or $Tutor -or $TutorEligibility))) {
  throw 'Run the isolated upgrade check on its own.'
}
if ($Academics -and ($Institution -or $ProbeOnly)) { throw 'Run the academic application check on its own.' }
if (($Tutor -or $TutorEligibility) -and ($Institution -or $ProbeOnly -or $Academics -or ($Tutor -and $TutorEligibility))) { throw 'Run the Tutor application check on its own.' }
if ($DashboardScreenshots -and -not $Academics) { throw 'Dashboard screenshots require the isolated academic application suite.' }
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$tempRoot = (Resolve-Path -LiteralPath ([System.IO.Path]::GetTempPath())).Path
$project = 'intellilearn-auth-check-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$testRoot = Join-Path $tempRoot $project
$supabase = Join-Path $testRoot 'supabase'
$names = @(
  'DO_NOT_TRACK', 'INTELLILEARN_TEST_PROJECT', 'INTELLILEARN_TEST_MAIL_URL', 'INTELLILEARN_TEST_SCREENSHOTS', 'INTELLILEARN_TEST_PRODUCTION',
  'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SECRET_KEY', 'INTELLILEARN_APP_ORIGIN', 'AUTH_RATE_LIMIT_SECRET', 'INTELLILEARN_TEST_WORKDIR',
  'INTELLILEARN_TEST_PREDICTION_UPGRADE', 'INTELLILEARN_TEST_WEAK_AREA_UPGRADE', 'INTELLILEARN_TEST_TUTOR_UPGRADE', 'INTELLILEARN_TEST_LEARNING_UPGRADE'
)
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }

Push-Location -LiteralPath $root
$attempted = $false
try {
  $env:DO_NOT_TRACK = '1'
  $null = New-Item -ItemType Directory -Path (Join-Path $supabase 'migrations') -Force
  $config = [System.IO.File]::ReadAllText((Join-Path $root 'supabase/config.jsonc'))
  $config = $config.Replace('"intellilearn-ai"', ('"' + $project + '"')).Replace('127.0.0.1:3000', "127.0.0.1:$AppPort")
  if (-not ($ProbeOnly -or $Institution -or $Academics -or $TutorEligibility -or $upgradeModes)) { $config = $config.Replace('"jwt_expiry": 3600', '"jwt_expiry": 120') }
  $offset = $ApiPort - 54321
  foreach ($port in @(54320, 54321, 54322, 54323, 54324, 54325, 54326, 54327, 54329, 8083)) {
    $config = [regex]::Replace($config, "(?<!\d)$port(?!\d)", [string]($port + $offset))
  }
  [System.IO.File]::WriteAllText((Join-Path $supabase 'config.jsonc'), $config, (New-Object System.Text.UTF8Encoding($false)))
  Copy-Item -LiteralPath 'supabase/templates' -Destination $supabase -Recurse
  $migrations = Get-ChildItem -LiteralPath 'supabase/migrations' -Filter '*.sql' | Sort-Object Name
  if ($Upgrade) { $migrations = $migrations | Where-Object { $_.Name -lt '20261205172520_institutional_management.sql' } }
  if ($AcademicUpgrade) { $migrations = $migrations | Where-Object { $_.Name -lt '20261205182400_student_academic_profile.sql' } }
  if ($PredictionUpgrade) { $migrations = $migrations | Where-Object { $_.Name -lt '20261206090233_performance_prediction.sql' } }
  if ($WeakAreaUpgrade) { $migrations = $migrations | Where-Object { $_.Name -lt '20261207173653_weak_area_detection.sql' } }
  if ($TutorUpgrade) { $migrations = $migrations | Where-Object { $_.Name -lt '20261207181309_ai_tutor.sql' } }
  if ($LearningUpgrade) { $migrations = $migrations | Where-Object { $_.Name -lt '20261208101428_personalized_learning.sql' } }
  $migrations | Copy-Item -Destination (Join-Path $supabase 'migrations')

  $attempted = $true
  npx.cmd --no-install supabase start --workdir $testRoot --exclude realtime,storage-api,studio,edge-runtime,postgres-meta | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Isolated Auth stack failed to start.' }

  foreach ($check in @(
    @("supabase_kong_$project", '8000/tcp', $ApiPort),
    @("supabase_db_$project", '5432/tcp', ($ApiPort + 1)),
    @("supabase_inbucket_$project", '8025/tcp', ($ApiPort + 3))
  )) {
    $bindings = docker port $check[0] $check[1]
    $ipv4 = "127.0.0.1:$($check[2])"
    if ($LASTEXITCODE -ne 0 -or $bindings -notcontains $ipv4 -or
      @($bindings | Where-Object { $_ -ne $ipv4 -and $_ -ne "[::1]:$($check[2])" }).Count -gt 0) {
      throw 'Isolated stack must use only the expected loopback ports.'
    }
  }

  $status = npx.cmd --no-install supabase status --workdir $testRoot -o env
  if ($LASTEXITCODE -ne 0) { throw 'Could not read isolated stack settings.' }
  $settings = @{}
  foreach ($line in $status) {
    if ($line -match '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)="?([^"]+)"?$') {
      $settings[$Matches[1]] = $Matches[2]
    }
  }
  if ($settings.API_URL -ne "http://127.0.0.1:$ApiPort" -or -not $settings.PUBLISHABLE_KEY -or -not $settings.SECRET_KEY) {
    throw 'Isolated local settings were missing or incorrect.'
  }
  $env:INTELLILEARN_TEST_PROJECT = $project
  $env:INTELLILEARN_TEST_WORKDIR = $testRoot
  if ($Production -or $DashboardScreenshots) {
    $env:INTELLILEARN_TEST_PRODUCTION = '1'
  }
  if ($DashboardScreenshots) {
    $env:INTELLILEARN_TEST_SCREENSHOTS = Join-Path $root '.artifacts/fr-16/refined'
  }
  $env:INTELLILEARN_TEST_MAIL_URL = "http://127.0.0.1:$($ApiPort + 3)"
  $env:NEXT_PUBLIC_SUPABASE_URL = $settings.API_URL
  $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $settings.PUBLISHABLE_KEY
  $env:SUPABASE_SECRET_KEY = $settings.SECRET_KEY
  $env:INTELLILEARN_APP_ORIGIN = "http://127.0.0.1:$AppPort"
  $env:AUTH_RATE_LIMIT_SECRET = (node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")
  node --test tests/authentication/provider.mjs
  if ($LASTEXITCODE -ne 0) { throw 'The local Auth provider checks failed.' }
  if ($GenerateTypes) {
    $types = npx.cmd --no-install supabase gen types --workdir $testRoot --schema public
    if ($LASTEXITCODE -ne 0 -or -not $types) { throw 'Could not generate local database types.' }
    [IO.File]::WriteAllText((Join-Path $root 'src/lib/supabase/database.types.ts'),
      ($types -join "`n") + "`n", (New-Object System.Text.UTF8Encoding($false)))
    @'
const fs = require("node:fs");
const ts = require("typescript");
const path = "src/lib/supabase/database.types.ts";
const source = ts.createSourceFile(path, fs.readFileSync(path, "utf8"), ts.ScriptTarget.Latest);
fs.writeFileSync(path, "// Generated from the local public schema by Supabase CLI.\n" +
  ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(source));
'@ | node
    if ($LASTEXITCODE -ne 0) { throw "Could not format local database types." }
  }
  if ($Upgrade) {
    node --test tests/institutional/upgrade.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The isolated upgrade checks failed.' }
  } elseif ($AcademicUpgrade -or $PredictionUpgrade -or $WeakAreaUpgrade -or $TutorUpgrade -or $LearningUpgrade) {
    $env:INTELLILEARN_TEST_PREDICTION_UPGRADE = if ($PredictionUpgrade) { '1' } else { '0' }
    $env:INTELLILEARN_TEST_WEAK_AREA_UPGRADE = if ($WeakAreaUpgrade) { '1' } else { '0' }
    $env:INTELLILEARN_TEST_TUTOR_UPGRADE = if ($TutorUpgrade) { '1' } else { '0' }
    $env:INTELLILEARN_TEST_LEARNING_UPGRADE = if ($LearningUpgrade) { '1' } else { '0' }
    node --test tests/academics/upgrade.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The isolated academic upgrade checks failed.' }
  } elseif ($TutorEligibility) {
    node --test tests/ai-tutor/eligibility.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The isolated Tutor eligibility checks failed.' }
    npx.cmd --no-install supabase db advisors --workdir $testRoot --level warn --fail-on warn
    if ($LASTEXITCODE -ne 0) { throw 'The isolated database advisors reported an issue.' }
  } elseif ($Tutor) {
    node --test tests/ai-tutor/application.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The isolated Tutor checks failed.' }
    npx.cmd --no-install supabase db advisors --workdir $testRoot --level warn --fail-on warn
    if ($LASTEXITCODE -ne 0) { throw 'The isolated database advisors reported an issue.' }
  } elseif ($Academics) {
    node --test tests/academics/application.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The academic application checks failed.' }
    npx.cmd --no-install supabase db advisors --workdir $testRoot --level warn --fail-on warn
    if ($LASTEXITCODE -ne 0) { throw 'The isolated database advisors reported an issue.' }
  } elseif ($Institution) {
    node --test tests/institutional/application.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The institutional application checks failed.' }
    npx.cmd --no-install supabase db advisors --workdir $testRoot --level warn --fail-on warn
    if ($LASTEXITCODE -ne 0) { throw 'The isolated database advisors reported an issue.' }
  } elseif (-not $ProbeOnly) {
    node --test tests/authentication/application.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The authentication application checks failed.' }
  }
} finally {
  try {
    if ($attempted) {
      npx.cmd --no-install supabase stop --workdir $testRoot --no-backup | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "Could not stop isolated project $project." }
      $containers = @(docker ps -aq --filter "name=$project")
      $volumes = @(docker volume ls -q --filter "name=$project")
      if ($LASTEXITCODE -ne 0 -or $containers.Count -or $volumes.Count) { throw "Resources remain for isolated project $project." }
      Write-Output "Verified Docker resource cleanup for $project."
    }
    if (Test-Path -LiteralPath $testRoot -PathType Container) {
      $resolved = (Resolve-Path -LiteralPath $testRoot).Path
      if ((Split-Path -Parent $resolved) -ne $tempRoot.TrimEnd('\') -or (Split-Path -Leaf $resolved) -ne $project) {
        throw 'Unexpected isolated test path.'
      }
      Remove-Item -LiteralPath $resolved -Recurse -Force
    }
  } finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    Pop-Location
  }
}
