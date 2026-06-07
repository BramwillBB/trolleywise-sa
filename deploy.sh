#!/usr/bin/env bash
# TrolleyWise — one-command deploy to GitHub Pages (free hosting, free HTTPS).
#
#   ./deploy.sh                 # uses repo name "trolleywise-sa"
#   ./deploy.sh my-shopping-app # custom repo name
#
# Requirements (all free): git, GitHub CLI (gh, run "gh auth login" once), Node.js.
set -euo pipefail
cd "$(dirname "$0")"

REPO_NAME="${1:-trolleywise-sa}"

need() { command -v "$1" >/dev/null 2>&1 || { echo "X Missing '$1'. Install: $2"; exit 1; }; }
echo "== TrolleyWise deploy =="
need git  "https://git-scm.com"
need gh   "https://cli.github.com"
need node "https://nodejs.org"

if ! gh auth status >/dev/null 2>&1; then
  echo "Not logged in to GitHub — running 'gh auth login'..."
  gh auth login
fi

if [ ! -d .git ]; then
  echo "-> Initialising git repository"
  git init -q
  [ -f .gitignore ] || printf "node_modules/\n*.log\n" > .gitignore
  git add -A
  git commit -qm "TrolleyWise SA"
fi

if ! git remote | grep -qx origin; then
  echo "-> Creating GitHub repo '$REPO_NAME'"
  gh repo create "$REPO_NAME" --public --source . --remote origin --push
fi

echo "-> Publishing app/ to gh-pages branch"
npx --yes gh-pages -d app -b gh-pages -m "Deploy TrolleyWise"

SLUG="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
gh api -X POST "repos/$SLUG/pages" -f "source[branch]=gh-pages" -f "source[path]=/" >/dev/null 2>&1 \
  || gh api -X PUT "repos/$SLUG/pages" -f "source[branch]=gh-pages" -f "source[path]=/" >/dev/null 2>&1 \
  || true

OWNER="${SLUG%%/*}"; NAME="${SLUG##*/}"
echo ""
echo "Deployed! Live in ~1 minute at:"
echo "  https://$OWNER.github.io/$NAME/"
echo "Open it on your phone, then 'Add to Home screen'."
