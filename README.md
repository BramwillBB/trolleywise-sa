# TrolleyWise SA 🛒

A smart, store-aware grocery shopping app for South Africa. **Local-first PWA** — runs
entirely on the phone, works offline, no account, **R0/month to run**.

## What it does (matches your brief)

| Your requirement | How it works |
|---|---|
| Fridge list → electronic | Add by typing (autocomplete) or **scan a barcode** (phone camera) |
| Direct shopping by store layout | List is grouped into aisles in **each store's walking order** (editable per branch) |
| Repetitive weekly items detected | On-device stats learn each item's **buying cadence** and flag weekly staples |
| Shopping days (Sat/Sun + weekday) | Set your usual days; app nudges "build this week's list" on those days |
| Track item prices between shops | **Price history per item per store** + full **basket comparison** (cheapest store) |
| Select the shop | Curated list of SA retailers (Checkers, Shoprite, PnP, Woolworths, SPAR, Makro…) |
| Prices by scan or manual | **Scan the shelf price ticket (OCR)**, scan the item barcode, or type it |
| AI / intelligence | Replenishment prediction + repetitive-item detection, **all on-device** |
| Installable app | "Install the app" / Add to Home screen → full-screen, offline |

## Database

The app's database is **IndexedDB** — a transactional object store built into every
browser. No server, no install, no cost. (It is *not* SQLite; the old SQLite-based "WebSQL"
is deprecated and removed from browsers.) Stores: `stores`, `items`, `listItems`, `prices`,
`purchases`, `settings`. See `js/db.js`.

## Run it locally (free, no installs beyond Node)

```bash
cd app
node serve.js 5180
# open http://localhost:5180
```

Barcode scanning + "install to home screen" need `localhost` or HTTPS (browsers require a
secure context). `localhost` counts as secure, so it works straight away.

## Deploy live in one command (free)

From the project root (the folder above `app/`):

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```
```bash
# macOS / Linux
./deploy.sh
```

This publishes `app/` to **GitHub Pages** (free hosting + free HTTPS) and prints your live URL,
e.g. `https://<you>.github.io/trolleywise-sa/`. One-time requirements (all free):
`git`, the GitHub CLI (`gh auth login`), and Node.js.

Other free options: drag the `app/` folder onto **Netlify / Cloudflare Pages / Vercel** (free tier).

Then on your phone: open the URL → **Install the app** (or browser menu → Add to Home screen).
It runs full-screen and works offline.

## Your data

Stored in the browser's **IndexedDB** on the device. Settings → **Export backup** writes a
JSON file you can keep or move to another phone (**Import backup**). Nothing leaves the device.

## Optional: cloud sync & shared household list (free)

The app is local-first and works with no account. If you *want* one shared list across the
family's phones, turn on sync in **Settings → Cloud sync**. It uses **your own free Supabase
project** — the app itself hosts nothing, so it stays free.

1. Create a free project at **supabase.com**.
2. In TrolleyWise: Settings → Cloud sync → **① Setup SQL** → copy the script → run it in
   Supabase's **SQL Editor**.
3. In Supabase **Settings → API**, copy the **Project URL** and **anon public** key into
   TrolleyWise.
4. Tap **Generate** for a household code, **② Test**, then **③ Enable sync**.
5. Enter the *same* URL, key and household code on the other phones.

How it works: dependency-free PostgREST calls (`js/sync.js`), last-write-wins merge, polling
every ~8 s plus on app focus. Row-level security ties data to your unguessable household code,
so other Supabase users can't read it. Currently syncs the **shared list + items** (prices and
purchase history stay on-device for now).

## What's intentionally NOT here (to stay at zero cost)

- **No runtime LLM** — every call to a hosted model costs money. The "intelligence" here is
  real on-device logic (cadence prediction, price comparison), not a language model. You could
  add your own API key later if you want generative features.

## File map

```
app/
  index.html              # shell
  css/styles.css          # styles
  js/data.js              # SA stores, aisle categories, starter catalog
  js/db.js                # IndexedDB wrapper (the "database")
  js/intelligence.js      # on-device prediction & price comparison
  js/scanner.js           # barcode scanning (native BarcodeDetector API)
  js/ocr.js               # price-ticket OCR (Tesseract.js, lazy-loaded, free)
  js/app.js               # UI + all interactions
  manifest.webmanifest    # PWA manifest (installable)
  sw.js                   # service worker (offline cache)
  icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
  serve.js                # tiny local static server (Node built-ins only)
  ../deploy.ps1, ../deploy.sh   # one-command deploy to GitHub Pages (free)
```

> Price-ticket OCR downloads the Tesseract engine from a CDN the first time you use it, then
> the service worker caches it for offline use. All free; no API key.
