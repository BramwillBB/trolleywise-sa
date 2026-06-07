# TrolleyWise — one-command deploy to GitHub Pages (free hosting, free HTTPS).
#
#   powershell -ExecutionPolicy Bypass -File .\deploy.ps1
#   powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -RepoName my-shopping-app
#
# Requirements (all free):
#   - git           https://git-scm.com
#   - GitHub CLI    https://cli.github.com   (run "gh auth login" once)
#   - Node.js       https://nodejs.org       (for npx gh-pages)

param(
  [string]$RepoName = "trolleywise-sa",
  [switch]$Private
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Need($cmd, $hint) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    Write-Host "X Missing '$cmd'. Install it first: $hint" -ForegroundColor Red
    exit 1
  }
}

Write-Host "== TrolleyWise deploy ==" -ForegroundColor Green
Need git    "https://git-scm.com"
Need gh     "https://cli.github.com"
Need node   "https://nodejs.org"

# Confirm GitHub auth.
gh auth status 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "You're not logged in to GitHub. Running 'gh auth login'..." -ForegroundColor Yellow
  gh auth login
}

# Initialise a git repo if needed.
if (-not (Test-Path ".git")) {
  Write-Host "-> Initialising git repository" -ForegroundColor Cyan
  git init | Out-Null
  if (-not (Test-Path ".gitignore")) { "node_modules/`n*.log" | Out-File -Encoding utf8 .gitignore }
  git add -A
  git commit -m "TrolleyWise SA" | Out-Null
}

# Create the GitHub repo + remote if there isn't one yet.
$hasRemote = (git remote 2>$null) -contains "origin"
if (-not $hasRemote) {
  $vis = if ($Private) { "--private" } else { "--public" }
  Write-Host "-> Creating GitHub repo '$RepoName' ($vis)" -ForegroundColor Cyan
  gh repo create $RepoName $vis --source . --remote origin --push
}

# Publish the app/ folder to the gh-pages branch.
Write-Host "-> Publishing app/ to gh-pages branch" -ForegroundColor Cyan
npx --yes gh-pages -d app -b gh-pages -m "Deploy TrolleyWise"

# Point GitHub Pages at the gh-pages branch (ignore error if already enabled).
$slug = gh repo view --json nameWithOwner -q ".nameWithOwner"
try {
  gh api -X POST "repos/$slug/pages" -f "source[branch]=gh-pages" -f "source[path]=/" 2>$null | Out-Null
} catch {
  try { gh api -X PUT "repos/$slug/pages" -f "source[branch]=gh-pages" -f "source[path]=/" 2>$null | Out-Null } catch {}
}

$owner = ($slug -split "/")[0]
$name  = ($slug -split "/")[1]
Write-Host ""
Write-Host "Deployed! Your app will be live in ~1 minute at:" -ForegroundColor Green
Write-Host "  https://$owner.github.io/$name/" -ForegroundColor White
Write-Host "Open it on your phone, then 'Add to Home screen'." -ForegroundColor Gray
