# Demo del API sin telefono: idempotencia, conflicto y tiempo invalido.
# Uso:  powershell -ExecutionPolicy Bypass -File demo\demo_api.ps1
param([string]$Api = "http://localhost:8080")

$track = "demo_" + (Get-Date -Format "yyyyMMddHHmmss")   # circuito nuevo en cada ejecucion
$script:fail = 0

function New-Lap($driver, $ms, $id = [guid]::NewGuid().ToString()) {
  @{ id = $id; driver_id = $driver; driver_name = $driver.ToUpper(); track_id = $track; lap_ms = $ms; recorded_at = "2026-12-23T10:00:00Z" }
}
function Send-Json($path, $body) {
  try {
    $r = Invoke-WebRequest "$Api$path" -Method Post -ContentType "application/json" -Body ($body | ConvertTo-Json -Depth 5) -UseBasicParsing
    return @{ code = [int]$r.StatusCode; json = $r.Content | ConvertFrom-Json }
  } catch {
    if (-not $_.Exception.Response) { throw "No hay respuesta de $Api. Ejecuta: docker compose up -d" }
    return @{ code = [int]$_.Exception.Response.StatusCode; json = $null }
  }
}
function Show-Check($text, $got, $want) {
  $ok = "$got" -eq "$want"
  if (-not $ok) { $script:fail++ }
  $mark = if ($ok) { "OK   " } else { "FALLO" }
  Write-Host "$mark $text -> $got (esperado $want)" -ForegroundColor $(if ($ok) { "Green" } else { "Red" })
}

$lap = New-Lap "nova" 55000
Show-Check "1. POST /laps crea la vuelta" (Send-Json "/laps" $lap).code 201
Show-Check "2. Mismo UUID y datos: no se duplica" (Send-Json "/laps" $lap).code 200
Show-Check "3. Mismo UUID con otro tiempo: conflicto" (Send-Json "/laps" (New-Lap "nova" 41000 $lap.id)).code 409
Show-Check "4. Vuelta de 39999 ms: invalida" (Send-Json "/laps" (New-Lap "brix" 39999)).code 422

$batch = @{ laps = @((New-Lap "tico" 52000), (New-Lap "brix" 9000), $lap) }
$res = (Send-Json "/sync/batch" $batch).json.results
Show-Check "5. Lote: nueva, corta y repetida" ($res.status -join ",") "accepted,rejected,duplicate"
Show-Check "6. Reenviar el mismo lote" (((Send-Json "/sync/batch" $batch).json.results).status -join ",") "duplicate,rejected,duplicate"

$board = Invoke-RestMethod "$Api/leaderboard?track_id=$track"
Show-Check "7. Clasificacion por mejor tiempo" ($board.entries.driver_id -join ",") "tico,nova"
Show-Check "8. Puntos F1" ($board.entries.points -join ",") "25,18"
$raw = (Invoke-WebRequest "$Api/leaderboard?track_id=$track" -UseBasicParsing).Content
$cursor = [regex]::Match($raw, '"cursor":"([^"]+)"').Groups[1].Value
$again = Invoke-RestMethod "$Api/leaderboard?track_id=$track&updated_after=$([uri]::EscapeDataString($cursor))"
Show-Check "9. updated_after sin cambios" $again.changed "False"

if ($script:fail) { Write-Host "$($script:fail) comprobaciones fallaron"; exit 1 } else { Write-Host "Todo correcto" }
