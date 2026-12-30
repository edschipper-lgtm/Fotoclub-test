# Fotoclub De Sprengen PWA — v2.1

## Wat zit er in deze zip
- `index.html`, `app.js`, `sw.js`, `manifest.webmanifest` (bijgewerkt naar `v2.1`)
- `apps-script/Code.gs`, `apps-script/Login.html`
- `tools/sync-members.mjs` (Node.js-script om `memberPages` met `blocks` en `images` in `site-content.json` te vullen)

## Stappenplan
1. Zet de bestanden uit deze zip in je repository (en vervang `index.html`, `app.js`, `sw.js`, `manifest.webmanifest` en voeg `tools/sync-members.mjs` toe).
2. Draai lokaal (of in GitHub Actions) met Node 18+ in de map waar `site-content.json` staat:
   ```bash
   node tools/sync-members.mjs
   ```
3. Controleer de gegenereerde `memberPages` in `site-content.json` (verwijder eventuele header/footer-teksten of logo's uit `blocks` en `images`).
4. Commit en push naar GitHub Pages.
5. Doe een harde verversing in de browser (`Ctrl+F5` of `Cmd+Shift+R`).
