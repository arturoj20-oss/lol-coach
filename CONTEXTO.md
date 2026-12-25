# TFT Coach (rama `tft`)
Coach en directo para Teamfight Tactics. App independiente de LoL Coach (rama `main`): otro nombre, otra carpeta de datos (`%APPDATA%\TFT Coach`) y sin publicación en las releases de LoL Coach. No fusionar con `main`. No poner aquí claves, correos ni rutas personales.

## Decisiones del usuario
- 25/12/2026: quiere sugerencias de composiciones **en directo según sus fichas y su tienda**, sabiendo que las [normas de TFT](https://developer.riotgames.com/docs/tft) no lo permiten («an app cannot make suggestions based on the player's current game state»). La app lo avisa.
- Límites: solo se mira la imagen de la pantalla. Sin leer la memoria del juego, sin pulsar ni comprar, sin ocultarse, sin mirar a los rivales y sin clave de Riot.
- No publicar ni crear instalador hasta que lo pida.

## Cómo funciona (`src/main`)
- `live.js`: cada 0,7 s, con TFT en primer plano (`game.js`), captura la pantalla a 1280 px y la manda a `vision-worker.js`.
- `vision.js`: compara trozos de la pantalla con las ilustraciones de Data Dragon. `locate` busca una vez las cinco cartas (unos 4 s, en otro hilo) y guarda la geometría en `layout.json`; `read` lee los cinco huecos (unos 25 ms).
- `tracker.js`: una carta que desaparece con el resto igual es una compra; si vuelve, estaba tapada. Ventas, carrusel y orbes se corrigen pulsando en el overlay. Se vacía al terminar la partida (cambia `TFTEoGStats.json`) o con «Nueva partida».
- `vision.js` (`AugmentReader`): una de cada tres lecturas busca los tres aumentos que se ofrecen por su icono (unos 0,1 s). Los que comparten dibujo (diadema y corona, algunos con «+») salen juntos como «uno u otro».
- `advisor.js`: puntúa las composiciones por fichas que tienes, fuerza (puesto medio), cartas útiles en la tienda y objetos que puedes fabricar. Los componentes se marcan a mano en el overlay.
- `tiers.js`: tier lists de las páginas públicas de OP.GG (3 h de caché; si fallan, la última guardada). Aumentos: tier de OP.GG, sin porcentajes (norma de Riot). Objetos y campeones: tier propio por puesto medio, dentro de su tipo o su coste.
- `history.js`: guarda cada partida al terminar desde `TFTEoGStats.json` (el juego solo conserva la última). Tu jugador es el que más sale en los registros del juego. No se guardan nombres ni identificadores de nadie.
- `review.js` + `localclaude.js`: análisis de una partida terminada con el Claude Code del equipo, solo al pulsar el botón.
- `data.js`: campeones, objetos y rasgos (Data Dragon, es_ES) y composiciones (OP.GG, `tft_list_meta_decks`).

## Estado
- 25/12/2026, v0.1.0: probado con pantallas simuladas (18 de 18 tiendas localizadas, 875 de 875 cartas bien) y la app completa con una partida falsa. **Falta probarlo en una partida real**: no se sabe si la tienda del juego usa las mismas ilustraciones ni el título exacto de la ventana. Si no la encuentra, guarda hasta 5 capturas en `%APPDATA%\TFT Coach\capturas` para ajustarlo.
- El banco no se lee de la imagen (son modelos 3D): se deduce de las compras.

- 25/12/2026, v0.2.0: tier lists, aumentos en directo, componentes, historial y análisis con Claude. Aumentos en pantallas simuladas: 47 de 48 localizadas y sus 141 iconos bien, sin falsos en fondos. **El tamaño y el fondo reales de las cartas de aumento están sin confirmar.**

## Pendiente
- Nivel y oro: hay que leer números de la pantalla y hacen falta capturas de una partida real.
- Tier list de rasgos. Que los aumentos cambien la composición sugerida. Icono propio.

Probar: `npm start`. Lógica: `npm test`.
