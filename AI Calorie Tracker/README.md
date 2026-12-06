# AI Calorie Tracker

A personal calorie & macro tracker with **no food database**: you describe what you ate in plain language (or snap a photo), Claude estimates macros and micros, you review and log it. Anything can be saved to your library and re-logged with one tap.

- No backend, no accounts. Static app, data in your browser's IndexedDB.
- Calls the Anthropic Messages API directly from the browser with your own API key.
- Installable PWA (works offline for viewing/logging saved items; estimates need a connection).
- Mobile-first, and uses the full width on desktop.

---

## Architecture

```
React + TypeScript (Vite)
│
├─ src/lib/claude.ts     Anthropic SDK in browser mode (dangerouslyAllowBrowser → sends
│                        "anthropic-dangerous-direct-browser-access: true"), structured JSON output
├─ src/lib/db.ts         Dexie (IndexedDB) schema + JSON export/import
├─ src/lib/targets.ts    Mifflin-St Jeor → TDEE → goal adjustment → macro targets (+ overrides)
├─ src/lib/match.ts      Fuzzy match of what you type against your library (skips API calls)
├─ src/lib/stats.ts      Daily totals, rolling averages, weight trend, streak
├─ src/views/*           Today · Add · Library · Stats · Profile
└─ src/components/*      Review card, Chart.js line charts, small UI primitives
```

### Data model (IndexedDB, database `ai-calorie-tracker`)

| Table        | Key            | Contents |
|--------------|----------------|----------|
| `entries`    | `++id`, `date` | One logged item: date, time, meal slot, name, category, your description, components, `baseNutrients` (1×), `multiplier`, final `nutrients`, confidence, assumptions, optional `savedItemId` |
| `savedItems` | `++id`         | Library item (per serving): name, category (food/drink/meal/snack/supplement/recipe), nutrients, components, favorite flag, use count, last used, `recipeServings` for batch recipes |
| `profile`    | `'me'`         | Height, weight, age, sex, activity, goal (bulk/cut/maintain), target rate, notes for Claude, target overrides |
| `weights`    | `date`         | Daily weigh-ins (kg) |
| `settings`   | `key`          | Reserved for future app settings |

The **API key and model** live in `localStorage` (on this device only).

Nutrients tracked: calories, protein, carbs, fat, fiber, sugar, saturated fat, sodium, potassium, calcium, iron, magnesium, vitamin C, vitamin D, vitamin B12, caffeine, alcohol, water/fluids.

### How the Claude call works

- Model: **Claude Sonnet 5.5** (`claude-sonnet-5-5`) by default; **Claude Haiku 5.5** (`claude-haiku-5-5`) as the cheap option, **Claude Opus 5.5** for the most careful estimates, or any custom model ID.
- Structured output via `output_config.format` (JSON schema), so the answer always has the same shape: name, category, components, all macros and micros, confidence, a one-line `assumptions` note, a short goal-aware `comment`, and `recipe_servings` for batch recipes.
- If the description is far too vague, Claude may return **one** clarifying question instead; your answer is sent back and it must then estimate.
- The system prompt includes your profile, targets and your free-text notes ("I cook with olive oil", "whey isolate: 25 g protein per scoop"). The request also includes what you've eaten so far that day, so the comment can say things like "~40 g protein left today".
- `effort: "low"` keeps estimates fast and cheap.
- On Sonnet/Opus the request opts into Anthropic's **server-side refusal fallback** (`fallbacks: "default"`): if a safety classifier wrongly declines a food description, the API retries on another model in the same call. You can't turn it off in the UI; remove it in `src/lib/claude.ts` if you don't want it.
- Photos are downscaled to 1024 px JPEG in the browser before sending (smaller upload, fewer tokens).
- Errors (no key, bad key, rate limit, no credit, offline, overloaded) are shown in plain language, and your typed description is kept (even across reloads).

---

## Get an Anthropic API key

1. Go to **https://platform.claude.com** (the Anthropic Console) and sign up / log in. This is separate from a claude.ai chat subscription.
2. **Billing** → add a small amount of credit (e.g. $5 lasts a long time; see costs below).
3. Optional but recommended: **Limits** → set a low monthly spend limit for this key/workspace.
4. **API keys** → **Create key** → copy it (starts with `sk-ant-`).
5. In the app: **Profile → Settings** → paste the key.

The key is stored in this browser's `localStorage` on this device only and is sent only to `api.anthropic.com`. Anyone who can use this browser profile can read it, which is why a spend limit is a good idea. Each device needs the key once (it is **not** included in exports).

## Approximate cost per logged meal

Each estimate is one API call: ~1.5k input tokens (instructions + your profile + description) and ~0.6–1.2k output tokens.

| Model | Price (input / output per 1M tokens) | ≈ per text meal | ≈ with a photo |
|---|---|---|---|
| Claude Haiku 5.5 | $0.10 / $0.50 | **< $0.001** | ~$0.001 |
| Claude Sonnet 5.5 (default) | $2 / $10 | **~$0.01–0.015** | ~$0.015–0.02 |
| Claude Opus 5.5 | $4 / $20 | ~$0.025–0.03 | ~$0.035 |

So with Sonnet, logging ~6 things a day costs roughly **$2–3 a month**; with Haiku a few cents. Re-logging from your library costs nothing (no API call), and the app suggests a saved match before calling Claude. The review card shows the actual cost of each estimate.

---

## Run locally

```bash
npm install
npm run dev          # http://localhost:5173
```

### Builds

| Command | Output | Use |
|---|---|---|
| `npm run build` | `dist/index.html` (single self-contained file) | Double-click to open on a desktop, no server. PWA/offline install is not available there. |
| `npm run build:pwa` | `dist-pwa/` | The installable PWA (manifest + service worker). This is what GitHub Pages serves. |
| `npm run preview` | serves `dist-pwa/` | Test the PWA build locally. |

> **Single-file note:** opened from `file://`, the page has a `null` origin. Your data lives in that browser's storage for local files, separate from the hosted version (move data with Export/Import). If your browser blocks API calls from local files, use the hosted version or `npm run preview` instead.

---

## Deploy to GitHub Pages (free, HTTPS, works on your phone)

The workflow is at **`.github/workflows/calorie-tracker-pages.yml` in the repository root** (this project sits in the `AI Calorie Tracker/` folder of the `altundas_projekte` repo; GitHub only runs workflows from the root `.github/` folder). It builds only this folder, and only runs when files in it change.

One-time setup:

1. The repository must be **public** for free GitHub Pages (private repos need a paid plan).
2. GitHub → repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run the workflow by hand under **Actions → Deploy AI Calorie Tracker to GitHub Pages → Run workflow**).
4. The site appears at `https://<your-username>.github.io/<repo-name>/`, e.g. `https://samtuss.github.io/altundas_projekte/`. The app uses relative paths, so it works under any sub-path.

Note: a repository has a single GitHub Pages site. If you later want Pages for another project in the same repo, move this app into its own repository (copy the folder, move the workflow to that repo's `.github/workflows/`, and drop the `working-directory` / `paths` lines).

## Install on your phone

- **iPhone (Safari):** open the Pages URL → Share → **Add to Home Screen**.
- **Android (Chrome):** open the URL → ⋮ menu → **Install app** / **Add to Home screen**.

It then opens full-screen like a native app. Updates install automatically the next time you open it with a connection.

## Move data between phone and desktop

Data is per device/browser. **Profile → Data → Export JSON** creates a backup file; **Import JSON** on the other device either **replaces** everything or **merges** (adds entries/items that aren't there yet). Export regularly as a backup: clearing site data in the browser deletes your log.

---

## Targets math (shown in Profile)

- BMR (Mifflin-St Jeor): `10·kg + 6.25·cm − 5·age + 5` (male) / `− 161` (female)
- TDEE = BMR × activity factor (1.2 / 1.375 / 1.55 / 1.725 / 1.9)
- Goal: bulk +300 kcal, cut −450 kcal, or, if you set a target rate, `rate kg/week × 7700 ÷ 7`
- Protein 2.0 g/kg (2.2 g/kg on a cut) · fat ≥ 0.8 g/kg and ≥ 25 % of calories · carbs fill the rest
- Fiber 14 g per 1000 kcal · sugar limit 50 g · sodium limit 2300 mg · fluids 35 ml/kg
- Your latest weigh-in replaces the profile weight. Every target can be overridden manually.
