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
- `advisor.js`: puntúa las composiciones por fichas que tienes, fuerza (puesto medio) y cartas útiles en la tienda.
- `data.js`: campeones, objetos y rasgos (Data Dragon, es_ES) y composiciones (OP.GG, `tft_list_meta_decks`).

## Estado
- 25/12/2026, v0.1.0: probado con pantallas simuladas (18 de 18 tiendas localizadas, 875 de 875 cartas bien) y la app completa con una partida falsa. **Falta probarlo en una partida real**: no se sabe si la tienda del juego usa las mismas ilustraciones ni el título exacto de la ventana. Si no la encuentra, guarda hasta 5 capturas en `%APPDATA%\TFT Coach\capturas` para ajustarlo.
- El banco no se lee de la imagen (son modelos 3D): se deduce de las compras.

## Pendiente
- Historial y coach con IA tras la partida: `%LOCALAPPDATA%\TFT\Saved\Logs\TFTEoGStats.json` trae la última partida (tablero, objetos y puesto), sin clave de Riot.
- Nivel, oro, aumentos y objetos en las sugerencias. Icono propio.

Probar: `npm start`. Lógica: `npm test`.
