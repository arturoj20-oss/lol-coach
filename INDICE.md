# Índice de TFT Coach
## `src/main` (Electron, sin acentos en los comentarios)
- `main.js`: ventana, overlay, bandeja, canales (`data`, `live`, `history`) y acciones (`ACTIONS`).
- `live.js`: `LiveCoach`: captura, hilo lector, estado que ven las vistas (`state`), aumentos elegidos y componentes.
- `vision-worker.js`: hilo que lee cada captura. `vision.js`: `ShopReader` (tienda), `AugmentReader` (aumentos). `hud.js`: `HudReader` (nivel, experiencia, oro, racha, vida, ronda, objetos). `digits.json`: muestras de las cifras.
- `tracker.js`: `Tracker` (fichas compradas) y `Board` (descarta lecturas malas y detecta partida nueva).
- `decisions.js`: `Recorder` (decisiones por ronda), `extract` (de lecturas a partidas), `toRows`, `similar` (qué hizo la élite en una situación parecida).
- `model.js`: `features`, `train` (bosque que aprende qué hace la élite) y `did`.
- `insight.js`: `Insight` junta lo de Challenger: `pro.js` (`ProDb`, tableros finales), `guides.js` (`Guides`, guías por fase) y `pro/decisions.json`. `deckStats` cruza tableros y composiciones.
- `advisor.js`: `suggest`, `cardMarks` (marcas de la tienda), `craftable`, `closest`, `augmentFit`. `plan.js`: `plan` (consejo de oro y nivel, con su motivo), `agree` (lo contrasta con el modelo) y `ODDS`.
- `tiers.js`: `Tiers` (páginas de OP.GG, `link` lo une a composiciones y aumentos), `rank`, `mentions`. `data.js`: `TftData` (Data Dragon e imágenes). `opgg.js`: servidor MCP de OP.GG.
- `history.js`: `History`. `review.js`: análisis con Claude. `localclaude.js`: conector. `game.js`: TFT en primer plano. `log.js`.
## `src/renderer`
- `common.js` (datos, iconos, tiers), `app.js` (`TABS`, `RENDER`), `app.css`, `theme.css`. Overlay: `overlay.js` (panel), `marks.js` (marcas sobre las cartas), `overlay.css`; ventanas, posición y atajos en `main.js` (`place`, `createMarks`, `SHORTCUTS`).
## `test`
- `logic.js` (`npm test`): lógica sin red ni pantalla.
## `tools` (solo desarrollo)
- `vod.js`: lee una partida grabada. `decisions.js`: junta varias en `decisions.json`. `pro.js`: descarga los tableros de Challenger.
