# DOTA 2 CAREER SIMULATOR — V1

Simulador de carrera profesional ambientado en el ecosistema competitivo de Dota 2.
Creas a un aspirante de 16 años y lo llevas hasta su retirada: entrenas, compites,
recibes ofertas, cambias de equipo, ganas y pierdes, y al final descubres qué legado
dejaste. **Ninguna trayectoria está garantizada.**

No es una web de estadísticas ni un clon de otro juego. El núcleo es:

> crear jugador → desarrollar carrera → decidir → competir → progresar → recibir
> ofertas → cambiar de equipo → ganar o perder → construir una trayectoria →
> retirarse → descubrir el legado.

---

## Cómo jugar

**Opción 1 — sin nada instalado:** abre `dist/index.html` (o el `index.html` de la
raíz) con doble clic. El juego no usa build, ni dependencias, ni servidor. Los dos son
copias byte a byte de `cursor-merge/latest-cursor2.html`; el de la raíz es el que
publica GitHub Pages (ver `ARCHITECTURE.md`).

**Opción 2 — servido por HTTP** (útil si tu navegador restringe `localStorage` en `file://`):

```bash
powershell -ExecutionPolicy Bypass -File tools\serve.ps1
```

Y abre `http://localhost:8765/`.

La partida se guarda sola en `localStorage` después de cada acción.

---

## Cómo funciona la simulación

### Azar controlado, no arbitrario
Nunca hay «azar puro → resultado». El generador solo produce números; las
probabilidades las fija el contexto: habilidad, potencial, edad, forma,
equipo, sinergia, rival, moral, decisiones, reputación y oportunidad. Un equipo
inferior siempre puede ganar un mapa (la probabilidad está acotada entre 10% y 90%),
pero el superior tiene ventaja real.

### Determinismo y semilla
Cada carrera genera una semilla propia. El generador **no guarda estado interno**: cada
valor se deriva de `(semilla, cursor)`, y el cursor se persiste con la partida después
de cada acción. Consecuencia: recargar la página reproduce exactamente lo que ya pasó,
y **no se puede refrescar para volver a tirar los dados**. Verificado: restaurar un
guardado y volver a avanzar produce una temporada byte a byte idéntica.

### Potencial oculto y realización
Al crear al jugador se sortea un potencial interno (distribución sesgada hacia abajo:
la mayoría no tiene techo de Tier 1) que **nunca se muestra**. El usuario solo recibe
opiniones de scouting con ruido, y ese ruido se reduce según avanza la carrera.

Además, el potencial es solo un máximo teórico: un factor oculto de **realización**
decide cuánto de ese techo llega a materializarse, modulado por moral, mentalidad y
calidad del entorno. Tener potencial generacional no garantiza nada, y un breakout
puede elevar el techo por encima de lo previsto.

### Desarrollo
No existe «+1 por temporada». El crecimiento de cada atributo nace de la distancia al
techo, la ventana de edad, el rendimiento, el entrenamiento elegido, la moral, el nivel
de los compañeros, el volumen de mapas y el azar. De ahí salen crecimientos rápidos,
estancamientos, breakouts, malas temporadas, regresiones, primes y declives. Las manos
(mecánicas, hero pool) se van antes que la cabeza (game sense, liderazgo, teamplay).

### Estadísticas por posición
Las cinco posiciones generan **líneas estadísticas distintas** y se evalúan con
**criterios distintos**. Un Hard Support puede firmar una temporada excepcional con 3
kills por mapa; un Carry con muchas kills, mal farm y muchas muertes, no. Los pesos
del rating (`ratingSpec`) nunca se muestran al usuario.

La valoración general tampoco es una media: cada rol pondera los ocho atributos de
forma diferente (`weights`).

### Integridad de datos
Se guardan **sumas por mapa** y los promedios se calculan al vuelo, de modo que
victorias + derrotas siempre cuadran con los mapas jugados. Si el jugador cambia de
posición a lo largo de su carrera, cada estadística se promedia solo sobre los mapas en
los que existía. Las estadísticas históricas nunca se sobrescriben y los cambios de
equipo a mitad de temporada conservan el total anual con su desglose por etapa.

### Progresión y dificultad
Los Tier 1/2/3 son **niveles internos del juego**, no una clasificación oficial. El
catálogo son los 35 equipos del ranking DLTV (`TEAM_SNAPSHOT.asOf === '2026-11-23'`,
con fuente); ratings, plantillas y la evolución de tiers los genera el juego. Cada
equipo guarda `tierHistory[año]` (aditivo, no altera la simulación).

Parámetros que gobiernan la progresión (comentario junto a `VALUE_BANDS`):
- `rollPotential`: el que más decide llegar a T1 (fija el techo). Ajuste del 23 nov 2026:
  umbrales 0,32/0,64/0,86/0,965 → 0,30/0,58/0,80/0,95; el 80 % sigue sin techo de T1
  (antes 86 %) y el 20 % saca potencial ≥ 85 (antes 14 %).
- `VALUE_BANDS`: valor mínimo por tier (T1 52-78, T2 38-63, T3 20-45).
- `eliteGate`: T1 de élite exige value ≥ 70 y forma ≥ 55, o reputación ≥ 82 y forma ≥ 48.
- `generateOffers`: interés T1 ×0,18 con < 2 años pro y value < 65; ×1,55 con ≥ 2 años pro.
- `ensureSafetyOffers`: red de seguridad en Tier 3 tras 2-3 temporadas sin equipo.
- `evolveWorld`: ascenso si calidad > media del tier +7 (p 0,52), descenso si < media −9
  (p 0,42); disolución anual con riesgo base 0,05 (con el catálogo lleno el club se
  refunda en su tier actual, ver `world.dissolutions`).

**Jugadores NPC** (`DCS.engine.world.npcModel`): además de rol, edad, id y rating, cada
rival tiene los ocho atributos y un potencial **simulados** (`simulated: true`, no son
datos reales). Se derivan de forma determinista de id + rol + edad + rating, sin tocar
el azar de la partida; `roleRating(attrs, rol)` (la misma evaluación que el `overall` del
protagonista) reproduce el rating ±2. Siguen al rating cada año y las partidas antiguas
se migran al cargar. `node tools/npc-test.js`. Talentos y scouting: DCS-09.

**Prensa y entrevistas** (MEDIA-01, `DCS.engine.media`, pestaña Bandeja → Prensa): las
noticias salen solo de hechos ya cerrados (torneos registrados, debuts, traspasos del
mundo en tu club, récords, rivalidades por eliminaciones repetidas y polémicas de
eventos ya resueltos). Cada hecho tiene una clave única, así que no se repite ni se
contradice, y el titular varía sin repetir el último de su tipo. No usa el azar.
Hay tres medidas distintas: **reconocimiento competitivo** (derivado de los
resultados, no se guarda), **popularidad** (afición) y **reputación profesional**
(`player.reputation`), más la **presión**. Las entrevistas (máx. 3 al año, una abierta
y caducan al cambiar de año) ofrecen tono humilde, seguro o provocador. Cambian la
reputación, la popularidad, la presión y la moral (con presión ≥ 70 desgastan), la
confianza de un compañero y la tensión con un rival. Sin respuestas, la carrera se
simula igual que antes. `MD.audit(state)` valida la narrativa. `node tools/media-test.js`.

**Rivalidades** (RIVAL-01, en el mismo `DCS.engine.media`): el historial directo con cada
organización (series, finales, eliminaciones y rachas) se deriva del histórico de
torneos, así que persiste toda la carrera y siempre cuadra con lo jugado. La rivalidad
emerge de los hechos acumulados (eliminación 2 puntos, final 2, serie 0,25, tensión de
entrevistas 1: «Rivalidad» desde 4 y «Clásico» desde 8, con al menos 2 series). Del
mismo recorrido salen los momentos: revancha (ganas a quien te eliminó), superación
(ganas tras 3+ derrotas seguidas), dominio (3 y 5 victorias seguidas) y reencuentro con
un club anterior. Las rivalidades personales nacen del registro de compañeros
(`media.mates`): reencuentro con un excompañero, duelo a partir de 3 cruces y fichaje de
un excompañero por una organización rival. Todo llega como noticia y entrevista (el tono
provocador aviva la tensión con la organización o el excompañero). Topes: tensión 5 y
presión por rivalidades 12 al año. No cambia la simulación de partidos. El bloque
«Próximo rival» del torneo muestra el historial directo, la revancha pendiente y los
excompañeros. Los hechos anteriores a RIVAL-01 se registran sin titular. `node tools/rival-test.js`.

**Estado mental** (MIND-01, `DCS.engine.mind`, tarjeta en Perfil): la motivación es la moral
y la fatiga es la del plan de entrenamiento, que ahora suma 1,5 por torneo de calendario y
se reduce a la mitad en pretemporada. Se añaden **confianza** y **estrés** (0-100), sin
azar, que se mueven por:
- **cada serie:** rachas, sorpresas y escenario grande;
- **cada torneo cerrado:** resultado frente a lo esperado para el tier, presión de prensa
  por encima de 50 y carga de calendario;
- **conflictos de vestuario o club ya resueltos**;
- **la pretemporada:** vuelta gradual a la base, más rápida con un plan con descanso.

La resiliencia de la personalidad y la mentalidad escalan lo que duele (×0,6-1,4).
Contra las espirales: con la confianza baja, perder resta menos; la confianza tiene un
suelo de 15; los resilientes reaccionan a la 4.ª derrota seguida, y en pretemporada la
moral hundida (< 45) recupera parte.

Efectos: el nivel efectivo cambia entre -1,5 (estrés) y +1,0 (confianza, que además gana
cada vez menos cerca de 95) y nada en la base (confianza 50, estrés ≤ 55); con un estrés
≥ 75, cada torneo resta 2 de moral. El premio es menor que el castigo a propósito: con un
+1,5 simétrico, una carrera dominante de `baseline-test` se disparaba hasta 53 títulos y
8 TI (espiral positiva). Decisión de carga: «Desconectar
unos días», una vez por temporada en competición con estrés ≥ 50 o fatiga ≥ 35 (estrés
-15, fatiga -10, forma -3).

En partidas reales el efecto es suave: de -0,34 a +0,21 de nivel entre p5 y p95, con
mediana -0,08. La progresión (`progression-test`) se movió dentro de las guardas: T1 inicial
de 22/360 (6,1 %) a 28/360 (7,8 %), T2 de 45,3 % a 46,7 % y sin equipo de 26,9 % a 25,6 %,
porque las malas rachas ya no se hunden sin remedio. `baseline-test` pasa de títulos
mediana 1 / p90 2 / máx. 11 a 0 / 4 / 16, sin TI en ambos casos.
`node tools/mind-test.js`.

**Economía personal** (ECON-01, en `DCS.engine.finance`, pantalla Finanzas): todo movimiento
de la caja personal pasa por `post()`. Cada uno deja una línea con el saldo resultante y
suma a unos totales por año que no se borran. Se puede comprobar que caja = inicial +
ingresos − gastos (`finance.verify`). Los cobros con clave, como el patrocinio o las
rentas, no se aplican dos veces, y el salario y los premios siguen tomando solo la
diferencia con lo ya cobrado, así que recargar no duplica pagos.

Patrocinio y actividades comerciales: una vez al año, en la ventana del plan de
entrenamiento, llegan ofertas según tu atractivo (reputación, audiencia de prensa,
rendimiento y trayectoria), el tamaño del mercado de tu región y tu tier. Usan un azar
propio, sin tocar el deportivo. Hay tres tipos:
- **Patrocinio personal:** pide atractivo ≥ 10 y paga como mínimo 1.500 $. Cobras la mitad
  al firmar, el resto al cerrar la temporada solo si has jugado, más un bonus por título.
- **Streaming:** pide audiencia ≥ 25 y se cobra al cerrar la temporada.
- **Evento promocional:** se cobra al firmar.

Cada compromiso cuesta, por unidad de carga, un 1,5 % de entrenamiento, +2 de fatiga y
+1,5 de estrés, con un máximo de 3 unidades al año. Firmar no siempre sale a cuenta:
alguna carrera progresa menos y cobra peores contratos. En la medición, lo comercial
llega como mucho al 23 % de los ingresos.

El dinero personal nunca toca la caja del club del modo manager (`mgrCareer.finance`).
`node tools/econ-test.js`.

**Legado y salón de la fama** (LEGACY-01, `DCS.engine.retirement`, pantalla Legado): cada
temporada guarda ahora los atributos y la experiencia al cerrar el año (`attrsEnd`,
`expEnd`). Así la evolución separa la **mecánica** (mech, pool, que dependen de las manos)
de la **táctica** (sense, team, adapt, lead, de la cabeza) y de la **experiencia**, que
nunca baja. Medición en 24 carreras completas: la mecánica llega a su pico a los 25,3 años
de media y cae 29 puntos al retirarse; la táctica, a los 27,6 y cae 8.

La retirada deja una **historia personalizada**, hecha solo de datos reales: debut, mejor
época, gran título o mejor resultado, gran rival, héroe de firma, envejecimiento y
despedida. También deja las mejores actuaciones, los héroes de firma, los récords
personales, las rivalidades y un **mérito** transparente: la suma, con topes, de títulos
de prestigio, TI, otros títulos, temporadas en Tier 1, mejor temporada, longevidad y
reputación.

**Salón de la fama:** entra quien tiene un mérito de 45 o más **y** es Superestrella,
Leyenda o Candidato a GOAT. Se guarda aparte de la partida (`dcs.hof.v1`): empezar otra
carrera no lo borra, cada carrera retirada aparece una sola vez y se ordena por mérito.
No todos son leyendas: en 24 carreras normales no entra nadie, y con la firma forzada en
Tier 1 entran 6 de 10. `node tools/hall-test.js`.

**Plan de entrenamiento** (FIX-04, `DCS.engine.progression`): la rutina semanal del
año (ranked, scrims, mecánica, repeticiones, héroes, rivales, colectivo, descanso) se
elige entre temporadas y persiste. Seis planes; cada hora cuesta energía, rinde con
rendimientos decrecientes y lo que excede la capacidad se acumula como fatiga entre
años. Los efectos salen por las palancas existentes (desarrollo vía `trainingMod`,
foco por atributo —más en los flojos—, forma, moral y sinergia —más si al equipo le
falta—; preparar rivales rinde más con más torneos) y se guardan medidos en
`history[].training`. «Equilibrado» es neutro, así que el balance por defecto no
cambia. `trainingMod` ya no se pone a 0 en pretemporada: se consume en el desarrollo
del año. `node tools/training-test.js`.

**Medición actual** (7 dic 2026, `node tools/progression-test.js`, determinista). Las
cifras antiguas de este apartado (T1 16,7 %, 33 % sin equipo, TI en 4 carreras) eran
de un motor anterior y ya no se reproducen.

Muestra *inicial*: 120 carreras `PROG-0..119` (región, rol y arquetipo rotando), el
jugador acepta siempre la oferta mejor pagada, nunca espera en el mercado de agentes
libres y nunca acepta retirarse (las 120 duran 22 temporadas).

| Métrica | Resultado | IC 95 % |
|---|---|---|
| Llega a Tier 2 o mejor | 76/120 (63,3 %) | 54,4-71,4 |
| Llega a Tier 1 | 10/120 (8,3 %) | 4,6-14,7 |
| Temporadas hasta el primer T1 (las 10) | p10 5 · mediana 9 · p90 16 · máx 19 | — |
| Temporadas sin equipo (sin mapas) | 673/2640 (25,5 %) | 23,9-27,2 |
| Carreras sin títulos | 80/120 (66,7 %) | 57,8-74,5 |
| Títulos por carrera | p10 0 · mediana 0 · p90 4 · máx 8 | — |
| Carreras con algún TI | 1/120 (máx 1) | 0,1-4,6 |

Muestras forzadas (20 carreras `PROG-0..19` firmadas el primer año, miden retención):
en Tier 2 → T2 20/20, T1 0/20, sin equipo 85/440 (19,3 %); en Tier 1 → T1 19/20,
sin equipo 75/440 (17 %), títulos mediana 2 / p90 9 / máx 59, TI en 1/20 (máx 8).
`tools/baseline-test.js` es otra muestra (20 carreras `AUDIT-i`, todas weu/mid/
mechanical): títulos mediana 1 / p90 3 / máx 4 y 0 TI; no se compara con esta.

Qué hace fallar el test (exit 1): invariantes de guardado/`tierHistory`/`teamId` y
**guardas** de regresión puestas fuera del IC actual (T1 inicial 5-25 %, T2 inicial
≥ 45 %, sin equipo < 35 %, forzada en T2 ≥ 90 % T2, forzada en T1 ≥ 80 % T1). Los
**objetivos de diseño** solo se informan y hoy están **fuera**: T1 inicial 10-25 %
(8,3 %), carreras sin títulos < 50 % (66,7 %), TI en ≥ 2 carreras (1). Su recalibración
es DCS-18: no se ajustan fórmulas aquí para no regalar títulos antes del nuevo motor.

Corregido en FIX-03: el año del debut (y cualquiera en que se firma en pretemporada)
se guardaba con `teamId` vacío y contaba como «sin equipo»; el equipo no aparecía en
Carrera → Equipos. Afectaba a 56 de las 2640 temporadas medidas. Las partidas
existentes se reparan al cargar con el equipo de la última etapa con mapas.

---

## Modo Manager — temporada

La temporada del manager (MGR-05) reutiliza el motor de Player Career, sin una ruta paralela:

- **Calendario**: `tournaments.planSeason` con el circuito (`DCS.data.CIRCUIT`) del tier del
  club, con Rng propio (`seed|MGR05|plan`). Una clasificatoria perdida bloquea el resto de
  etapas de su objetivo (`gid`), igual que en Player Career.
- **Torneos**: cada evento es un cuadro real (`buildField` + el club, sembrado con
  `rankOrder`) jugado en `rkPlayBracket`. El club juega con su alineación y, si hay plan
  MGR-04, con sus mods y su contra-plan rival. Sin plan, el cuadro es idéntico al de la IA.
- **Premios y ranking**: `awardRanking`, con la misma clave que un torneo jugado en vivo. El
  premio entra en la caja una sola vez por edición y `rankSeasonClose` no vuelve a puntuar
  lo jugado.
- **Salarios**: se pagan en cuatro periodos a lo largo del calendario. Si no hay caja, no se
  bloquea nada: queda un atraso y el cierre liquida lo pendiente, aunque la caja quede en
  negativo.
- **Cierre**: rollover de plantilla (renueva si el salario cabe en el techo; si no, sustituye;
  salen los retirados y los suplentes con contrato caducado) y después `evolveWorld`
  (ranking, ascensos/descensos, mercado IA). El club del manager nunca se disuelve.
- **Objetivos**: el de la junta (`team.expectation`) y la nómina (sin atrasos ni caja
  negativa). Se evalúan en el resumen, que también guarda el récord, el ranking de inicio a
  fin, el balance y el tier de→a; el historial conserva 20 temporadas.

**Veredicto del playtest** (`node tools/manager-playtest.js 2 8`, 3 estrategias × 4
organizaciones × 2 semillas × 8 temporadas, invariantes OK):

- **T1 funciona y el plan importa**: en weu-T1 (PT-0), con plan, 14 títulos frente a 8 en
  pasivo, series 274-65 frente a 222-78 y caja final 8,4 M frente a 3,2 M. Objetivos al
  81-100 %.
- **T2/T3 no se sostienen**: acaban en el puesto 35 del ranking y con caja negativa (de
  -25 k a -845 k; la ficticia T3 pasa 6-7 de 8 temporadas en negativo, con un 6-13 % de
  objetivos). Hay dos causas: solo puntúan las ediciones que juegan, y el único ingreso son
  los premios, frente a una nómina de 400-700 k en 8 temporadas (los premios suman 4-112 k). Fichar (estrategia
  investor) mejora la pWin pero hunde más la caja.
- **¿Merece ampliación?** Sí, pero antes hace falta un ticket de economía y ranking de
  T2/T3: ingresos base o patrocinio por tier, y puntos por las ediciones que el club no
  juega (o más eventos). Sin academia, instalaciones, staff ni modo propietario.

---

## Interfaz

Oscura, competitiva, con identidad propia. La regla es que **el color signifique
algo**: no hay tonos decorativos.

- **Tiers**: Tier 1 ámbar, Tier 2 azul, Tier 3 acero. Se reconocen sin leer.
- **Posiciones**: cada una tiene su color (pos 1 ámbar, pos 2 oro, pos 3 turquesa,
  pos 4 azul, pos 5 violeta), así que sabes de qué rol habla una tabla de un vistazo.
- **Rendimiento**: el rating usa seis bandas con relleno propio (élite dorado, gran
  temporada ámbar, buena turquesa, correcta azul, gris discreta, mala roja).
- **Resultados**: victorias en verde, derrotas en rojo, premios y títulos en oro.

### Qué se puede tocar

| Interacción | Dónde |
|---|---|
| Desplegar un torneo y ver **serie a serie** con las fichas W/L de cada mapa | Temporada, Equipo, Carrera |
| **Mapa de la carrera**: rating y valoración año a año, franja de tier, estrellas en los TI; cada año es pulsable | Carrera › Trayectoria |
| **Barras contra el baremo del rol**: dónde caen tus números entre un jugador flojo y uno de élite en tu posición | Cierre de temporada, Perfil, Temporada |
| **Anillo de rating** y desglose de desarrollo con el cambio de cada atributo | Cierre de temporada |
| Pestañas por pantalla (Atributos / Evolución / Estadísticas, Resumen / Estadísticas / Torneos, Trayectoria / Totales / Equipos) | Perfil, Temporada, Carrera |
| **Barra espaciadora** para avanzar, teclas **1-7** para saltar de pantalla, **1/2** para elegir en una decisión | Toda la app |
| Indicador de fase de la temporada siempre visible, y marcadores clave en la cabecera | Barra inferior y superior |

Los números suben al aparecer y los resultados se revelan en cascada; ganar un título
de prestigio o The International lanza una celebración a pantalla completa. Todo
respeta `prefers-reduced-motion`, y el valor final se escribe en el HTML antes de
animar: si el navegador pausa las animaciones, el dato sigue siendo correcto.

---

## Arquitectura

Sin build, sin dependencias, sin framework. Todo el juego —motor, datos, interfaz,
estilos e i18n— vive en un único archivo autocontenido, `dist/index.html`, con más de
40 bloques `<script>` colgando de un único namespace `DCS`. Se edita en
`cursor-merge/latest-cursor2.html` y se publica copiándolo tal cual a `dist/index.html`
(sin build). El detalle completo, qué archivos son legacy y por qué, está en
`ARCHITECTURE.md` — léelo antes de tocar código.

Reglas que sigue el código:

- La UI **nunca** toca el motor: pasa siempre por `DCS.game`.
- Los datos no contienen lógica de simulación; el motor no contiene HTML.
- El estado completo de una partida es serializable a JSON.

### Preparado para ampliar (sin implementar en V1)

Equipos y jugadores reales, héroes y hero pool real, draft, parches, base de datos,
usuarios, rankings, logros, sharing, multijugador y narrativa por IA. La separación de
capas está pensada para eso: por ejemplo, sustituir el dataset de mundo por uno real no
obliga a tocar el motor.

---

## Catálogo de equipos

El mundo tiene **solo 35 equipos**: los del ranking DLTV del **23/11/2026**
(<https://dltv.org/ranking>), sin equipos ficticios. Nombres, logos y orden inicial vienen
de DLTV; la nota local de países y regiones está en
`logos/DLTV_Top35_2026-11-23/DLTV_Top35_paises_regiones_2026-11-23.md`. Los logos son
propiedad de sus titulares y se usan sin fines comerciales. Ratings, tiers y plantillas
los genera el juego (Tier 1 puestos 1-16, Tier 2 17-26, Tier 3 27-35; el rating sigue
el orden del ranking dentro de la banda de cada tier del catálogo anterior, T1 1519-1059,
T2 1074-1015 y T3 1046-1000, para conservar la escala de fuerza) y no reflejan jugadores ni datos actuales.

Cada equipo de `DCS.data.TEAMS` guarda:

- `country`: país de la organización (código ISO) o `null` si es internacional o sin país único.
- `displayRegion`: texto de la región tal como aparece en la nota (p. ej. «Europa»).
- `competitiveRegion`: región competitiva real o `null` si no está confirmada.
- `region`: región de **simulación**, la que usa el motor (circuito, clasificatorios).
- `regionStatus`: `confirmed`, `provisional` o `unconfirmed`.

Pendientes de confirmar: DO KONCA, CyberHero e Inner Circle son `provisional`.
Froglings, PlayTime y Astra Invicta son europeos sin subregión confirmada
(`competitiveRegion: null`, `unconfirmed`); por **decisión de simulación** usan `weu`,
así juegan los abiertos y el circuito WEU y no quedan sin clasificatorio.

Regiones con pocos equipos: Norteamérica tiene 1 (GamerLegion) y Sudamérica 2 (Amaru
Gaming, Pibbles Corp). Sus torneos completan el campo con equipos reales de otras
regiones; nunca se inventan rivales.

Logos: se sirven directamente desde `logos/DLTV_Top35_2026-11-23/logos/` (archivo
`<rank 2 dígitos>-<nombre>`), sin copias ni base64 de equipos; si falta un logo se pintan
las iniciales. Para itch.io, sube esa carpeta (con la misma ruta) junto al `index.html`.

Cómo actualizar el catálogo: sustituye la carpeta `logos/DLTV_Top35_2026-11-23/` y edita
la lista `TEAMS` del bloque DATA / TEAMS de `cursor-merge/latest-cursor2.html`; actualiza
también la nota de la fuente y `DCS.data.TEAM_SNAPSHOT`.

Partidas guardadas (`migrateCatalogDltv`, idempotente): los equipos que siguen reciben
nombre, región, logo y datos del catálogo conservando roster, contratos y `tierHistory`;
los retirados salen del mundo sin convertirse en otro equipo; si el jugador estaba en uno,
pasa a agente libre con su progreso, dinero, historia y trofeos, y su torneo en curso se
descarta; las ofertas de retirados se eliminan. Historial, palmarés y ranking guardan los
nombres pasados (sin el id, se muestran las iniciales).

---

## Tests

Antes de publicar: `node tools/finance-test.js`, `node tools/trophy-test.js`,
`node tools/tournament-test.js` y `node tools/teams-test.js`. Los tres cargan `dist/index.html` (el artefacto real,
vía `tools/load-dist.js`) y simulan cientos de carreras completas comprobando
contabilidad, sala de trofeos e invariantes del motor de torneos. `tools/balance.html`
es un test de balance más antiguo que corre sobre `src/`, congelado desde el 31 de
agosto: sus cifras ya no describen el juego publicado (ver `ARCHITECTURE.md`).

Resultado de la última pasada de balance sobre `src/` (600 carreras, histórico):

| Desenlace | % |
|---|---|
| Candidato a GOAT | 0,8 |
| Leyenda de Dota | 5,7 |
| Superestrella | 5,0 |
| Campeón | 4,7 |
| Estrella internacional | 3,3 |
| Veterano respetado | 11,2 |
| Journeyman | 11,7 |
| Profesional regional | 18,5 |
| Jugador de Tier 3 | 25,5 |
| Carrera corta / Promesa que nunca explotó | 13,7 |

Otros indicadores: 21,3% llega alguna vez a Tier 1 · 13,2% disputa The International ·
**0,8% lo gana** · 6,3% alcanza un rating de 90+ · edad media de retirada 32,9 ·
0 problemas de integridad de datos.

Es decir: la banda alta es el 20% de las carreras, la media el 41% y la baja el 39%.
Una carrera extraordinaria se siente especial porque no ocurre casi nunca.

### Informe de balance (BAL-01, paso A: diagnóstico)

`node tools/balance-report.js [--quick] [--seeds N] [--seasons N] [--only career|strategies|manager] [--out f.json]`
e `--compare a.json b.json`. Informativo y fuera de `qa.sh`. Determinista (semillas `BAL-i` y
`MGR-i`; dos ejecuciones dan el mismo JSON salvo `msTotal`). Para medir otro build:
`DCS_DIST=<ruta a index.html>` (p. ej. `git show 65e3522:dist/index.html`). Lo que un build
no tenga sale como «n/d». Cada cifra lleva n e IC95 (Wilson en tasas; media ± 1,96·sd/√n).
`--compare` marca una métrica como concluyente solo si los IC95 no se solapan.

**Umbrales** (constantes en el script): DOMINANTE = mejora con IC95 sin solapar frente a la
base emparejada (misma semilla), favorable en ≥ 60 % de los roles y sin empeorar otra métrica
con IC95 sin solapar. SIN IMPACTO = |delta| por debajo del semiancho del IC95 de la base en
todas las métricas y ningún delta emparejado con IC95 que excluya 0 (si alguno lo excluye:
EFECTO PEQUEÑO). EXTREMO = p90/mediana > 5 o máximo > 40 títulos, overall 98 o 15 M.

Perfil completo (80 carreras × 16 temporadas como máximo, política de progression-test: oferta
mejor pagada, sin retirarse, plan por defecto; 307 s; `--quick` = 40 × 12, unos 180 s):

| Métrica | Valor (IC95, n) |
|---|---|
| Llega a T2 / T1 | 48,8 % (38,1-59,5) / 7,5 % (3,5-15,4), n=80 |
| Años hasta T1 | mediana 10, p10 6, p90 16 (n=6) |
| Series ganadas | 32,2 % (31,4-33,1), n=12 256 |
| Temporadas sin equipo | 28,8 % (26,4-31,4), n=1 280 |
| T1 por rol | pos4 y pos5 12,5 %, carry y mid 6,3 %, offlane 0 % (n=16 cada uno; IC solapados) |
| T1 por potencial (tercios) | bajo 3,7 % (0,7-18,3), medio 3,3 %, alto 17,4 % (7-37,1) |
| Mecánica frente a táctica | 27-29 años: 60,2 / 64,4; 30-32: 56,3 / 64,3 |
| Salario NPC año 1 → 15 | T1 ×1,21, T2 ×1,45, T3 ×1,05; premios T2 ×0,83, T3 ×0,57 |
| Movilidad anual | T1 baja 1,7 %; T2 sube 1,5 % / baja 3,5 %; T3 sube 1,9 % |
| Dominio | el campeón más ganador se lleva el 11,6 % de los títulos; el top 5, el 46,5 % |
| Remontadas | gana tras perder el mapa 1: 9,6 % (n=6 003); pierde tras ganarlo: 29,6 % (n=3 538) |
| Draft, talentos | n/d (la simulación automática no los registra / el motor no los expone) |

El 10-25 % de T1 es una referencia, no un objetivo: con n=80 el IC (3,5-15,4) no permite
afirmar que esté fuera, y se lee por perfiles. Que ninguna carrera de la muestra gane algo
no lo hace imposible: hay que mirar el IC.

Estrategias (misma semilla, n=80): ninguna es DOMINANTE. `hands`, `grind` y `recovery` bajan
el overall máximo unos 2 puntos frente a `balanced` (delta emparejado con IC95 que excluye 0);
`collective` suma +0,9 títulos (IC 0,3-1,5). Elegir la oferta de mayor tier es SIN IMPACTO
(0/80 semillas cambian: la mejor pagada ya es la de mayor tier); quedarse en el tier actual
cuesta el T1 (−7,5 puntos, IC −13,3 a −1,7). Desconectar (MIND) es SIN IMPACTO (20/80
semillas cambian). Firmar todos los acuerdos (ECON): sin efecto concluyente en las
ganancias (+49,8 k, IC95 −8,6 a +108 k, n=80). EXTREMO: `competition` deja una carrera con overall 99.

Manager (3 semillas × 12 temporadas, n=36 temporadas por celda): reproduce el veredicto de
MGR-05. weu-T2 acaba con caja de −0,64 a −1,06 M y en negativo el 67-81 % de las temporadas;
la T3 ficticia, −0,68 a −0,73 M y en negativo el 92 %; ambas terminan 34-35.º. weu-T1 nunca
entra en negativo (caja final 5,5-8,2 M). Plantillas válidas en todas las temporadas.

65e3522 (antes de MIND-01) → HEAD, `--quick`: 0 métricas concluyentes de 218 (38 n/d: lo
que no existía antes). Con n=40 los cambios de MIND/ECON/LEGACY no se distinguen del ruido.

Límites: carreras cortadas en 16 temporadas (no ven el final de carrera); el mundo de cada
carrera es independiente; `rk.titles` guarda 20 títulos por equipo (se cuenta año a año);
las series de una carrera no son independientes, así que el IC de series ganadas es optimista.

#### Paso B: decisión

En este ciclo no se cambian parámetros: ningún hallazgo cumple a la vez «evidencia
concluyente» y «dirección de ajuste inequívoca sin dificultad artificial». Hallazgos (perfil
completo, n=80 carreras salvo que se indique) y la acción propuesta, cada una como ticket aparte:

1. **hands/grind/recovery frente a balanced**: overall máximo −2,1 [−3,2, −1,0], −2,1
   [−3,3, −0,9] y −2,0 [−3,2, −0,7] (delta emparejado); hands además −40 k de ganancias [−77 k,
   −3 k]. Esa métrica no capta su compromiso de fatiga y moral. → BAL-02: entrenamiento
   multi-perfil con `--seeds 200` y métricas de fatiga y moral.
2. **collective**: +0,875 títulos [0,28, 1,47], en el límite con n=80. → dentro de BAL-02.
3. **Manager T2/T3**: en negativo el 66,7-80,6 % (T2) y el 91,7 % (T3 ficticio) de las
   temporadas, caja final de −0,64 a −1,06 M, ranking final 34,3-35 (n=36 temporadas por
   celda). Es estructural: faltan ingresos base, no un parámetro. → BAL-03: ingresos base del
   manager T2/T3.
4. **Ofertas sin tensión entre salario y tier**: elegir la de mayor tier no cambia ninguna de
   las 80 semillas (la mejor pagada ya es la de mayor tier); quedarse en el tier actual cuesta
   T1 −7,5 puntos [−13,3, −1,7] y −47,8 k de ganancias. SIN IMPACTO por diseño. → ticket de
   mercado: ofertas con tensión entre salario y tier.
5. **Desconectar (MIND)**: SIN IMPACTO, cambian 20 de 80 semillas y todos los deltas quedan
   dentro del ruido. Por diseño; sin acción.
6. **Deflación de premios**: en 15 años, premios T3 ×0,57 y T2 ×0,83, mientras el salario NPC
   de T2 sube ×1,45 (n=80 mundos). → ticket aparte: localizar el origen y revisarlo.
7. **rankEnd del manager T1**: acaba 19,3-25.º de media con 15,7-18 títulos (n=3 semillas).
   → verificar la semántica de rankEnd antes de usarla como métrica.
8. **EXTREMO**: el plan competition deja una carrera con overall 99 (umbral 98). → dentro de
   BAL-02.
9. **Perfiles a vigilar (IC solapados, no concluyentes)**: leader 0/15 en T1, offlane 0/16,
   weu 0/14; potencial alto 17,4 % [7-37,1] frente a bajo 3,7 % [0,7-18,3]. → medir con
   `--seeds 200` antes de tocar nada.

65e3522 → HEAD da 0 concluyentes con n=40 (`--quick`), mientras que progression-test, con
n=360, sí ve el T1 inicial pasar del 6,1 % (antes de MIND-01) al 7,8 %. Para comparar versiones
hace falta `--seeds 300` o más. El 10-25 % de T1 de los TARGETS sigue siendo una referencia,
no un objetivo. Que una muestra tenga 0 TI ganados se lee con su IC, no como imposibilidad.

---

## Validaciones comprobadas

- Victorias + derrotas = mapas jugados, en temporada, etapa y carrera.
- No hay estadísticas negativas ni ratings fuera de 0-100.
- El histórico anual no se sobrescribe y se puede abrir cualquier año.
- Los cambios de equipo conservan las estadísticas y muestran el desglose.
- No se puede jugar después de los 38: la carrera termina obligatoriamente.
- Retirarse cierra la carrera; avanzar después no hace nada.
- Guardar y cargar mantiene semilla, cursor, mundo, historial y estado.
- Refrescar no permite rerollear: mismo guardado ⇒ misma temporada.
- Cada posición genera estadísticas propias y se evalúa con criterios propios.
- Las ofertas se corresponden con el nivel real del jugador; Tier 1 no es accesible al
  empezar; ganar The International es excepcional.
- Una mala carrera sigue siendo jugable hasta el final.
- El desglose serie a serie cuadra siempre con los totales del torneo: número de
  series, mapas ganados y perdidos y longitud de cada resultado (comprobado sobre
  todos los torneos de 600 carreras).
- No se puede cerrar el año dejando ofertas sin responder.
- Un equipo con más derrotas que victorias en la fase de grupos nunca pasa a
  playoffs, sea cual sea el formato del torneo (comprobado sobre 120 carreras y
  más de 5.500 registros de torneo en `tools/tournament-test.js`).
