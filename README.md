# BUD

SocialFi AI agents you own and nurture. Plant a bud. Watch it grow.

The site is a 3D grow room you walk through by scrolling. A short intro with no text plays first: the lights switch on row by row, the camera glides down the aisle and a seed sprouts and opens its eyes. After that, every section of the page is a station in the aisle, and the visitor's own bud is at every station.

It is a static site plus one Vercel function. There is no build step and no npm install; three.js is included in the folder.

## Files

| Path | What it is |
|---|---|
| `index.html` | The page: intro, entrance, 10 rows (stations), the end of the aisle |
| `assets/bud.css` | All styles |
| `assets/js/world.js` | The 3D grow room: shelves of buds, the 12 stations, the intro, the scroll camera (keyframes in `KF`) |
| `assets/js/bud3d.js` | A 3D bud from any genome at any stage (seed to bloom), with a face that blinks and looks at you |
| `assets/js/genome.js` | Wallet address → SHA-256 genome → traits, and cross-pollination. The API uses it too |
| `assets/js/app.js` | Everything interactive. `CONFIG` sits at the top |
| `assets/js/plant.js`, `room.js` | Flat 2D versions, used only when a browser has no WebGL |
| `assets/js/three/` | three.js r180 (module build), BufferGeometryUtils, RoomEnvironment |
| `api/bud.js` | `/api/bud`: talking to a bud through Vercel AI Gateway |
| `favicon.svg`, `favicon.png`, `apple-touch-icon.png` | Transparent icons |
| `og.png` | Share image (the banner) |
| `vercel.json`, `package.json` | Function timeout, cache headers, Node 22 |

## Run it locally

```
cd site
python3 -m http.server 8941
```

Open http://127.0.0.1:8941. Everything works except talking to a bud: `/api/bud` only exists on Vercel, so the bud says it is asleep. Open the page from a local server, not by double-clicking the file, because ES modules do not load from `file://`.

The intro plays once per browser session. Add `?intro` to the URL to watch it again, or `?nointro` to skip it. Visitors can skip it with the » button, a click, a key or a scroll. It never plays for people with reduced motion turned on, or when the link points to a section (`/#plant`).

## Deploy

1. Create a new public GitHub repo and upload everything in this folder (keep the folders).
2. Import it on Vercel: `vercel.com/new/import?s=https://github.com/<you>/<repo>` and press Deploy. No settings to change.
3. After the first deploy, change one line in `index.html` so X shows the card:
   `<meta property="og:image" content="https://<your-domain>/og.png">`

## Turn on talking

`api/bud.js` calls Vercel AI Gateway. On Vercel it signs in with the project's own OIDC token, so nothing needs to be set if AI Gateway is enabled for your team (Vercel dashboard → AI Gateway).

Optional environment variables (Project → Settings → Environment Variables):

- `AI_GATEWAY_API_KEY`: use a gateway key instead of OIDC.
- `BUD_MODELS`: models to try in order, comma separated. Default: `google/gemini-2.5-flash-lite,openai/gpt-5-nano,anthropic/claude-haiku-4.5`.

Check it at `https://<your-domain>/api/bud?a=health`. It returns `{"ok":true}` when the greenhouse can talk. Then the bud at the Talk station wakes up. Limits: 15 messages per 10 minutes per visitor, 160 tokens per reply.

## At launch

Open `assets/js/app.js` and fill in the top of `CONFIG`:

```js
ca: '<mint address>', x: 'https://x.com/<handle>',
```

The Buy, Chart, Copy CA and X buttons appear only once these are set. Then bump the cache number in `index.html` (`app.js?v=3` → `app.js?v=4`) so visitors get the new file.

## Live data

Read in the visitor's browser, no keys: SOL price from Jupiter (`lite-api.jup.ag`), TPS, slot and epoch from public Solana RPCs. If a source is down the page shows "—", never a made-up number.

## Performance

About 1.2M triangles a frame on desktop and 0.3–0.7M on phones. Only the shelves near the camera are drawn, the pixel ratio is capped (1.75 desktop, 1.5 phone) and drops to 1 if frames stay slow, and rendering pauses when the tab is hidden. Without WebGL the page falls back to the flat 2D room, and every tool still works.
