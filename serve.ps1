# MohsenBot portable web server for Windows (built-in PowerShell only, no Node.js needed).
# Serves the static app in .\dist on http://127.0.0.1:4173/
param([int]$Port = 4173, [switch]$OpenBrowser)

$ErrorActionPreference = 'Stop'
$Root = Join-Path $PSScriptRoot 'dist'
if (-not (Test-Path (Join-Path $Root 'index.html'))) {
  Write-Host '[ERROR] پوشه dist پیدا نشد. فایل ZIP را کامل استخراج کنید.'
  Read-Host 'برای بستن Enter بزنید'
  exit 1
}

$prefix = "http://127.0.0.1:$Port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "=============================================="
Write-Host "  MohsenBot در حال اجراست: $prefix"
Write-Host "  برای توقف، همین پنجره را ببندید یا Ctrl+C بزنید."
Write-Host "=============================================="
if ($OpenBrowser) { Start-Process $prefix }

$rootFull = [System.IO.Path]::GetFullPath($Root)
$types = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.webp' = 'image/webp'
  '.woff2'= 'font/woff2'
  '.txt'  = 'text/plain; charset=utf-8'
}

while ($listener.IsListening) {
  $context = $listener.GetContext()
  $request = $context.Request
  $response = $context.Response
  try {
    $path = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath).TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($path)) { $path = 'index.html' }
    $target = [System.IO.Path]::GetFullPath((Join-Path $rootFull $path))
    if (-not $target.StartsWith($rootFull + [System.IO.Path]::DirectorySeparatorChar)) { throw 'bad path' }
    if (-not [System.IO.File]::Exists($target)) {
      if ([System.IO.File]::Exists("$target.html")) { $target = "$target.html" } else { throw 'not found' }
    }
    $ext = [System.IO.Path]::GetExtension($target).ToLowerInvariant()
    if ($types.ContainsKey($ext)) { $response.ContentType = $types[$ext] } else { $response.ContentType = 'application/octet-stream' }
    $response.Headers.Set('Cache-Control', 'no-cache')
    $bytes = [System.IO.File]::ReadAllBytes($target)
    $response.ContentLength64 = $bytes.Length
    if ($request.HttpMethod -ne 'HEAD') { $response.OutputStream.Write($bytes, 0, $bytes.Length) }
  } catch {
    $response.StatusCode = 404
    $msg = [System.Text.Encoding]::UTF8.GetBytes('Not found')
    $response.ContentLength64 = $msg.Length
    if ($request.HttpMethod -ne 'HEAD') { $response.OutputStream.Write($msg, 0, $msg.Length) }
  } finally {
    $response.OutputStream.Close()
  }
}
