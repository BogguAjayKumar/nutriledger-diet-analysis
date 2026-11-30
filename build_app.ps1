$ErrorActionPreference = "Stop"

Write-Host "1/3 Building frontend production bundle..."
Push-Location frontend
npm.cmd run build
Pop-Location

Write-Host "2/3 Packaging NutriLedger.exe with PyInstaller..."
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue dist, build
backend\.venv\Scripts\python.exe -m PyInstaller `
  --noconfirm `
  --clean `
  --windowed `
  --onefile `
  --name NutriLedger `
  --paths backend `
  --add-data "frontend\dist;frontend\dist" `
  --add-data "dataset\indian_foods_nutrition_1014.csv;dataset" `
  --add-data "dataset\packaged_foods_india.csv;dataset" `
  --exclude-module pymupdf `
  --exclude-module numpy `
  --exclude-module onnxruntime `
  --exclude-module pytest `
  --hidden-import uvicorn.logging `
  --hidden-import uvicorn.loops.auto `
  --hidden-import uvicorn.protocols.http.auto `
  --hidden-import uvicorn.protocols.websockets.auto `
  --hidden-import uvicorn.lifespan.on `
  desktop_app.py

Write-Host "3/3 Creating release zip..."
New-Item -ItemType Directory -Force -Path release | Out-Null
$zipPath = "release\NutriLedger-v1.0.0-win64.zip"
Remove-Item -Force -ErrorAction SilentlyContinue $zipPath
Compress-Archive -Path "dist\NutriLedger.exe", "README.md", "LICENSE" -DestinationPath $zipPath -Force
Get-Item "dist\NutriLedger.exe", $zipPath | Select-Object Name, Length
