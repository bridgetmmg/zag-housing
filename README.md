# Zag Housing

**The problem:** Gonzaga's off-campus housing page isn't kept up to date and doesn't list all of the options, so juniors and seniors hunting for housing miss places and waste time on listings that are already gone.

**The fix:** a site that keeps itself up to date. Nobody types listings in.

| Page | What it does |
|---|---|
| `index.html` | Home: problem statement, live stats, links to the tools, "Did it work?" |
| `listings.html` | **Live Listings.** Every rental listed within 1.5 miles of campus, pulled from the RentCast API every morning. Shows "last confirmed" dates, walking time and rent per bedroom. Stale listings are removed automatically, and students can flag one as already rented (3 reports hide it). |
| `map.html` | **Rental Map.** Every likely rental in the Logan neighborhood, listed or not, found in Spokane County property records (the owner's mailing address isn't the house). Listed houses show in blue, Gonzaga-owned in purple. |
| `sublets.html` | **Sublet Board.** Gonzaga emails only. Post a room or search by the dates you need. Posts delete themselves a week after the sublet ends. |
| `about.html` | How the automation works, data sources, what's next. |

## What runs automatically

| What | Where | When |
|---|---|---|
| Pull listings from RentCast, drop stale ones, update `data/listings.json` + `data/stats.json` | `.github/workflows/update-listings.yml` → `scripts/update-listings.mjs` | Every day (~5–6 AM Spokane time) |
| Rebuild the rental directory from county parcel data → `data/rentals.json` | `.github/workflows/build-rentals.yml` → `scripts/build-rentals.mjs` | 1st of every month |
| Republish the site | Cloudflare Pages (connected to this repo) | Every time a workflow commits |
| Sublet posts and "already rented" reports | `functions/api/sublets.js`, `functions/api/flags.js` (Cloudflare Pages Functions + KV) | Live |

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

### 3. Cloudflare Pages
1. dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** → pick `zag-housing`.
2. **Framework preset:** None · **Build command:** (empty) · **Build output directory:** `/`
3. **Save and Deploy.** The site will be at `https://zag-housing.pages.dev` (or close to it).

### 4. Storage for the sublet board and reports
1. Cloudflare dashboard → **Storage & Databases → KV → Create** → name it `zag-housing-sublets`.
2. Pages project → **Settings → Bindings → Add → KV namespace** → Variable name **`SUBLETS`** → select `zag-housing-sublets`.
3. **Deployments** → **Retry deployment** on the latest one.

### 5. Optional: verify Gonzaga emails with Cloudflare Access
Without this step, the sublet board accepts only Gonzaga email addresses but can't prove the address belongs to the person posting. To verify:
1. **Zero Trust → Access → Applications → Add → Self-hosted.** Domain `zag-housing.pages.dev`, paths `sublets.html` and `api/sublets`.
2. Policy: **Allow**, rule **Emails ending in** `@zagmail.gonzaga.edu`. Login method: **One-time PIN**.
3. Posts made after sign-in show **✓ Verified Gonzaga**.

## Before submitting
- Fill in your audit numbers in `js/config.js`. They appear under "How I know it's real" on the home page.
- Replace the two highlighted placeholder paragraphs in "Did it work?" in `index.html` with your own results.

## Data and privacy
- **Listings:** RentCast API. Always confirm details with the landlord.
- **Rental map:** Spokane County Assessor public parcel layer (`Assessor/SCOUTSimple/MapServer/0`). The site saves the address, property use and type of owner (Gonzaga, company or individual) only, never owner names or mailing addresses. "Likely rental" is an estimate.
- **Sublets:** the poster's Gonzaga email is shown on the post so students can contact them.
- **Map:** Leaflet + OpenStreetMap.

Not affiliated with Gonzaga University.
