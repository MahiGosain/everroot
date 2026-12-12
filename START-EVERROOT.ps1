$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot
$serverPath = Join-Path $projectRoot "server"
$envPath = Join-Path $serverPath ".env"

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw "Node.js 20 or newer is required. Install it from https://nodejs.org and run this script again." }
$nodeMajor = [int]((& node --version).TrimStart("v").Split(".")[0])
if ($nodeMajor -lt 20) { throw "Node.js 20 or newer is required. Found $(& node --version)." }

if (-not (Test-Path $envPath)) {
  Copy-Item (Join-Path $serverPath ".env.example") $envPath
  Write-Host "Created server/.env. A Groq key is optional."
} else {
  $envText = Get-Content $envPath -Raw
  $exampleText = Get-Content (Join-Path $serverPath ".env.example") -Raw
  foreach ($name in @("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "EVERROOT_PORT")) {
    if ($envText -notmatch "(?m)^$name=") {
      $line = [regex]::Match($exampleText, "(?m)^$name=.*$").Value
      if ($line) { $envText = $envText.TrimEnd() + [Environment]::NewLine + $line + [Environment]::NewLine }
    }
  }
  Set-Content -Path $envPath -Value $envText -NoNewline
}

$logsPath = Join-Path $projectRoot "logs"
New-Item -ItemType Directory -Force -Path $logsPath | Out-Null
$dataPath = Join-Path $projectRoot ".data"
New-Item -ItemType Directory -Force -Path $dataPath | Out-Null
$pidPath = Join-Path $dataPath "everroot-server.pid"
if (Test-Path $pidPath) {
  $priorPid = 0
  if ([int]::TryParse((Get-Content $pidPath -Raw).Trim(), [ref]$priorPid)) {
    $prior = Get-CimInstance Win32_Process -Filter "ProcessId = $priorPid" -ErrorAction SilentlyContinue
    if ($prior -and $prior.CommandLine -like "*local-server.js*") {
      Stop-Process -Id $priorPid -Force -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 600
    }
  }
}
$clientPort = 3000
if (Get-NetTCPConnection -State Listen -LocalPort $clientPort -ErrorAction SilentlyContinue) { throw "Port $clientPort is already in use." }

$appProc = Start-Process -FilePath $node.Source -ArgumentList @("local-server.js") -WorkingDirectory $serverPath -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logsPath "app.out.log") -RedirectStandardError (Join-Path $logsPath "app.err.log")
Set-Content -Path $pidPath -Value $appProc.Id -NoNewline

$ready = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  Start-Sleep -Seconds 1
  try {
    $response = Invoke-RestMethod "http://localhost:$clientPort/api/health" -TimeoutSec 2
    if ($response.status -eq "ok") { $ready = $true; break }
  } catch { }
}
if (-not $ready) {
  Stop-Process -Id $appProc.Id -Force -ErrorAction SilentlyContinue
  throw "Everroot did not become ready. Review logs/app.err.log."
}

Write-Host "Everroot is running at http://localhost:$clientPort"
Write-Host "Local data is stored in .data; logs are in the logs folder."
Write-Host "To stop the server: Stop-Process -Id $($appProc.Id) -Force"
Start-Process "http://localhost:$clientPort"
