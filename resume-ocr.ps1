# Local only. Read a PDF or PNG from stdin, keep document bytes in memory.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null=[Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1}
$op=$asTask | Where-Object {$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'} | Select-Object -First 1
$act=$asTask | Where-Object {$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'} | Select-Object -First 1
function Wait-Operation($operation,[Type]$type){
 $task=$op.MakeGenericMethod($type).Invoke($null,@($operation))
 return $task.GetAwaiter().GetResult()
}
$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('zh-Hans-CN'))
if(!$engine){throw 'Missing Chinese OCR'}
function Read-PageText($stream){
 $stream.Seek(0)
 $decoder=Wait-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
 if($decoder.PixelWidth*$decoder.PixelHeight -gt 50000000 -or $decoder.PixelWidth -gt 10000){throw 'Page too large'}
 $width=[int]$decoder.PixelWidth
 $height=[int]$decoder.PixelHeight
 $previous=@()
 for($y=0;$y -lt $height;$y+=1500){
  $bounds=[Windows.Graphics.Imaging.BitmapBounds]::new()
  $bounds.Width=$width
  $bounds.Y=$y
  $bounds.Height=[Math]::Min(1650,$height-$y)
  $transform=[Windows.Graphics.Imaging.BitmapTransform]::new()
  $transform.ScaledWidth=$width
  $transform.ScaledHeight=$height
  $transform.Bounds=$bounds
  $bmp=Wait-Operation ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,[Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,$transform,[Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,[Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
  try{
   $result=Wait-Operation ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
   $lines=@($result.Lines | ForEach-Object {$_.Text})
   for($i=0;$i -lt $lines.Count;$i++){
    if($i -ge 10 -or $previous -notcontains $lines[$i]){[Console]::WriteLine($lines[$i])}
   }
   $previous=@($lines | Select-Object -Last 10)
  }finally{$bmp.Dispose()}
  if($y+$bounds.Height -ge $height){break}
 }
}
$inputStream=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
$writer=[System.IO.WindowsRuntimeStreamExtensions]::AsStream($inputStream)
[Console]::OpenStandardInput().CopyTo($writer)
$writer.Flush()
$inputStream.Seek(0)
function Read-Padded($writer){
 # Windows OCR can miss glyphs that touch the edge of long screenshots.
 Add-Type -AssemblyName System.Drawing
 $writer.Position=0
 $source=[Drawing.Image]::FromStream($writer)
 if($source.Width*$source.Height -gt 45000000 -or $source.Width -gt 9900){throw 'Image too large'}
 $canvas=[Drawing.Bitmap]::new(($source.Width+80),($source.Height+80))
 $drawing=[Drawing.Graphics]::FromImage($canvas)
 $drawing.Clear([Drawing.Color]::White)
 $drawing.DrawImageUnscaled($source,40,40)
 $padded=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
 $output=[System.IO.WindowsRuntimeStreamExtensions]::AsStream($padded)
 $canvas.Save($output,[Drawing.Imaging.ImageFormat]::Png)
 $output.Flush()
 $drawing.Dispose()
 $canvas.Dispose()
 $source.Dispose()
 Read-PageText $padded
 $output.Dispose()
}
if($args[0] -eq 'pdf'){
 $pdf=Wait-Operation ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($inputStream)) ([Windows.Data.Pdf.PdfDocument])
 if($pdf.PageCount -gt 12){throw 'Too many pages'}
 for($i=0;$i -lt $pdf.PageCount;$i++){
  $page=$pdf.GetPage($i)
  $rendered=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
  try{
   $options=[Windows.Data.Pdf.PdfPageRenderOptions]::new()
   if($page.Size.Height -gt 12*$page.Size.Width){throw 'Page too tall'}
   $options.DestinationWidth=1800
   $task=$act.Invoke($null,@($page.RenderToStreamAsync($rendered,$options)))
   $null=$task.GetAwaiter().GetResult()
   $pageStream=[System.IO.WindowsRuntimeStreamExtensions]::AsStream($rendered)
   Read-Padded $pageStream
   $pageStream.Dispose()
  }finally{$page.Dispose();$rendered.Dispose()}
 }
}else{Read-Padded $writer}
$writer.Dispose()
