# ship.ps1 — commit, build, deploy
# Usage: .\ship.ps1 "your message"

param([string]$Message = "update $(Get-Date -Format 'yyyy-MM-dd HH:mm')")

$ErrorActionPreference = "Stop"

Write-Host "=== 1. Git ===" -ForegroundColor Cyan
git add -A
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
    git commit -m $Message
    git push origin main
}

Write-Host "=== 2. Build ===" -ForegroundColor Cyan
$env:EXPO_PUBLIC_SUPABASE_URL = "https://ywgrsqkqpmomvlevlebl.supabase.co"
$env:EXPO_PUBLIC_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl3Z3JzcWtxcG1vbXZsZXZsZWJsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIyMzEwNjksImV4cCI6MjEwNzgwNzA2OX0.6vg9vyZ9l9BrpechD6eWsGeuCoaxZKS6Xvir5KuTG_c"
npx expo export --platform web
if ($LASTEXITCODE -ne 0) { Write-Host "Build failed." -ForegroundColor Red; exit 1 }

Write-Host "=== 2b. Fix Cloudflare asset paths ===" -ForegroundColor Cyan
node fix-assets.js

Write-Host "=== 3. Deploy ===" -ForegroundColor Cyan
npx wrangler@latest pages deploy dist --project-name=kagundaflash

Write-Host "=== Done! Site is live ===" -ForegroundColor Green
