param([string]$OutDir, [string]$StoreDir)
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'

$bg    = [System.Drawing.Color]::FromArgb(255, 0x0B, 0x0B, 0x0D)
$gold  = [System.Drawing.Color]::FromArgb(255, 0xF2, 0xB5, 0x44)
$deep  = [System.Drawing.Color]::FromArgb(255, 0xD9, 0x82, 0x2B)
$glowC = [System.Drawing.Color]::FromArgb(70, 0xF2, 0xB5, 0x44)

function New-Canvas([int]$w, [int]$h, [bool]$opaque) {
  $fmt = if ($opaque) { [System.Drawing.Imaging.PixelFormat]::Format24bppRgb } else { [System.Drawing.Imaging.PixelFormat]::Format32bppArgb }
  $bmp = New-Object System.Drawing.Bitmap($w, $h, $fmt)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  if ($opaque) { $g.Clear($bg) } else { $g.Clear([System.Drawing.Color]::Transparent) }
  return @($bmp, $g)
}

# Draws the mark (a sun setting on the horizon, with reflection lines) centred at (cx, cy), size = mark width.
function Draw-Mark($g, [float]$cx, [float]$cy, [float]$size, [bool]$mono) {
  $r = $size * 0.30
  $horizon = $cy + $size * 0.08
  $sunCy = $horizon - $r * 0.15
  if (-not $mono) {
    # soft glow
    $gr = $r * 1.9
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddEllipse($cx - $gr, $sunCy - $gr, 2 * $gr, 2 * $gr)
    $pgb = New-Object System.Drawing.Drawing2D.PathGradientBrush($path)
    $pgb.CenterColor = $glowC
    $pgb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 0xF2, 0xB5, 0x44))
    $g.FillPath($pgb, $path)
  }
  # sun, clipped above the horizon
  $state = $g.Save()
  $g.SetClip((New-Object System.Drawing.RectangleF(($cx - $r - 2), ($sunCy - $r - 2), (2 * $r + 4), ($horizon - ($sunCy - $r) + 1))))
  $rect = New-Object System.Drawing.RectangleF(($cx - $r), ($sunCy - $r), (2 * $r), (2 * $r))
  if ($mono) { $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White) }
  else { $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $gold, $deep, [single]90) }
  $g.FillEllipse($brush, $rect)
  $g.Restore($state)
  # horizon + reflection lines
  $lineColor = if ($mono) { [System.Drawing.Color]::White } else { $gold }
  $lines = @(@(1.00, 0.050), @(0.62, 0.040), @(0.36, 0.034))
  $y = $horizon + $size * 0.055
  foreach ($l in $lines) {
    $w = $size * 0.80 * $l[0]; $t = $size * $l[1]
    $c = if ($mono) { $lineColor } else { [System.Drawing.Color]::FromArgb([int](255 * (0.35 + 0.65 * $l[0])), $lineColor) }
    $b = New-Object System.Drawing.SolidBrush($c)
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $x0 = $cx - $w / 2
    $p.AddArc($x0, $y, $t, $t, 90, 180); $p.AddArc($x0 + $w - $t, $y, $t, $t, 270, 180); $p.CloseFigure()
    $g.FillPath($b, $p)
    $y += $t + $size * 0.045
  }
}

function Save([object[]]$cv, [string]$path) { $cv[1].Dispose(); $cv[0].Save($path, [System.Drawing.Imaging.ImageFormat]::Png); $cv[0].Dispose(); "wrote $path" }

# App icon (iOS / legacy Android / Play hi-res): opaque, full bleed.
$cv = New-Canvas 1024 1024 $true; Draw-Mark $cv[1] 512 470 760 $false; Save $cv "$OutDir\icon.png"
# Adaptive icon: transparent foreground inside the 66% safe zone, background = adaptiveIcon.backgroundColor; monochrome silhouette.
$cv = New-Canvas 1024 1024 $false; Draw-Mark $cv[1] 512 490 520 $false; Save $cv "$OutDir\android-icon-foreground.png"
$cv = New-Canvas 1024 1024 $false; Draw-Mark $cv[1] 512 490 520 $true; Save $cv "$OutDir\android-icon-monochrome.png"
# Splash: mark on transparent, shown on backgroundColor.
$cv = New-Canvas 1024 1024 $false; Draw-Mark $cv[1] 512 470 900 $false; Save $cv "$OutDir\splash-icon.png"
# Favicon (web).
$cv = New-Canvas 48 48 $true; Draw-Mark $cv[1] 24 22 38 $false; Save $cv "$OutDir\favicon.png"

# Google Play Console store assets.
$cv = New-Canvas 512 512 $true; Draw-Mark $cv[1] 256 235 380 $false; Save $cv "$StoreDir\play-icon-512.png"
$cv = New-Canvas 1024 500 $true
Draw-Mark $cv[1] 300 230 330 $false
$g = $cv[1]
$font = New-Object System.Drawing.Font('Segoe UI', 64, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$small = New-Object System.Drawing.Font('Segoe UI', 30, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$g.TextRenderingHint = 'AntiAliasGridFit'
$g.DrawString('GoldenSpot', $font, (New-Object System.Drawing.SolidBrush($gold)), 500, 175)
$g.DrawString('Miejsca na złotą godzinę', $small, (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 0xF2, 0xEF, 0xE9))), 505, 262)
Save $cv "$StoreDir\feature-graphic-1024x500.png"
