# Índice de la pestaña TFT
## `src/tft/main` (Electron, sin acentos en los comentarios)
- `index.js`: `init`, `start` (carga al hacer falta), `stop`, overlay, marcas, canales (`tft:data`, `tft:live`, `tft:history`, `tft:theme`) y acciones (`ACTIONS`). `preload.js`: puente del overlay; el del marco está en `src/main/preload.js`.
- `live.js`: `LiveCoach`: captura, hilo lector, estado que ven las vistas (`state`), aumentos elegidos y componentes.
- `vision-worker.js`: hilo que lee cada captura. `vision.js`: `ShopReader` (tienda), `AugmentReader` (aumentos). `hud.js`: `HudReader` (nivel, experiencia, oro, racha, vida, ronda, objetos). `digits.json`: muestras de las cifras.
- `tracker.js`: `Tracker` (fichas compradas) y `Board` (descarta lecturas malas y detecta partida nueva).
- `decisions.js`: `Recorder` (decisiones por ronda), `extract` (de lecturas a partidas), `toRows`, `similar` (qué hizo la élite en una situación parecida).
- `model.js`: `features`, `train`, `use` (bosque que aprende qué hace la élite con el oro) y `did`.
- `flex.js`: `Flex` (`routes`, `buy`, `turns`), `synergy` (fichas que van juntas), `cardFeatures`, `routeRows`, `learn`, `choose`, `shopsOf` (tiendas y compras de una grabación).
- `insight.js`: `Insight` junta lo de Challenger: `pro.js` (`ProDb`, tableros finales), `guides.js` (`Guides`, guías por fase) y `pro/decisions.json`. `deckStats` cruza tableros y composiciones.
- `advisor.js`: `suggest`, `cardMarks` (marcas de la tienda), `afford` (las que caben sin contradecir el consejo de oro), `craftable`, `closest`, `augmentFit`. `plan.js`: `plan` (consejo de oro y nivel, con su motivo), `agree` (lo contrasta con el modelo) y `ODDS`.
- `tiers.js`: `Tiers` (páginas de OP.GG, `link` lo une a composiciones y aumentos), `rank`, `mentions`. `data.js`: `TftData` (Data Dragon e imágenes). `opgg.js`: servidor MCP de OP.GG.
- `history.js`: `History`. `journal.js`: `Journal`, diario opcional de lo leído y aconsejado (`diario\AAAA-MM-DD.txt`). `review.js`: análisis con Claude. Conector: `src/main/localclaude.js`. `game.js`: TFT en primer plano. `log.js`.
## `src/tft/renderer`
- `common.js` (datos, iconos, tiers), `app.js` (`TABS`, `RENDER`), `app.css`; los tokens son los de `src/renderer/theme.css`. Overlay: `overlay.js` (panel), `marks.js` (marcas sobre las cartas), `items.js` (barra de componentes y recetas; ventana en `createBar`), `overlay.css`; ventanas, posición y atajos en `index.js` (`place`, `createMarks`, `SHORTCUTS`).
## `test`
- `tft.js` (`npm test`): lógica sin red ni pantalla.
## `tools/tft` (solo desarrollo)
- `vod.js`: lee una partida grabada o una retransmisión. `decisions.js`: junta varias en `decisions.json` y entrena el modelo de oro. `flex.js`: entrena y mide la adaptación (`pro/flex.json`). `pro.js`: descarga los tableros de Challenger.
