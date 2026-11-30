# Uso: .\ejecutar.ps1 -Lista lista-A.json [-Blender "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"]
param([string]$Lista = "lista-A.json", [string]$Blender = "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe")
$env:T6MM_DISPOSITIVO = "OPTIX"
Set-Location $PSScriptRoot
& $Blender --background --factory-startup --python escalera_render.py -- --lista $Lista *> "registro-$Lista.txt"
Select-String -Path "registro-$Lista.txt" -Pattern "HECHO" | Measure-Object | ForEach-Object { "$($_.Count) trabajos hechos" }
