# Zag Housing

**The problem:** Gonzaga's off-campus housing page isn't kept up to date and doesn't list all of the options, so juniors and seniors hunting for housing miss places and waste time on listings that are already gone.

**The fix:** a site that keeps itself up to date. Nobody types listings in.

| Page | What it does |
|---|---|
| `public/index.html` | Home: problem statement, live stats, links to the tools, "Did it work?" |
| `public/listings.html` | **Live Listings.** Every rental listed within 1.5 miles of campus, pulled from the RentCast API every morning. Shows "last confirmed" dates, walking time and rent per bedroom. Stale listings are removed automatically, and students can flag one as already rented (3 reports hide it). |
| `public/map.html` | **Rental Map.** Every likely rental in the Logan neighborhood, listed or not, found in Spokane County property records (the owner's mailing address isn't the house). Listed houses show in blue, Gonzaga-owned in purple. |
| `public/sublets.html` | **Sublet Board.** Gonzaga emails only. Post a room or search by the dates you need. Posts delete themselves a week after the sublet ends. |
| `public/about.html` | How the automation works, data sources, what's next. |

## What runs automatically

| What | Where | When |
|---|---|---|
| Pull listings from RentCast, drop stale ones, update `public/data/listings.json` + `public/data/stats.json` | `.github/workflows/update-listings.yml` → `scripts/update-listings.mjs` | Every day (~5–6 AM Spokane time) |
| Rebuild the rental directory from county parcel data → `public/data/rentals.json` | `.github/workflows/build-rentals.yml` → `scripts/build-rentals.mjs` | 1st of every month |
| Republish the site | Cloudflare Workers (connected to this repo, runs `npx wrangler deploy`) | Every time anything is pushed |
| Sublet posts and "already rented" reports | `functions/api/sublets.js`, `functions/api/flags.js` run by `src/worker.js`, stored in Cloudflare KV | Live |

Each daily update is a commit by `zag-housing-bot`, so the repo's history and the **Actions** tab show the automation working.

## Setup

### 1. RentCast key (for listings)
1. Sign up at app.rentcast.io/app/api, choose the free **Developer** plan (50 requests/month; this site uses about 30) and generate a key.
2. In this repo: **Settings → Secrets and variables → Actions → New repository secret**. Name: `RENTCAST_API_KEY`, value: your key. Never put the key in a file; the repo is public.

### 2. Run the workflows for the first time
1. Go to the **Actions** tab. If GitHub asks, click to enable workflows.
2. Click **Build rental directory (monthly)** → **Run workflow**. Takes about a minute. Open the run's log to see how many likely rentals it found and which property-use types it saw.
3. Click **Update listings (daily)** → **Run workflow**.
4. Each run commits new data, and Cloudflare redeploys automatically.

If a run fails, open its log. The scripts print plain-English errors, and a failed run never deletes the data that's already on the site.

### 3. Cloudflare (Workers)
1. dash.cloudflare.com → **Workers & Pages → Create application → From Git repository** → pick `zag-housing`.
2. Leave the defaults: **Deploy command** `npx wrangler deploy`, no build command.
3. **Deploy.** The site will be at `https://zag-housing.<your-subdomain>.workers.dev`.

The settings live in `wrangler.jsonc`: the website files are in `public/`, `src/worker.js` handles `/api/*`, and the `SUBLETS` KV storage is **created automatically** on the first deploy, so there's nothing to set up by hand.

### 5. Optional: verify Gonzaga emails with Cloudflare Access
Without this step, the sublet board accepts only Gonzaga email addresses but can't prove the address belongs to the person posting. To verify:
1. **Zero Trust → Access → Applications → Add → Self-hosted.** Domain: your `workers.dev` address, paths `sublets` and `api/sublets`.
2. Policy: **Allow**, rule **Emails ending in** `@zagmail.gonzaga.edu`. Login method: **One-time PIN**.
3. Posts made after sign-in show **✓ Verified Gonzaga**.

## Before submitting (BMIS 235 final)
The home page follows the required order: **The Problem → The Solution → Did it work? → name in the footer**.
Replace every highlighted `[Bridget: …]` placeholder with your own words (the course requires the problem statement and results to be written without AI):
- `public/index.html`: the three problem lines (`#problem`) and the three "Did it work?" answers (`#did-it-work`).
- `public/presentation.html`: the three takeaways. The deck's problem lines are copied automatically from the home page, so they always match word for word.

The presentation is at `/presentation.html` (linked from the home page footer). "The solution" card opens the live site with a **← Back to presentation** button; "Takeaways" opens the second slide. Arrow keys also switch slides.

## Data and privacy
- **Listings:** RentCast API. Always confirm details with the landlord.
- **Rental map:** Spokane County Assessor public parcel layer (`Assessor/SCOUTSimple/MapServer/0`). The site saves the address, property use and type of owner (Gonzaga, company or individual) only, never owner names or mailing addresses. "Likely rental" is an estimate.
- **Sublets:** the poster's Gonzaga email is shown on the post so students can contact them.
- **Map:** Leaflet + OpenStreetMap.

Not affiliated with Gonzaga University.
