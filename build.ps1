$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$h=Get-Content -LiteralPath 'index.template.html' -Encoding utf8 -Raw
$cssNames=@('novice.css','agent.css','canvas-new.css','draw.css','layout.css','connectors.css','batch-ui.css','drafts.css','fidelity.css','templates-ui.css','export-options.css','personal-templates.css','text-tools.css','science-batch.css','viewport.css','object-tools.css','science-art.css','agent-structure.css','export-selection.css','workbench.css','science-geometry.css','appearance14.css','flow-text.css','academic-export.css','photo14.css','native-workbench.css','beginner14.css','compact15.css','large15.css','paint15.css','precision15.css','panel15.css')
$jsNames=@('novice.js','agent.js','canvas-new.js','draw.js','layout.js','connectors.js','batch-engine.js','batch-ui.js','storage-idb.js','drafts.js','fidelity.js','templates-art.js','templates-ui.js','export-options.js','personal-templates.js','text-tools.js','science-batch-engine.js','science-batch-ui.js','viewport.js','object-tools.js','science-art.js','agent-structure.js','export-selection.js','science-geometry.js','appearance14.js','flow-text.js','academic-export.js','photo14.js','native-workbench.js','beginner14.js','compact15.js','paint15.js','precision15.js','panel15.js')
$partial=$args -contains '-DevelopmentPartial'
if($partial -and ($args -notcontains '-HtmlOnly')){throw '-DevelopmentPartial is only valid with -HtmlOnly.'}
$css=foreach($f in $cssNames){
 if(!(Test-Path -LiteralPath $f)){if($partial){continue};throw "Missing $f"}
 Get-Content -LiteralPath $f -Encoding utf8 -Raw
}
$js=foreach($f in $jsNames){
 if(!(Test-Path -LiteralPath $f)){if($partial){continue};throw "Missing $f"}
 $source=Get-Content -LiteralPath $f -Encoding utf8 -Raw
 if($source -match '</script'){throw "Unexpected script delimiter in $f"}
 $source
}
$h=$h.Replace('/* EXTENSION_STYLES */',($css -join [Environment]::NewLine))
$h=$h.Replace('/* EXTENSION_MODULES */',($js -join ([Environment]::NewLine+";"+[Environment]::NewLine)))
Set-Content -LiteralPath 'index.html' -Value $h -Encoding utf8
if($args -contains '-HtmlOnly'){return}
go build -mod=readonly -ldflags="-H windowsgui" -o SVG-Sketchpad-v15-Preview.exe .
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
