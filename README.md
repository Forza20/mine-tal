# Mine tal

Phone app (PWA) version of the private "Mine tal" dashboard. Live: https://forza20.github.io/mine-tal/

The page is public, the numbers are not: `data.enc.json` is AES-GCM encrypted with a key
derived from a password (PBKDF2-SHA256, 600 000 rounds). The phone asks for the password once
and keeps the derived key, not the password, in IndexedDB. "Lås appen" at the bottom forgets it.

| File | What |
|---|---|
| `index.html`, `dashboard.css`, `dashboard.js` | The artifact page. `dashboard.js` is copied unchanged, except that ticks on the AI tab are kept on the phone. |
| `app.js` | Unlock, decrypt, and a small copy of the artifact's `dash` API (`data`, `calc`, `draw`, `onData`). |
| `sw.js`, `manifest.webmanifest`, `icon*` | Install and offline. Bump `CACHE` in `sw.js` on every change to a shell file, or phones can run a mix of old and new files. |
| `data.enc.json` | Written by the `Build phone app data` workflow in Forza20/statistik. Never edit by hand. |

## How the data gets here

`build_app.py` in Forza20/statistik reads `data/daily.csv` and the AI notes, runs the dashboard's
three Math Trail queries on Supabase (role `stats_reader`, read only), encrypts it all and pushes
`data.enc.json` here. It runs after each nightly collect and every 6 hours.

"Managerspil prøvet" is the exception: the app asks Supabase for it live each time it opens or comes back
to the front (`managerproeve_antal`, three counts, no names). The function needs a token that is only in the encrypted data.

## Changing the dashboard

When the artifact page changes, copy its script into `dashboard.js` and its markup into
`index.html` again. Keep the Google Photos album link out of `index.html`: it comes from the
encrypted data.

## Install on Android

Open the address in Chrome, type the password, then ⋮ → "Installer app".
