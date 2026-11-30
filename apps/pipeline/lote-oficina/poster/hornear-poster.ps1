# Uso: .\hornear-poster.ps1 -Pases "base,tubo-izquierda,tubo-centro" -Blender "<ruta a blender.exe>" [-Muestras 2048] [-Ancho 3840] [-Alto 2160]
param([string]$Pases = "base", [string]$Blender, [int]$Muestras = 2048, [int]$Ancho = 3840, [int]$Alto = 2160)
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force -Path salida | Out-Null
& $Blender --background --factory-startup --python hornear-cycles.py -- (Join-Path $PSScriptRoot "sala.glb") (Join-Path $PSScriptRoot "salida") --muestras $Muestras --ancho $Ancho --alto $Alto --solo $Pases *> "registro-poster-$($Pases -replace ',','_').txt"
Get-ChildItem salida | Select-Object Name, Length
