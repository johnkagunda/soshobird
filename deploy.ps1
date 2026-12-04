# SoshoBird — build and deploy to Cloudflare Pages
# Usage: .\deploy.ps1

Write-Host "Building..." -ForegroundColor Cyan

$env:EXPO_PUBLIC_SUPABASE_URL="https://ywgrsqkqpmomvlevlebl.supabase.co"
$env:EXPO_PUBLIC_SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl3Z3JzcWtxcG1vbXZsZXZsZWJsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIyMzEwNjksImV4cCI6MjEwNzgwNzA2OX0.6vg9vyZ9l9BrpechD6eWsGeuCoaxZKS6Xvir5KuTG_c"

npx expo export --platform web

if ($LASTEXITCODE -ne 0) {
    Write-Host "Build failed." -ForegroundColor Red
    exit 1
}

Write-Host "Deploying..." -ForegroundColor Cyan
npx wrangler@latest pages deploy dist --project-name=soshobird-app

Write-Host "Done!" -ForegroundColor Green
