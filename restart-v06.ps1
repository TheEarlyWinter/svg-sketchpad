$ErrorActionPreference='Stop'
$p="$env:USERPROFILE\Desktop\SVG-Sketchpad-v06"
$q="$env:TEMP\svg-qa-20261207"
$env:WEBVIEW2_USER_DATA_FOLDER="$q\mygo-v06-restart-"+(Get-Date -Format HHmmss)
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=49663'
foreach($mode in 'write','restore'){
 $app=Start-Process -FilePath "$p\SVG-Sketchpad-v06.exe" -PassThru -WindowStyle Hidden
 try {
  $r=$null
  for($i=0;$i -lt 18;$i++){Start-Sleep -Milliseconds 400;try{$r=Invoke-RestMethod 'http://127.0.0.1:49663/json/list' -TimeoutSec 2;if($r.Count){break}}catch{}}
  if(!$r.Count){throw 'Desktop WebView unavailable'}
  node "$q\qa-v06-restart.cjs" $mode
  if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
 } finally {if(!$app.HasExited){Stop-Process -Id $app.Id;Wait-Process -Id $app.Id -ErrorAction SilentlyContinue}}
 Start-Sleep -Milliseconds 900
}
