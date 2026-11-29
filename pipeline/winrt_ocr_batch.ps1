param(
    [Parameter(Mandatory=$true)][string]$ListFile,
    [Parameter(Mandatory=$true)][string]$OutJson
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}

$lang = [Windows.Globalization.Language]::new("ko")
$ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)

$items = Get-Content -Path $ListFile -Encoding UTF8 | ConvertFrom-Json
$results = @{}

foreach ($item in $items) {
    $key = $item.key
    $path = $item.path
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    try {
        $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $ocrRes = Await ($ocr.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

        $linesOut = @()
        foreach ($line in $ocrRes.Lines) {
            $wordsOut = @()
            $minX = 999999; $minY = 999999; $maxX = 0; $maxY = 0
            foreach ($w in $line.Words) {
                $r = $w.BoundingRect
                $wx = [int][Math]::Round($r.X)
                $wy = [int][Math]::Round($r.Y)
                $ww = [int][Math]::Round($r.Width)
                $wh = [int][Math]::Round($r.Height)
                if ($wx -lt $minX) { $minX = $wx }
                if ($wy -lt $minY) { $minY = $wy }
                if (($wx + $ww) -gt $maxX) { $maxX = $wx + $ww }
                if (($wy + $wh) -gt $maxY) { $maxY = $wy + $wh }
                $wordsOut += @{ text = $w.Text; x = $wx; y = $wy; w = $ww; h = $wh }
            }
            if ($wordsOut.Count -gt 0) {
                $linesOut += @{
                    text = $line.Text
                    x = $minX
                    y = $minY
                    w = ($maxX - $minX)
                    h = ($maxY - $minY)
                    words = $wordsOut
                }
            }
        }
        $results[$key] = @{
            text = $ocrRes.Text
            lines = $linesOut
        }
    } finally {
        $stream.Dispose()
    }
}

$json = $results | ConvertTo-Json -Depth 6 -Compress
[System.IO.File]::WriteAllText($OutJson, $json, [System.Text.UTF8Encoding]::new($false))
