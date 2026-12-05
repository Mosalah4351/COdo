# Non-fatal launch check for the Windows build: start the unpacked app, prove it stays alive,
# and try a screen capture. Every path is absolute because AppVeyor's working directory at this
# point is packages\desktop, not the repo root. This script always exits 0 so a failure here can
# never cost us the installer artifact.
$ErrorActionPreference = "Continue"
$root = $env:APPVEYOR_BUILD_FOLDER
$dist = Join-Path $root "packages\desktop\dist"
$note = "launch check: started"

try {
  $exe = Get-ChildItem (Join-Path $dist "win-unpacked\*.exe") -ErrorAction Stop | Select-Object -First 1
  $note = "launch check: exe=$($exe.Name)"
  $p = Start-Process -FilePath $exe.FullName -PassThru
  Start-Sleep -Seconds 25
  $note = $note + "; alive_after_25s=" + (-not $p.HasExited)

  try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
    $bmp.Save((Join-Path $dist "launch-windows.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $note = $note + "; screenshot=ok"
  } catch {
    $note = $note + "; screenshot=FAILED: " + $_.Exception.Message
  }

  if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
} catch {
  $note = $note + "; error=" + $_.Exception.Message
}

New-Item -ItemType Directory -Force -Path $dist | Out-Null
Set-Content -Path (Join-Path $dist "launch-note.txt") -Value $note
Write-Host $note
exit 0
