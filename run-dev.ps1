# GitHire Launch Script
# This script starts the Frontend, Backend, and AI Services in parallel dev windows.

Write-Host "===============================================" -ForegroundColor Cyan
Write-Host "           GitHire AI Recruitment Suite" -ForegroundColor Cyan
Write-Host "===============================================" -ForegroundColor Cyan

# Check Node
If (Get-Command "node" -ErrorAction SilentlyContinue) {
    Write-Host "Node.js is available." -ForegroundColor Green
} Else {
    Write-Host "Node.js is NOT installed. Please install it to continue." -ForegroundColor Red
    Exit
}

# Check Python
If (Get-Command "python" -ErrorAction SilentlyContinue) {
    Write-Host "Python is available." -ForegroundColor Green
} Else {
    Write-Host "Python is NOT installed. Please install Python 3.10+ to continue." -ForegroundColor Red
    Exit
}

Write-Host "Starting databases and server components..." -ForegroundColor Yellow

# Start Express Backend
Write-Host "Booting Express Backend Server (Port 5000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd backend; Write-Host 'Starting Express Server...'; npm run dev"

# Start Python AI Service
Write-Host "Booting Python AI Service (Port 8000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd ai-service; Write-Host 'Activating Virtual Env & Starting FastAPI...'; .\venv\Scripts\python app.py"

# Start Vite React Frontend
Write-Host "Booting Vite React Frontend (Port 5173)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd frontend; Write-Host 'Starting Vite React server...'; npm run dev"

Write-Host "All systems launched! A browser tab should open shortly." -ForegroundColor Green
Write-Host "===============================================" -ForegroundColor Cyan
