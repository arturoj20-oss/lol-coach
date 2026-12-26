# Pestaña TFT
Coach en directo para Teamfight Tactics, dentro de LoL Coach (`src/tft`). Hasta la 0.5.0 fue una app aparte (rama `tft`); el usuario pidió integrarla el 26/12/2026. Sus datos siguen en `%APPDATA%\TFT Coach`. No poner aquí claves, correos ni rutas personales.

## Decisiones del usuario
- 25/12/2026: quiere sugerencias de composiciones **en directo según sus fichas y su tienda**, sabiendo que las [normas de TFT](https://developer.riotgames.com/docs/tft) no lo permiten («an app cannot make suggestions based on the player's current game state»). La app lo avisa.
- Límites: solo se mira la imagen de la pantalla. Sin leer la memoria del juego, sin pulsar ni comprar, sin ocultarse, sin mirar a los rivales y sin clave de Riot.
- 25/12/2026: no parar a esperar sus decisiones. Le interesa **por qué** juegan así los profesionales (qué deciden cada ronda), no solo qué composición. El overlay, cómodo y usable.
- 26/12/2026: quiere que la app se adapte a las fichas que salen, como la élite, y que aprenda de más partidas (valen las retransmisiones de Twitch).
- 26/12/2026: contar las copias que llevan los rivales (botón «disputada»): propuesto y **aparcado por ahora**. Leer sus tableros, no: [Riot](https://developer.riotgames.com/docs/tft) lo prohíbe expresamente.
- 26/12/2026: TFT va **apagado por defecto** (`config.tft`), con aviso y casilla en Ajustes › General, porque LoL Coach lo usan más personas. Publicar solo cuando el usuario lo haya probado en una partida real.
- No publicar ni crear instalador hasta que lo pida.

## Cómo funciona (`src/tft/main`)
- `index.js`: no carga nada hasta que se abre la pestaña TFT, hay una sala de TFT o el juego está delante (`start`). La interfaz es un marco dentro de la ventana de LoL Coach; canales `tft:*`.
- `live.js`: cada 0,5 s, con TFT en primer plano (`game.js`), captura la pantalla a 1280 px y la manda a `vision-worker.js`.
- `vision.js`: compara trozos de la pantalla con las ilustraciones de Data Dragon. `locate` busca una vez las cinco cartas (unos 4 s, en otro hilo; antes prueba los dos sitios habituales, `KNOWN`) y guarda la geometría en `layout.json`; `read` lee los cinco huecos (unos 25 ms).
- `tracker.js`: una carta que desaparece con el resto igual es una compra; si vuelve, estaba tapada. Ventas, carrusel y orbes se corrigen pulsando en el overlay. Se vacía al terminar la partida (cambia `TFTEoGStats.json`) o con «Nueva partida».
- `vision.js` (`AugmentReader`): una de cada tres lecturas busca los tres aumentos que se ofrecen por su icono (unos 0,1 s). Los que comparten dibujo (diadema y corona, algunos con «+») salen juntos como «uno u otro».
- `advisor.js`: puntúa las composiciones por fichas que tienes, fuerza (puesto medio), cartas útiles en la tienda y objetos que puedes fabricar. Tus fichas pesan más cuanto más oro llevas invertido. Los componentes se leen solos.
- `tiers.js`: tier lists de las páginas públicas de OP.GG (3 h de caché; si fallan, la última guardada). Aumentos: tier de OP.GG, sin porcentajes (norma de Riot). Objetos y campeones: tier propio por puesto medio, dentro de su tipo o su coste.
- `history.js`: guarda cada partida al terminar desde `TFTEoGStats.json` (el juego solo conserva la última). Tu jugador es el que más sale en los registros del juego. No se guardan nombres ni identificadores de nadie.
- `review.js` + `localclaude.js`: análisis de una partida terminada con el Claude Code del equipo, solo al pulsar el botón.
- `data.js`: campeones, objetos y rasgos (Data Dragon, es_ES) y composiciones (OP.GG, `tft_list_meta_decks`).

- `hud.js`: nivel, experiencia, oro, racha, tu vida, ronda y objetos sin equipar. No depende del idioma del juego. De la lista de jugadores solo lee la cifra grande, que es la tuya.
- Overlay: panel pequeño abajo a la derecha (hueco libre del juego) y marcas encima de las cartas de la tienda y de los aumentos, que dejan pasar los clics. Alt+C amplía, Alt+V oculta. Se puede fijar una composición.
- Lo aprendido de Challenger está en `%APPDATA%\TFT Coach\pro`: tableros finales y guías se renuevan solos cada pocos días, despacio y nunca en partida. `decisions.json` (decisiones por ronda sacadas de vídeos de YouTube con el mismo lector) se rehace a mano con `tools`. Sin nombres de jugadores. **Nada de esto va al repositorio.**
- Qué hacer con el oro lo decide `model.js` (bosque entrenado con `tools/decisions.js`); las reglas de `plan.js` ponen el motivo.
- `flex.js` adapta el camino a las fichas: probabilidad de acabar en cada composición, qué cartas de la tienda compraría la élite (marcas) y qué fichas decidirían el camino. Pesos en `pro/flex.json`, entrenados con `tools/flex.js`; sin ese archivo, valen las reglas de `advisor.js`.

## Estado
- 25/12/2026, v0.1.0: probado con pantallas simuladas (18 de 18 tiendas localizadas, 875 de 875 cartas bien) y la app completa con una partida falsa. **Falta probarlo en una partida real**: no se sabe si la tienda del juego usa las mismas ilustraciones ni el título exacto de la ventana. Si no la encuentra, guarda hasta 5 capturas en `%APPDATA%\TFT Coach\capturas` para ajustarlo.
- El banco no se lee de la imagen (son modelos 3D): se deduce de las compras.

- 25/12/2026, v0.2.0: tier lists, aumentos en directo, componentes, historial y análisis con Claude. Aumentos en pantallas simuladas: 47 de 48 localizadas y sus 141 iconos bien, sin falsos en fondos. **El tamaño y el fondo reales de las cartas de aumento están sin confirmar.**

- 25/12/2026, v0.3.0: marcador, consejo de oro con su motivo, rasgos, base de Challenger (unos 5.300 tableros, 40 guías y las decisiones de 22 partidas grabadas) y overlay nuevo. Probado con partidas grabadas completas, en inglés y coreano, pasadas por la app real.
- 25/12/2026, v0.4.0: el usuario pidió llegar al 80 % de certeza ampliando la base. **Medido con la app entera y cada partida apartada de la base** (491 rondas): 69 % de acierto en qué hacer con el oro (antes 57 %; el 69 % que se dio con la v0.3.0 dejaba fuera rondas). Por lo que hizo la élite: ahorrar 80 %, comprar experiencia 44 %, renovar 47 %. Cuando aconseja ahorrar «claro» (55 % de las rondas) acierta el 84 %. Decir siempre «ahorra» daría un 69 %.
- 26/12/2026, v0.5.0: leídas unas 60 h de retransmisiones públicas de Twitch de cuatro jugadores de primer nivel, al vuelo y sin guardar vídeo. Base: 121 partidas y 2.880 rondas. **Medido con grabaciones no vistas**: qué hacer con el oro, 75 % (decir siempre «ahorra», 67 %); consejos «claros», 67 % de las rondas y aciertan el 85 %. La estimación anterior de que más partidas no ayudaban era equivocada.
- Composición final, primera / entre las tres: 36 / 50 % en la fase 3, 55 / 75 % en 4-1 a 4-3, 73 / 91 % en 4-5 a 4-7, 83 / 96 % en 5-1 a 5-3. La final se deduce de las fichas compradas. El porcentaje que enseña el panel es fiable: con 60-80 % acierta el 79 %, con más de 80 % el 95 %.
- Cartas marcadas: la élite compra el 47 % (antes 29 %).
- Corregidos dos fallos de lectura: «x/36» leído como nivel 3, y las primeras compras de una partida nueva apuntadas a la anterior.
- Composición con la que acabaron, entre las tres sugeridas: 5 de 18 en 3-2, 9 de 19 en 4-2 y 16 de 18 en 5-1 (la primera, 14 de 18). El panel avisa de que es orientativa hasta entonces.
- YouTube cortó las consultas (límite de peticiones y «demuestra que no eres un robot»): no saltárselo ni usar las cookies del usuario. Si se piden más vídeos, de uno en uno y despacio.

- 26/12/2026, **primera partida real del usuario**: la tienda, los aumentos en español y el título de la ventana (`TFT`) se leen bien. Dos quejas, arregladas sin confirmar en partida:
  - Las fichas se vaciaban a mitad: el juego también escribe `TFTEoGStats.json` durante la partida. Ahora solo cuenta si te has quedado sin vida o eres el último en pie (`summary` en `history.js`).
  - La composición sugerida bailaba. Medido en 125 grabaciones: 18 cambios por partida; ahora unos 4, con el mismo acierto (3 puntos menos como mucho). La tienda ya no influye en el camino y otra composición tiene que ser el doble de probable (`SWITCH` en `advisor.js`).
  - Las marcas de compra contradecían «ahorra» (en el 27-35 % de las tiendas). Ahora solo se marca lo que cabe sin perder interés o sin quedarse sin la experiencia (`afford`), y el panel lo dice. Con camino decidido no se marcan comodines dudosos. A cambio, se marcan menos cartas de las que compra la élite, que a veces sí baja un tramo de interés.
- 26/12/2026, **barra de objetos** (petición del usuario): los 10 componentes arriba a la izquierda; al pulsar uno, los 10 objetos que se hacen con él, con tier, los que ya puedes fabricar y para qué ficha de tu composición. Se arrastra y se quita con una casilla de la pestaña TFT.
- 26/12/2026, tras la 1.3.0 (publicado en la v1.3.1): en el overlay se perdían clics si se repintaba entre apretar y soltar el ratón (barra de objetos, pestañas, aumentos). Ahora actúa al apretar (`PRESS`), y la barra también se abre dejando el ratón encima. Los aumentos que OP.GG no lista salen como «Sin tier». La detección del aumento elegido acierta en torno al 74 % (252 de 340 ofertas grabadas): si falla, se marca a mano en el panel.
- 26/12/2026, segunda partida real (1.3.0, puesto 5; **arreglos publicados en la v1.3.1**):
  - Historial: al empezar, el juego escribe el archivo con puesto -1 y se guardaba como terminada. Ahora se ignora; esa partida se recupera al abrir la versión nueva.
  - Aumentos: el lector exigía reconocer los tres y no leyó la ronda 2-1 (causa probable, sin captura). Ahora recuerda dónde salen (`offer.json`) y le basta con dos.
  - Aumento elegido: se marcaron 6 de 3. Ahora, uno por ronda y solo de los tres últimos ofrecidos. Los que comparten icono se separan por el nivel (plata, oro, prismático) de los otros dos.
  - 11 aumentos con otro id en OP.GG salían sin tier (Paquete de setas II, Caja misteriosa...): se unen por icono o nombre en `tiers.link`.
  - **Diario** (aprobado por el usuario): casilla `journal`, apagada por defecto. Escribe en `diario\AAAA-MM-DD.txt` lo leído y lo aconsejado, con `*` en las cartas marcadas; guarda 14 días.
- 26/12/2026, tercera partida real (1.3.1, **puesto 1**), analizada con el diario. Bien: 3 cambios de composición, los tres aumentos elegidos detectados e historial guardado. Arreglado después (publicado en la v1.3.2):
  - Las ventas no se restaban (25 fichas distintas al final; 10 en el tablero). Ahora se deducen por el oro que entra (`Tracker.sold`), sin tocar las de tu composición ni bajar de tu nivel, y nunca hay más de las que caben (`fit`). Repitiendo el diario: de 15 de más a 2, y falta una (Locke).
  - El cartel de «Vender» se leía como dos Braum en la tienda (`selling`).
  - El oro perdía a veces la primera cifra (79 → 7): se aguanta el anterior hasta un minuto (`LOST`).
  - «Espera y ahorra» con 60 o más de oro: la élite lo gasta en torno al 70 % de las veces (36 grabaciones) y se queda en unos 50. Ahora mandan las reglas (`IDLE`), y a nivel 10 desde 5-5 se aconseja renovar.

## Pendiente
- Confirmar en otra partida real los dos arreglos de arriba.
- En las fases 2 y 3 la composición sigue sin poder saberse: el panel dice «Sigue abierto».
- Más partidas en `decisions.json` y rehacerlo en cada parche.
- El banco no se ve: las fichas vendidas hay que quitarlas a mano.

Lógica: `npm test`.
