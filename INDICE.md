# Índice del código

Para localizar código sin explorar el proyecto. Las líneas son las del 29/10/2026 y pueden moverse: búscalas con Grep por el nombre.

## Flujo
`main.js` crea las ventanas, el IPC y `Companion`. `companion.tick()` se ejecuta cada segundo, lee la fase del LCU y reparte el trabajo:
- `ChampSelect`: auto pick/ban;
- `Draft`: picks, builds e importación;
- `Recommender`: baneos;
- `LiveGame`: overlay;
- `Profile`: post-partida;
- `Scouting`: pantalla de carga.

El estado completo llega a la interfaz con `send('state')`. La interfaz pide cosas con `window.api.action(name, args)`, que acaba en `companion.action()` (companion.js:367).

Acciones disponibles:
- `refreshProfile`, `getMatch`;
- `askCoach`, `askDraftCoach`, `askTrainingPlan`;
- `trainingReport` (`{ role, champ }`), `mainClears` (`{ championId }`), `setGoals` (`{ goals }`);
- `patchNotes`, `championStats`;
- `invitation`, `searchQueue`, `createLobby`, `setPositions`;
- `chooseBuild`, `hoverChampion`, `lockChampion`, `importBuild`, `importItems`;
- `testOverlay`, `testMatchup` (`{ championId, role, vs }`: «Tu enfrentamiento» con datos reales fuera de la selección).

Contrato completo entre interfaz y proceso principal: `docs/ui-contract.md`. Diseño: `docs/design.md`.

## Proceso principal: `src/main/`
| Archivo | Qué contiene (funciones clave) |
|---|---|
| `updater.js` | `initUpdater({ isIdle, beforeInstall, onChange })` → `{ status, check, install }` (GitHub Releases; `status` va en `state.update`; acciones `checkUpdate` e `installUpdate`), `consumeShowMark` |
| `main.js` | `createWindow`, `createOverlay` (transparente, sin clics), `updateOverlay`, `captureScoreboard` (captura del Tab, una por partida, en `cache\tab-capture.png`), `createTray`, `cleanConfig` (valida los parches de configuración), `setupIpc`, `start` |
| `preload.js` | `window.api`: `init`, `on`, `setConfig`, `setSecret`, `action`, `window` |
| `companion.js` | `Companion`: `tick` (283), `onPhaseChange`, `onConnected`, `syncCampTimers` (timers nativos), `csTarget`, `refreshLobby` (invitaciones, cola, posiciones), `queueList` (colas disponibles), `refreshRecs`, `refreshCounterBans`, `action` (367), `setSecret`, `state`/`snapshot` |
| `lcu.js` | `findAuth` (línea de comandos de LeagueClientUx o lockfile), `Lcu.request(method, path, body)` |
| `champselect.js` | `ChampSelect.tick`, `doPick`, `pickAllowed` (preselección solo en la posición principal), `banOptions` (orden: el elegido en la selección, la lista de tu línea y el general), `doBan`, `markBan` (solo marcar, con `banLock` desactivado), `stepConfirm` (PATCH `completed` con reintentos) |
| `draft.js` | `Draft.update(session)`, `computePicks` (puntuación de picks; en ADC/support, sinergia con tu dúo vía `ugg.duos` y candidatos que mejor combinan con él; constantes `DUO_*`), `loadBuild`, `laneOpponent`, `choose`, `hover`, `lock` (bloquear a mano), `importBuild` (cola, llama a `doImport`), `importRunes`, `runeChoices` (runas más jugadas, para el coach), `importItemSet` (sin repetir en las automáticas; archivo propio con `writeItemSetFile` o, si no se puede, la LCU), `scheduleItemReimport`/`flushItemReimport` (reimportación agrupada al revelarse enemigos); sueltas: `itemSetFor` (mascotas en jungla; Atlas y mejoras en support), `itemSetFile` (formato `!!!!lol-coach.json`), `mergeItemSets` (quita también el de iTero), `buildFrom`, `applyChoice` |
| `buildsets.js` | Builds coherentes: `coherentBuilds` (con mínimo de partidas `MIN_GUIDE_GAMES` para la guía de OP.GG), `buildsByKeystone`, `mergeBuilds` (OP.GG + U.GG), `contextItems`/`enemyContext`/`liveContext` (objetos por situación), `supportStarter`/`supportUpgrades`/`supportTopOf` (objeto de apoyo y sus mejoras), `itemLayout` (**duplicado en `views/select.js`**) |
| `recommend.js` | `Recommender.update` (baneos global y personal), `updateCounter` (baneos para contrarrestar, con U.GG) |
| `bans.js` | `BanAdvisor` (mejor baneo de la selección en curso, fila `recs.best`) y `rankBans` (cálculo sin red); lo usa `ChampSelect.bestFree`/`autoBanReady` con `autoBan` |
| `matchup.js` | `matchupCheck(champions, myId, vsId, role, uggMatchup)` (comparativa y consejos del enfrentamiento: guía de OP.GG en los dos sentidos y consejos de Data Dragon), `championTips` (caché `ddragon/{versión}-tips-{key}.json`), `scaling`, `dataTips`. Lo llama `draft.loadMatchup` (y `visibleOpponent`). En `views/select.js` lo pinta `matchupCard` (función suelta), que usan `renderMatchup` y el botón de prueba del explorador (`runMatchupTest`, `matchupTestPanel`, acción `testMatchup`) |
| `champstats.js` | `ChampStats.get(championId, role, vsId)`, que alimenta el explorador; `ROLES` |
| `opgg.js` | MCP de OP.GG: `callTool`, `parseCompact`, `championAnalysis`, `matchupGuide`, `mainPosition`, `laneMeta`, `lpHistory` |
| `ugg.js` | U.GG: `championBuilds`/`uggBuilds`, `matchups`/`laneMatchup`, `duos` (parejas ADC-support de `champion_duos`: `[victorias, partidas]` juntos), `championCs`, `latest` |
| `ddragon.js` | `DataDragon.load` (en español, caché por versión con componentes `from`) |
| `champions.js` | `Champions`: `get`, `name`, `find`, `idFromEnglish`, `idFromKey`, `load(lcu)` |
| `live.js` | `LiveGame`: `poll`, `compute` (todo el cálculo de partida; oro = valor de objetos sin consumibles ni abalorio), `byPosition` (emparejar líneas: posición del juego, si no Aplastar → jungla, objeto de apoyo → support, resto por orden), `logLanes` (oro y CS de los 10 en `log.txt` cada 5 min), `nextSkill`, `readHudScale` |
| `csmeter.js` | `CsMeter`: CS estimado entre los saltos de 10 en 10 del Live Client (lo usa `live.csOf`) |
| `jungle.js` | Lectura de una partida, sin red: `firstClear` (inicio, campamentos por minuto y tipo de ruta), `objectives`, `backs`, `metricsOf` (cifras de `training.js`) |
| `phases.js` | La partida por tramos (0-7, 7-14, 14-21, 21-28, 28+) en los cinco roles, sin red: `PHASE_METRICS` (qué cuenta en cada rol), `phasesOf`, `duel` (parte de las cifras que ganas al rival), `versus` (post-partida), `isRoam`/`laneAt` |
| `training.js` | `Training`: `refresh` (resume las últimas clasificatorias), `report` (foco, medias, objetivos, rutas y sesiones), `mainClears`, `setGoals`, `checkGoals`; `METRICS` define cada métrica (roles y consejo por rol); `phaseStats` (tramos), `poolStats` (principales frente al resto), `trendOf` (media móvil de 20). Al cambiar lo que se guarda por partida, subir `VERSION` |
| `objectives.js` | `DEFAULT_TIMES`, `CAMP_TIMES`, `NOTIFY_BEFORE`, `NOTIFY_KEYS`, `LANES` |
| `keys.js` | `TabWatcher` (koffi + `GetAsyncKeyState`), `gameFocused` (ventana del juego en primer plano) |
| `scouting.js` | `Scouting.start(puuid)`: espectador, liga, maestría, posiciones recientes (`recentPositions`, OP.GG) y premades (`markPremades`, async: comprueba en `riot.match` que iban en el mismo equipo); `sampleScouting` para «Probar overlay» |
| `profile.js` | `Profile`: `doRefresh`, `apiPuuid`, `estimateLp` (curva estimada), `recordLp` (con `account`), `lpOf` (historial de una cuenta), `afterGame`, `analyze(matchId)` (302), `tips`; suelta: `summarize` |
| `riot.js` | `RiotApi` con limitador y caché: `account`, `summoner`, `league`, `matchIds`, `match`, `timeline`, `mastery`, `activeGame`; de otras regiones: `apexLeague`, `topMasteriesOn`, `matchIdsOn`, `matchIdsSince`, `matchOn`, `accountByRiotId`, `accountByPuuid`; `recentCount` |
| `otp.js` | `OtpBuilds` = mains (segundo plano; datos de la app en `data/mains/*.json.gz` + del equipo en `cache/mains/*.json`: `load` solo fichas y jugadores, `recordsOf` lee las partidas al pedirlas y guarda `KEEP_RECORDS` campeones, `readFile`, `merge`, `save` solo de `changed`, `exportOf`, `keyPuuid` para puuids de otra clave): `step` (por campeón en `order()`: `discover` con el leaderboard de OP.GG → `vet` del candidato → `fetchBatch` de su season → `refresh` cada 3 días), `matchup(championId, role, vsId)` (mains contra un rival en la season; lo usa `matchup.js`), `isReady`, `migrate`, `options(championId, role, items)` (con `otp.names` y `otp.matches`; en la interfaz: `otpByline` y `otpMatches`), `summary(championId, role)` (aviso en la interfaz: `otpNote` en `views/select.js`); lo usan `draft.loadBuild` y `champstats.get`; sueltas: `summarize` (partida → resumen), `buildOf` |
| `coach.js` | `Coach.run`, `analyze` (post-partida), `trainingPlan` (Entrenar), `draftAdvice` (selección) |
| `draftcoach.js` | `DraftCoach`: coach de la selección en automático (`autoDraftCoach`); `stageOf` decide el momento (`ban`, `picks`, `turn`, `final`), `tick` lanza y `run` pide (también el botón, `askDraftCoach`); canal `draftCoach` |
| `localclaude.js` | `LocalClaude.find`, `ask` (`claude -p --safe-mode ...`) |
| `patchnotes.js` | `PatchNotes.get`, `NotesParser` (HTML a secciones, entradas y cambios), `parseChange`, `verdictOf`, `forYou` |
| `report.js` | Reportes de Ajustes al webhook de Discord: `preview` (lo que se adjunta), `send` (validación, espera de 60 s, `log.txt` como archivo); URL en `report-webhook.txt` (fuera del repositorio); `watchInstall` (aviso de instalación una vez por versión, `installs-webhook.txt`, `config.lastRunVersion`) |
| `config.js` | `Config.get`/`set`/`save` e `importOldConfig` (de lol-auto-accept) |
| `log.js`, `util.js` | `log`; `mapLimit`, `pct`, `ROLE_*`, `RIFT_QUEUES`, `laneToRole` |

## Interfaz: `src/renderer/`
| Archivo | Qué contiene |
|---|---|
| `index.html`, `app.js` | `App`: navegación, cambio automático de vista según la fase (`PHASE_NAMES`) y barra de actualización (`paintUpdate`), `easterEggs` (sonido al bloquear Tryndamere, `sounds/`), `rickroll` (vídeo de `media/`), `whatsNew`/`WHATS_NEW` (novedades de una sola vez tras actualizar, `config.seenVersion`) |
| `util.js` | `html` (plantilla con escape), `setHtml` (no toca el DOM si no hay cambios), `hydrate` (`data-vars`), `fmt`, `Dd`, `icon`, `objIcon`, nombres de rangos y roles |
| `ui.js` | `Tip`, `Theme`, `Seg`, `Expand`, `ChampPicker`, gráficas SVG (`lineChart`, con `bands` para colorear por rango; `diffChart`, `ring`, `deathMap`, `compareBar`) y estados vacío y cargando |
| `xmas.js`, `xmas.css` | Decoración de Navidad (`config.xmas`) hasta `Xmas.END` |
| `views/home.js` | Inicio: perfil, LP (`renderLp`, periodos `LP_RANGES`, colores `TIER_BANDS`) y Cliente (invitaciones, elegir cola y posiciones en `lobbyBlock`, buscar). «Próxima selección» en grande: `buildQuick` (controles), `renderNext` (retratos, modos `autoLock`/`banLock` y textos), `renderCounterBans` |
| `views/select.js` | Campeones: Mi selección y el explorador; `champButtons` (Fijar/Bloquear), `renderPool` (aviso de campeón fuera de tus principales), `buildPanel` (maestro-detalle de builds), `runesView`, `skillsView`, `itemLayout`, `contextBlock` |
| `views/history.js` | Historial y análisis post-partida con el coach (`miniMarkdown`) |
| `views/train.js` | Entrenar: foco, objetivos, tramos (`phasesCard`), medias, evolución (`trendCard`/`drawTrend`), campeones (`poolCard`), rutas, sesiones, plan con IA y tiempos del mapa. `routeMap`, `metricValue` y `goalText` (y `phaseTabs`, en `phasesBlock`) los usan también el Historial (`goalsBlock`, `clearBlock`, `objectivesBlock`) y la selección (`renderRoute`) |
| `views/patch.js` | Notas del parche: filtros, veredictos y «Tus campeones» |
| `views/settings.js` | Ajustes; tarjeta de reportes (`reportOpts`, `reportPreview`, `sendReport`); easter egg `devOptions` («Activar Características de Coach Remoto con IA» → `App.rickroll`) |
| `theme.css`, `app.css`, `views/*.css` | Estilos: tokens en `theme.css` y uno por vista |
| `overlay.html/.js/.css` | Overlay: `SKILL_BAR` (calibrado), avisos, franja de Tab (`renderTab`) y etiquetas del marcador (`renderScout`, `scoutInfo`, `SCOREBOARD` medido el 03/11) |
| `mock-api.js` | Datos de ejemplo sin Electron; F9 abre el simulador de fases |

## Otros
`docs/ui-contract.md`, `docs/design.md`, `docs/contexto-historico.md` (contexto largo antiguo), `README.md`, `package.json` (electron-builder/NSIS; `npm run export-mains`), `build/icon.png`, `scripts/check-ui.js` (`npm run check`: canales y acciones entre interfaz, `preload.js`, `companion.js` y simulador), `scripts/export-mains.js`, `scripts/mains-worker.js` (programa de fondo de mains; `otp.js`: `isWorker`, `heartbeat`, `workerAlive`, `writeFocus`/`readFocus`, `reloadChanged`, `complete`), `scripts/mains-worker-task.ps1` (instalar, quitar y estado en el inicio de Windows), `data/mains/` (datos de mains que lleva el instalador).

## Pestaña TFT
`src/tft` (proceso e interfaz), `test/tft.js`, `tools/tft`. Índice: `docs/tft-indice.md`; contexto: `docs/tft.md`. Se une a LoL Coach en `App.setMode` (`app.js`), el marco `#tftFrame` (`index.html`), `preload.js`, `tft.init` (`main.js`) y `Companion.isTft`.
