[CmdletBinding()]
param(
  [ValidateRange(55001, 55990)]
  [int]$ApiPort = 55421,
  [switch]$CatalogOnly
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$tempRoot = (Resolve-Path -LiteralPath ([System.IO.Path]::GetTempPath())).Path
$project = 'intellilearn-foundation-check-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$testRoot = Join-Path $tempRoot $project
$testSupabase = Join-Path $testRoot 'supabase'
$testMigrations = Join-Path $testSupabase 'migrations'
$envNames = @(
  'DO_NOT_TRACK', 'INTELLILEARN_TEST_PROJECT', 'INTELLILEARN_TEST_API_URL',
  'INTELLILEARN_TEST_PUBLISHABLE_KEY', 'INTELLILEARN_TEST_SECRET_KEY'
)
$originalEnv = @{}
foreach ($name in $envNames) { $originalEnv[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }

Push-Location -LiteralPath $root
$startAttempted = $false
try {
  $env:DO_NOT_TRACK = '1'
  $null = New-Item -ItemType Directory -Path $testMigrations -Force
  $configPath = Join-Path $root 'supabase/config.jsonc'
  $config = [System.IO.File]::ReadAllText($configPath).Replace('"intellilearn-ai"', '"' + $project + '"')
  $portOffset = $ApiPort - 54321
  foreach ($port in @(54320, 54321, 54322, 54323, 54324, 54325, 54326, 54327, 54329, 8083)) {
    $config = [regex]::Replace($config, "(?<!\d)$port(?!\d)", [string]($port + $portOffset))
  }
  [System.IO.File]::WriteAllText((Join-Path $testSupabase 'config.jsonc'), $config, (New-Object System.Text.UTF8Encoding($false)))
  Copy-Item -LiteralPath 'supabase/templates' -Destination $testSupabase -Recurse
  Get-ChildItem -LiteralPath 'supabase/migrations' -Filter '*.sql' | Copy-Item -Destination $testMigrations

  $startAttempted = $true
  npx.cmd --no-install supabase start --workdir $testRoot --exclude realtime,storage-api,studio,edge-runtime,postgres-meta,mailpit | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'The isolated Supabase stack failed to start.' }

  $database = "supabase_db_$project"
  foreach ($check in @(@($database, '5432/tcp', ($ApiPort + 1)), @("supabase_kong_$project", '8000/tcp', $ApiPort))) {
    $bindings = docker port $check[0] $check[1]
    $expected = "127.0.0.1:$($check[2])"
    if ($LASTEXITCODE -ne 0 -or $bindings -notcontains $expected -or
      @($bindings | Where-Object { $_ -ne $expected -and $_ -ne "[::1]:$($check[2])" }).Count -gt 0) {
      throw 'The isolated stack must use the expected loopback ports.'
    }
  }
  Write-Output "Verified loopback-only bindings for $project."

  $catalog = Get-Content -Raw -Encoding UTF8 'tests/database-foundation/catalog.sql'
  $catalog | docker exec -i $database psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw 'The fresh database contract check failed.' }

  if (-not $CatalogOnly) {
    $status = npx.cmd --no-install supabase status --workdir $testRoot -o env
    if ($LASTEXITCODE -ne 0) { throw 'Could not read isolated Supabase status.' }
    $settings = @{}
    foreach ($line in $status) {
      if ($line -match '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)="?([^"]+)"?$') {
        $settings[$Matches[1]] = $Matches[2]
      }
    }
    $env:INTELLILEARN_TEST_PROJECT = $project
    $env:INTELLILEARN_TEST_API_URL = $settings['API_URL']
    $env:INTELLILEARN_TEST_PUBLISHABLE_KEY = $settings['PUBLISHABLE_KEY']
    $env:INTELLILEARN_TEST_SECRET_KEY = $settings['SECRET_KEY']
    node --test tests/database-foundation/verify.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The database foundation session tests failed.' }
    $catalog | docker exec -i $database psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'The database contract check failed after fixture cleanup.' }
  }
} finally {
  try {
    if ($startAttempted) {
      npx.cmd --no-install supabase stop --workdir $testRoot --no-backup | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "Could not stop $project. Its configuration is in $testRoot." }
      $containers = @(docker ps -aq --filter "name=$project")
      $volumes = @(docker volume ls -q --filter "name=$project")
      if ($LASTEXITCODE -ne 0 -or $containers.Count -or $volumes.Count) { throw "Resources remain for isolated project $project." }
      Write-Output "Verified Docker resource cleanup for $project."
    }
    if (Test-Path -LiteralPath $testRoot -PathType Container) {
      $resolved = (Resolve-Path -LiteralPath $testRoot).Path
      if ((Split-Path -Parent $resolved) -ne $tempRoot.TrimEnd('\') -or
        (Split-Path -Leaf $resolved) -ne $project) { throw 'Unexpected scratch path.' }
      Remove-Item -LiteralPath $resolved -Recurse -Force
    }
  } finally {
    foreach ($name in $envNames) { [Environment]::SetEnvironmentVariable($name, $originalEnv[$name], 'Process') }
    Pop-Location
  }
}
