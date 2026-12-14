# Sistema de diseño · Dota 2 Career Sim

**Base:** dirección aprobada en `direction-approved.md` (D1 sistema · D3 ceremonial · D2 pliego).
**Estado:** definición. Todavía no aplicado al juego.
**Principio rector:** este documento **extiende** el sistema existente, no lo sustituye. Los tokens
y componentes que ya funcionan conservan su nombre para no tocar 325 clases CSS sin necesidad.

---

## 0. Reglas de higiene (leer antes de escribir una línea de CSS)

1. **No se crean componentes nuevos si existe uno reutilizable.** La librería es `DCS.ui.c`
   (31 helpers). Antes de escribir HTML a mano, comprobar si hay helper.
2. **Ningún color, tamaño, espacio, radio o duración se escribe a pelo.** Solo tokens.
   Hoy hay 87 hex sueltos, 283 `rgba()`, 104 `border-radius` (25 con token) y 44 `box-shadow`
   (6 con token). Todo eso migra a tokens.
3. **Una familia de clases por concepto.** Prohibido `X-card` nuevo: es `.card` + modificador.
4. **El registro ceremonial (D3) y el pliego (D2) no son temas nuevos**: son *overrides* acotados
   sobre los mismos tokens. Ver §6.
5. Si una regla nueva contradice este documento, se cambia el documento primero.

---

## 1. TIPOGRAFÍA

Tres familias, papeles fijos. No se añade una cuarta.

| Token | Valor | Uso |
|---|---|---|
| `--font-display` | `"Saira Condensed", "Arial Narrow", sans-serif` | Títulos y cifras dominantes |
| `--sans` *(ya existe)* | `"Segoe UI", Inter, system-ui, …` | Cuerpo e interfaz |
| `--mono` *(ya existe)* | `ui-monospace, "Cascadia Mono", Consolas, …` | Toda cifra comparable |

### Escala — 7 papeles, 7 tokens, ni uno más

| Papel pedido | Token | Tamaño | Peso | Familia | Reglas |
|---|---|---|---|---|---|
| **Números importantes** | `--fz-display` | 64px | 700 | display | Máximo **uno por pantalla**. `line-height:.9`, `letter-spacing:-.02em` |
| **Títulos principales** | `--fz-h1` | 34px | 700 | display | Uno por pantalla. Mayúsculas permitidas |
| **Títulos secundarios** | `--fz-h2` | 22px | 600 | display | Cabecera de sección o de panel |
| **Estadísticas** | `--fz-stat` | 20px | 500 | mono | Cifra dentro de tabla, tile o KPI |
| **Cuerpo** | `--fz-body` | 16px | 400 | sans | `line-height:1.5`, medida ≤ 70ch |
| **Textos secundarios** | `--fz-sm` | 14px | 400 | sans | Color `--text-2`. Celdas, subtítulos, notas |
| **Etiquetas** | `--fz-label` | 12px | 600 | sans | **Suelo absoluto.** Tracking `.06em`. Único sitio donde se permiten versalitas |

Escalones auxiliares (no son papeles nuevos, son variantes del mismo):
`--fz-figure: 34px` (segunda cifra en importancia) · `--fz-h3: 17px` (título dentro de panel).

**Interlineado:** `--lh-tight:1.1` (display/h1) · `--lh-snug:1.3` (h2/h3) · `--lh-body:1.5` ·
`--lh-relaxed:1.65` (párrafos largos).

### Prohibiciones tipográficas

- **Nada por debajo de 12px.** Hoy hay 36 reglas en mayúsculas a ≤11px (mínimo 9,5px con `.35em`).
- **Mayúsculas + tracking solo en `--fz-label`.** Ni en títulos de sección, ni en subtítulos,
  ni en botones del registro diario.
- **Nunca la display para cifras comparables**: rating, MMR, dinero y marcadores van en `--mono`
  con `font-variant-numeric: tabular-nums` (ya global, se conserva).
- Salto de jerarquía mínimo: título principal ≥ 2× cuerpo.

---

## 2. ESPACIADO

Rejilla de **4px**. Hoy hay 39 valores distintos y 316 usos fuera de rejilla.

| Token | px | Uso típico |
|---|---|---|
| `--sp-1` | 4 | Separación intra-elemento (icono↔texto) |
| `--sp-2` | 8 | Gap corto, padding de chip |
| `--sp-3` | 12 | Padding de celda, gap de lista |
| `--sp-4` | 16 | Padding de panel compacto, gap de rejilla |
| `--sp-5` | 24 | Padding de panel, separación entre bloques |
| `--sp-6` | 32 | Separación entre secciones |
| `--sp-7` | 48 | Aire de cabecera de pantalla |
| `--sp-8` | 64 | Respiración del registro ceremonial |
| `--sp-9` | 96 | Solo ceremonial |

### Aplicación

- **Paddings:** `--pad-panel: var(--sp-5)` · `--pad-panel-sm: var(--sp-4)` ·
  `--pad-cell: var(--sp-3)` · `--pad-control: 0 var(--sp-5)`.
- **Gaps:** `--gap-tight: var(--sp-2)` · `--gap: var(--sp-3)` · `--gap-block: var(--sp-5)` ·
  `--gap-section: var(--sp-6)`.
- **Márgenes:** solo verticales y solo entre bloques (`--gap-block` / `--gap-section`).
  Prohibido el margen lateral suelto: la posición la da la rejilla del contenedor.
- **Alturas de elemento:**
  `--h-control: 40px` (botón, input, select) · `--h-control-sm: 32px` (chip, botón pequeño) ·
  `--h-row: 44px` (fila pulsable — suelo táctil) · `--h-topbar: 56px` · `--h-nav-mobile: 60px`.

### Radios y filetes

| Token | Valor | Nota |
|---|---|---|
| `--radius-s` | **2px** | Controles, chips, badges *(hoy 7px)* |
| `--radius` | **4px** | Paneles y tarjetas *(hoy 12px)* |
| `--bw` | 1px | Filete estándar |
| `--bw-state` | 3px | Filete izquierdo que **codifica estado**, nunca decora |

Rectángulos por sistema: bajar el radio es el cambio más barato y el que más aleja del look
«dashboard SaaS». **Sombras: eliminadas** en el registro diario; la profundidad la da el filete
y el escalón de fondo (`--bg` → `--panel` → `--panel-2` → `--panel-3`).

---

## 3. COLOR — roles, no valores

Se conservan los tokens actuales y se añaden **alias semánticos** para que ningún componente
vuelva a referenciar un color por su nombre físico.

| Alias nuevo | Apunta a | Significado |
|---|---|---|
| `--accent` | `--ember` | Acción primaria. Uno por pantalla |
| `--win` | `--teal` | Victoria / positivo |
| `--loss` | `--red` | Derrota / negativo |
| `--warn` | **nuevo `#F0A92E`** | Aviso. **Hoy no existe** |
| `--info` | `--blue` | Informativo / neutro |
| `--prize` | `--gold` | Títulos, dinero ganado, premios |
| `--focus-ring` | `--ember` | Anillo de foco |
| `--faction-warm` | **activar `--radiant`** | Eje cálido |
| `--faction-cold` | **activar `--dire`** | Eje frío |

`--radiant` y `--dire` están declarados y usados **0 veces**: se activan como eje de temperatura
(enfrentamientos, comparativas, lados de un partido). Tiers y posiciones se mantienen intactos.

---

## 4. COMPONENTES

Para cada uno: **qué hay hoy → regla del sistema**.

### Cards → `c.card()` · `.card`
Hoy: `.card` con `card-accent`, `card-head`, `card-sub`, `card-body`, `card-foot`, `delay`.
Regla: se conserva la API. Cambia el envoltorio: `--radius`, sin sombra, filete 1px.
Modificadores: `.card--flat` (sin filete, para anidar), `.card--state` (filete izquierdo 3px).
**Prohibido**: crear `.ach-card`, `.wealth-card`, `.invest-card`. Son `.card` + modificador.

### Botones → `c.btn(label, action, {variant,size,block,disabled,key})`
Hoy: variantes `primary`, `ghost`, `danger`, tamaño `lg`, soporte `disabled` y `kbd`.
Regla: se conserva la API tal cual. Tres variantes canónicas:
`primary` (lleno, `--accent`, **uno por pantalla**) · `ghost` (filete) · `quiet` (enlace subrayado,
para acciones postergables). `danger` se mantiene solo para destructivo real.
Altura `--h-control`; `--radius-s`; sin mayúsculas en registro diario.

### Tabs → `c.tabs(items, active, action)` · `.tabs .tab.active`
Hoy: funciona y ya se usa en 4 pantallas.
Regla: se conserva. El activo se marca con `box-shadow: inset 0 -2px 0 var(--accent)`, no con
relleno. Scroll horizontal en móvil con degradado de borde (ver §7).

### Badges → `c.badge(text, tone)` · `c.tierBadge` · `c.levelBadge` · `c.posChip` · `c.ratingChip`
Hoy: cinco helpers de chip conviviendo, con tres convenciones de clase distintas.
Regla: se conservan los cinco (cada uno codifica un dato distinto) pero **unifican tono**:
`badge-<tono>` con el vocabulario de §5. Altura `--h-control-sm`, `--fz-label`, `--radius-s`.

### Inputs → **sin sistema hoy** (estilos sueltos en `.id-field`, `#f-nat-search`)
Regla: crear `.field` (contenedor), `.field-label` (`--fz-label`), `.field-input`.
Altura `--h-control`, fondo `--panel-2`, filete 1px, foco con anillo. Un solo estilo para
`input`, `select` y `textarea`.

### Modales → `.modal` + `.modal-bg`
Hoy: existe, con `modal-kicker/head/body` y elección por teclado 1·2·3.
Regla: se conserva. `transform-origin: center` (es modal, no popover), entrada
`scale(.97)→1` + opacidad en `--dur`. Fondo con `backdrop-filter: blur(10px)`.

### Tooltips → **no existen**
Regla: `.tip` sobre `data-tip`. Aparece a 400ms; **si ya hay uno abierto, el siguiente es
instantáneo y sin animación**. `transform-origin` en el disparador. Máx. 32ch.
Nunca contiene información que no esté disponible de otra forma.

### Tablas → `c.table(headers, rows, opts)` · `.tbl` · `.table-wrap`
Hoy: **ya emite `data-label` por celda y ya colapsa a tarjetas en ≤768px.** Es el mejor
componente del proyecto.
Regla: se conserva entero. Se le añade: cabecera pegajosa en tablas largas, `.tbl td.num`
(mono + derecha) como clase canónica, y fila de estado con `--bw-state`.

### Barras de progreso → `c.bar(value,max,tone)` · `c.statBar()` · `c.attrRow()`
Hoy: tres barras distintas para tres cosas distintas (progreso simple, baremo del rol, atributo).
Regla: se conservan las tres, se unifican pista y relleno con tokens (`--panel-3` / `--accent`),
altura 6px, `--radius-s`.
**El «techo» del motivo no se dibuja como relleno**: es una marca vertical sobre la pista
(`statbar-mark` ya hace exactamente eso — se reutiliza).

### Rankings → hoy resuelto con `c.table` + `.mtow`/`.mc-*` (66 clases)
Regla: un solo componente `c.standings()` construido **sobre `c.table`**, con columnas fijas:
puesto · escudo+club · tier · métrica · delta. Nada de una segunda maquinaria de tabla.

### Estadísticas → `c.statGrid()`, `c.statBars()`, `c.tile()`, `c.kpi()`
Hoy: `tile` y `kpi` son casi lo mismo con dos convenciones de tono distintas.
Regla: **`kpi` = cifra de cabecera** (grande, `--fz-figure`), **`tile` = dato de rejilla**
(`--fz-stat`). Misma convención de tono en ambos. En móvil, rejilla mínima de **2 columnas**
(hoy `kpis` colapsa a 1 y produce 5 pantallas de scroll).

### Paneles de partido → `.match*` (9 clases) + `c.resultRow` + `c.seriesList`
Hoy: existen y funcionan; las fichas W/L por mapa son un acierto propio.
Regla: se conservan. Estructura canónica: cabecera (torneo · ronda · formato) → cuerpo
(local ▸ marcador ◂ visitante, con el eje cálido/frío por lado) → tira de mapas → detalle
desplegable. El marcador en `--fz-figure` mono.

### Paneles de torneo → `.tour*` (11 clases) + `c.prizeBreakdown` + `c.levelBadge`
Regla: se conservan. Estructura: banda de cabecera (nombre · edición · bote en `--prize`) →
camino por etapas con estado (`hecho` / `en curso` / `pendiente`) → resultados.
El bote siempre en mono; el nivel siempre con `c.levelBadge`.

---

## 5. ESTADOS

Vocabulario único. Un solo sufijo de tono para todos los componentes: `-<tono>`.

| Estado | Regla | Hoy |
|---|---|---|
| **hover** | Solo dentro de `@media (hover:hover) and (pointer:fine)`. Cambio de filete y +4 % de brillo. Sin desplazamiento salvo en tarjetas pulsables (`translateY(-1px)`) | 36 reglas, **0 gates** |
| **active** | `transform: scale(.985)` en `--dur-fast`. **Obligatorio en todo elemento pulsable** | **1 sola regla** en todo el proyecto |
| **selected** | Filete `--prize` + `box-shadow: inset 0 -2px 0` o `--bw-state` izquierdo. Nunca solo color de texto | `.sel` / `.active` / `.is-open`: 3 convenciones |
| **disabled** | `opacity:.45`, `cursor:default`, sin hover ni active, `aria-disabled` | Parcial (3 reglas) |
| **success** | `--win`. Texto o filete; nunca fondo saturado | `.good` |
| **warning** | `--warn`. **A crear** | **No existe** |
| **defeat** | `--loss`. Marcadores, rachas, resultados negativos | `.bad` |
| **victory** | `--win` para el resultado; `--prize` **solo si es título** | Mezclado hoy |
| *focus* | `--focus-ring` a 2px con offset de 2px. Nunca `outline:none` sin sustituto | 5 reglas `:focus-visible` |

Regla de oro: **victoria ≠ título**. Verde es ganar; oro es haber ganado algo que se guarda.

---

## 6. Registros ceremonial (D3) y pliego (D2)

No son temas. Son overrides acotados que **solo cambian estos tokens**:

**Ceremonial (D3)** — únicamente en los cinco contextos de `direction-approved.md` §2:
```
--bg: #07080A · --text: #F2EDE4 (hueso, no blanco puro)
--font-display: Anton · --fz-display: 132px · --sp escala ×1,5
+ un único foco radial descentrado por pantalla
```
Todo lo demás (tokens de color semántico, componentes, estados) es idéntico.

**Pliego (D2)** — únicamente contratos importantes:
```
--panel: #E8E1D0 · --text: #171310 · --line: #C8BFA8 · --radius: 0
```
Es una **inversión de superficie**, no una familia tipográfica nueva.

---

## 7. RESPONSIVE

De 9 breakpoints a **3**. Hoy la banda 640–768px encadena tres saltos de layout.

| Token | Ancho | Comportamiento |
|---|---|---|
| **desktop** | ≥ 1025px | Riel de navegación lateral fijo. Rejillas de 3–4 columnas. Tablas completas |
| **tablet** | 769–1024px | Navegación lateral colapsada a iconos+texto corto. Rejillas de 2 columnas. Tablas completas con scroll horizontal en `.table-wrap` |
| **móvil** | ≤ 768px | Navegación inferior con **degradado de borde y contador de secciones ocultas**. Tablas → tarjetas (`data-label`, **ya implementado**). Rejillas **mínimo 2 columnas** |

Reglas móviles no negociables (salen de la auditoría):
- La cabecera **no puede solapar**: hoy `.pos-chip` (x145–212) y `.lang-switch` (x171–304) chocan 41px.
- El cromo fijo **no supera el 25 %** del alto. Hoy es 31 % (barra 53 + nav 61 + acción 142 = 256px de 812).
- Ninguna pantalla de consulta diaria pasa de **2 alturas de viewport**. Hoy el Dashboard son 4.053px (5 pantallas).
- Objetivo táctil ≥ 44px (ya se cumple en la nav).

Los anchos antiguos (560 / 640 / 720 / 880 / 1100 / 1240) se reasignan a estos tres.

---

## 8. MOTION

| Token | Valor |
|---|---|
| `--dur-fast` | 140ms — pulsación, cambio de estado |
| `--dur` | 180ms — desplegables, tabs, tooltips |
| `--dur-slow` | 240ms — modales, paneles |
| `--ease-out` | `cubic-bezier(.23,1,.32,1)` — entradas y respuestas |
| `--ease-in-out` | `cubic-bezier(.77,0,.175,1)` — movimiento en pantalla |

Reglas: nunca `ease-in`. Nunca `transition: all` (hoy hay 3). Solo se animan `transform` y
`opacity`. **Sin animaciones de entrada en pantallas de uso diario** — hoy `.reveal` se aplica en
masa y es el patrón que más «generado» hace ver una interfaz. El momento orquestado se reserva
al registro ceremonial. `prefers-reduced-motion` cubre el 100 % (hoy: 3 bloques para 48
animaciones).

---

## 9. Checklist antes de dar por buena una pantalla

- [ ] Cero valores a pelo: color, tamaño, espacio, radio y duración vienen de tokens
- [ ] Una sola acción primaria y una sola cifra dominante
- [ ] Ninguna etiqueta por debajo de 12px; mayúsculas solo en `--fz-label`
- [ ] Todo pulsable tiene `:active`, `:focus-visible` y su hover con gate
- [ ] La tabla usa `c.table` (y por tanto ya funciona en móvil)
- [ ] En ≤768px: sin solapes, rejillas ≥2 columnas, ≤2 alturas de viewport
- [ ] Ningún componente nuevo que duplique uno existente

---

## Addendum · Piloto del Dashboard (validado el 3/9/2026)

Dos piezas que el piloto obligó a añadir al sistema. Ambas viven en el
componente, no en la pantalla, y ya están implementadas.

### Tarjeta plegable — `card({ collapsible })`

Progressive disclosure sobre el componente que ya existe: no hay un
contenedor nuevo. `collapsible` convierte `<section class="card">` en
`<details>` y su `<header class="card-head">` en `<summary>`.

- **Nada se elimina.** El contenido sigue en el DOM plegado; solo se
  difiere. Un `<details>` cerrado conserva sus 9 filas `kv` y sus 5 filas
  de roster: comprobado.
- **Criterio por defecto:** desplegada por encima de 768px, plegada por
  debajo. Lo decide el renderizador (`foldIsOpen`), no el CSS, para que
  el `<details>` conserve su semántica y su accesibilidad de teclado.
- **Memoria:** lo que el jugador abre se recuerda mientras dure la
  sesión (`foldState`, en la capa de vista). No entra en la partida ni se
  guarda. Al cruzar los 768px se reinicia (`resetFolds`), para que cada
  ancho recupere su criterio.
- **Señal:** `.fold-mark`, un galón dibujado con dos bordes de 1,5px.
  Gira 180° al abrir, 180ms `--ease-out`. Sin icono ni SVG decorativo.
- **Cuándo usarla:** secciones de consulta ocasional. **Nunca** en una
  tarjeta con llamada a la acción (la de agente libre se queda abierta),
  ni en la de estado, ni en el torneo en curso.
- `o.collapsible === true` deriva la clave del título; una cadena la fija.

### Modificadores de rejilla — `kpi--hero`, `kpi--wide`, `tile--wide`

La jerarquía se declara en el marcado, nunca se deduce de la posición.
`c.kpi()` y `c.tile()` aceptan una clase extra como 6.º argumento.

| Clase | Significado | Efecto en móvil |
|---|---|---|
| `kpi--hero` | El veredicto de la pantalla. Uno por rejilla. | `order:-1` + fila entera + `--fz-display` |
| `kpi--wide` | Cifra larga (dinero) que necesita ancho. | Fila entera |
| `tile--wide` | Ídem en la rejilla de tiles. | Fila entera |

**Prohibido** resolver la jerarquía o las celdas huérfanas con
`:nth-child()` / `:last-child`: se rompe en cuanto un dato es condicional.

---

## Addendum · Valores definitivos (UX-03, 9/12/2026)

Decisión del usuario: **consolidar los valores que el juego ya usaba**, no
adoptar los del tablero D1. Estos son los definitivos; `tools/qa.sh` falla si
reaparece un tamaño de letra literal de cuerpo.

**Escala de texto diario (6 pasos)** — todo `font-size` ≤ 22px va por token:

| Token | px | Uso |
|---|---|---|
| `--fz-label` (= `--fz-xs`) | 12 | Etiquetas, versalitas con tracking. **Suelo absoluto** |
| `--fz-meta` | 13 | Metadato, pie de dato, fila secundaria |
| `--fz-sm` | 14 | Texto secundario, celdas |
| `--fz-body` (= `--fz-h3`) | 16 | Cuerpo y título dentro de panel |
| `--fz-stat` | 20 | Cifra en tabla, tile o KPI |
| `--fz-h2` | 22 | Cabecera de sección |

Por encima de 22px solo los tokens de jerarquía ya existentes (`--fz-h1`,
`--fz-figure`, `--fz-3xl`, `--fz-4xl`, `--fz-display`, `--bx-*`) y los
`clamp()` de portada y registro ceremonial.

**Espaciado:** rejilla de 4px con `--sp-1…--sp-9` (4·8·12·16·24·32·48·64·96).
Los alias `--space-*` se eliminaron. `margin`/`padding`/`gap` en múltiplos
de 4; solo se admiten 1–2px como filete. Consolidación: 390 valores movidos
al múltiplo de 4 más cercano (empate → múltiplo de 8), de 408 usos fuera de
rejilla a 23 (filetes y `calc`).

**Color:** la paleta de `:root` es la definitiva (grafito `--bg…--panel-3`,
`--line`, `--text…--text-3`, acento único `--ember`, `--gold` solo para lo
ganado, tiers y posiciones). Los hex literales idénticos a un token se
sustituyeron por el token.

**Medido tras consolidar** (11 pantallas × 390/900/1440px, contra la versión
anterior): 0 desbordamientos horizontales, 0 textos recortados nuevos,
tamaño mínimo 12px, altura total de contenido +1,0 %.


---

## Addendum · UI-01 (13/12/2026)

Dirección: cliente esports cinematográfico — negro azulado, cobre/rojo/dorado,
metal sutil, paneles angulares. Sin tarjetas redondeadas, sin estética SaaS,
sin neón. **Extiende** lo anterior: ningún token UX-03 se renombra.

### Tipografía: comparativa y decisión

| Papel | Antes | Después | Por qué |
|---|---|---|---|
| Display (titulares, marcadores, nombres de equipo/torneo) | Saira Condensed vía Google Fonts (petición externa) | **Barlow Condensed 600/700** local | Ancho medio 0,757×Arial frente a 0,750 de Saira (medido en Chrome): el layout apenas se mueve. Más sobria y legible en mayúsculas largas. |
| Texto, UI y cifras | Segoe UI (solo Windows) + `--mono` de sistema | **Source Sans 3** variable (wght 200–900) con `tabular-nums` | Pesos reales en todo el rango (adiós a las falsas negritas 650/720/780 con Segoe estático); `tnum` verdadero verificado. Rajdhani descartada: sin cifras tabulares. |

- Máximo dos familias. `--mono` conserva el nombre y ahora es `var(--sans)`:
  las cifras se alinean por `font-variant-numeric: tabular-nums` (fijado en
  `html, body`, `.num`, `td.num`, `.kpi-v`…), no por una monoespaciada.
- Carga: `@font-face` locales en `fonts/` con `font-display: swap` y
  `unicode-range` latin; `<link rel="preload">` **solo** para Source Sans 3.
  Fallbacks métricos (`local()`) para que el swap no mueva el layout:
  - "Source Sans 3 Fallback" = Arial · size-adjust 91.92% · ascent 111% · descent 43.5% · line-gap 0%.
  - "Barlow Condensed Fallback" = Arial Narrow/Arial · size-adjust 92.37% · ascent 108.3% · descent 21.7% · line-gap 0%.
- Pesos: el CSS solo usa 400/500/600/700 (70 valores no estándar
  normalizados: ≤449→400, 450–549→500, 550–649→600, ≥650→700).
- Espécimen antes/después: `design-demos/typography-specimen.html`.

### Licencias

Ambas familias bajo **SIL Open Font License 1.1**; textos oficiales de
`google/fonts` en `fonts/OFL-SourceSans3.txt` (© 2010-2020 Adobe) y
`fonts/OFL-BarlowCondensed.txt` (© 2017 The Barlow Project Authors).
Origen y versión (fontsource 5.1.1, subset latin) en `fonts/README.md`.
`tools/qa.sh` (check «fuentes locales») falla si falta un woff2 referenciado,
si faltan las OFL o si reaparece `fonts.googleapis` en el monolito.

### Tokens nuevos (`:root`)

| Grupo | Tokens |
|---|---|
| Pesos | `--fw-regular` 400 · `--fw-medium` 500 · `--fw-semibold` 600 · `--fw-bold` 700 |
| Tamaños | `--fz-hero` clamp(28px, 2.4vw+12px, 48px) · `--fz-section` clamp(18px, 1vw+12px, 24px) · `--fz-nav` 14px |
| Tracking | `--track-label` .08em — solo etiquetas y tabs en mayúsculas |
| Cobre/metal | `--copper` #c9773f · `--copper-2` #8f4a24 · `--copper-text` #f2b58a · `--metal-edge` (gradiente del filete superior) · `--surface-ink` #07090d |
| Capas | `--z-base` 0 · `--z-raised` 1 · `--z-sticky` 30 (topbar ya lo usa) · `--z-overlay` 60 · `--z-modal` 70 · `--z-toast` 80 |
| Breakpoints (referencia, no usables en `@media`) | `--bp-mobile` 768px · `--bp-tablet` 1024px · `--bp-wide` 1600px |
| Forma | `--radius` 2px y `--radius-s` 2px (antes 12/7). Radios de paneles, tarjetas, botones, chips y modales → token. Se conservan 50%/999px y logos, banderas, retratos, iconos y barras. |
| Estados | Sin tokens nuevos: `--win`, `--loss`, `--prize`, `--warn`, `--info`, `--accent`. |

Jerarquía: `h1` en `--bx-display` 700 (lh 1.1); `.page-head h2` (título
de pantalla) con `--fz-h1`, cuyo suelo sube a 28px (`clamp(28px, 3vw, 32px)`);
`--fz-section` queda para cabeceras de sección; `.about-tagline` fija
`--sans` sin mayúsculas; `.tab`, `.tile-label`, `.kpi-k` y `.card-head h3` en
mayúsculas con `--track-label`; nav con `--fz-nav`; cuerpo lh 1.5.

### Componentes pedidos → helper/clase real

| Componente | Implementación real |
|---|---|
| GamePanel | `c.card` / `.card` (filete `--metal-edge` en `::before`, corte de esquina en `::after`; ninguno se usaba antes) |
| SectionHeader | `.card-head` / `.page-head` |
| StatIndicator | `c.kpi`, `c.tile`, `c.statBar` |
| CompetitiveBadge | `c.tierBadge`, `c.levelBadge`, `c.badge` |
| TeamIdentity | `c.teamMark` |
| HeroPortrait | `DCS.engine.heroes.portraitUrl(hero)` (CDN de Steam) + `DCS.engine.heroes.portraitFallback` (SVG de iniciales sin red); las vistas pintan el `<img>` en línea, no hay helper UI propio |
| GameButton | `c.btn` |
| NavigationTab | `c.tabs` / `.nav` |
| DataTable | `c.table` |
| Tooltip | `[data-tip]` (CSS-only: hover con `(hover:hover)` y `:focus-visible`, máx. 32ch, `--z-overlay`, respeta `prefers-reduced-motion`) |
| StatusBar | topbar HUD + `advanceBar` |
| Estado vacío | `c.empty` → `.empty` (hueco delimitado con borde discontinuo) |
| Carga | No aplica: el motor es síncrono |

### Librerías evaluadas

GSAP, ECharts, Three.js y Web Audio: **no**. CSS Grid/Flex, transiciones con
los tokens de motion y SVG inline cubren todo lo pedido sin dependencias ni
peso extra en un HTML que se publica tal cual.

### Baseline de capturas

`design-demos/ui01-baseline/` guarda las capturas de referencia
`before-*` / `after-*` a 1366 y 1920 px de ancho para comparar regresiones
visuales de este ticket.

## Addendum · UI-02 (13/12/2026)

**Navegación por grupos** (`NAV_GROUPS`; cada grupo navega a su primera vista, rutas sin cambios):

| Grupo | Vistas |
|---|---|
| Inicio / Home | dashboard |
| Perfil / Profile | profile, trophies |
| Equipo / Team | team |
| Competición / Competition | season, tournaments, ranking |
| Mercado / Market (badge ofertas) | offers |
| Carrera / Career | career, finances, legacy |

Grupo activo = el que contiene `app.view` (`aria-current="page"`). Si el grupo tiene ≥2 vistas,
segunda fila de subpestañas (mayúsculas, `--track-label`, subrayado `--copper`). Badge de torneo en vivo
en Competición. Atajos 1–0 y Espacio sin cambios.

**Cabecera única** `app.topbar(o)`: fila marca + chip de modo + identidad + HUD + idioma + año + acción
(«Menú principal», `go-home`) y debajo las filas de navegación. La usan `app.shell` (`data-mode="player"`)
y `S.mgrHub` (`data-mode="manager"`, sin HUD ni navegación, acción `mgr-home`). Fondo `--surface-ink`
translúcido, filete `--metal-edge`, `z-index: var(--z-sticky)`.

**Barra inferior** (`app.advanceOpen`): bandeja ✉ con no leídos en todas las ramas de `advanceBar`
(activa con `aria-current` en la vista inbox, que no marca grupo) + recordatorio de atajos solo ≥1025px.

**Breakpoints**: ≥1025 topbar de 2 filas + subpestañas, `.main` hasta 1680px centrado. 769–1024 igual con HUD
compacto (≤900 solo un ítem), sin club en la identidad. ≤768 los 6 grupos en una fila desplazable bajo la
cabecera (elegida frente a barra inferior para no competir con `.advance`), subpestañas desplazables a 44px,
menú principal como icono, bandeja como icono con badge, botones de avance en una fila. Sin barra lateral.
Dashboard ≥1100: «Estado competitivo» ocupa el ancho completo bajo escenario y acción.

---

## Addendum · UI-04 · Perfil profesional (14/12/2026)

Solo presentación: `S.profile` lee el estado y no cambia simulación, economía, progresión ni guardado.

**Pestañas** (ids antiguos conservados para `app.tab.profile`): `attrs` = Resumen · `evo` = Historial ·
`stats` = Estadísticas · `trophies` = Trofeos. Un id desconocido cae a Resumen.

**Cabecera** (`pfHero`): monograma angular con las dos primeras letras del nick (el estado no guarda avatar),
nick como único `h1`, nombre, edad, bandera y nacionalidad, posición, club + tier (o agente libre), capitán,
y cuatro cifras: ranking del club (`world.rankOf`), MMR con barra hasta el máximo, valoración y reputación.
Luz ambiental del tier del club y entrada de 240 ms (`pf-in`), anulada con `prefers-reduced-motion`.

**Radar** (`pfRadar`): los **ocho atributos reales** de `D.ATTRS`, en su orden y con sus etiquetas (Mecánicas,
Game sense, Hero pool, Consistencia, Mentalidad, Teamplay, Adaptación, Liderazgo). No se inventan ejes
(farmeo, agresividad…) que el motor no tiene. **Normalización absoluta**: radio = valor / 100, la misma
escala 0–100 que `c.attrRow`; no se reescala al máximo del jugador, así un perfil joven se ve pequeño y
crece con la carrera. Anillos en 25/50/75/100. Etiqueta = nombre + valor; `aria-label` con todos los
valores y la lista de barras al lado como alternativa textual. No se dibuja el techo (potencial oculto).

**Lateral de héroes** (`pfSide`): héroe protagonista con el mismo criterio que el dashboard (el más jugado del
rol; si no hay mapas, el primer preferido), top 5 del hero pool con dominio 0–100 y ★ firma, perfil de
especialización (`heroes.poolProfile`) y el selector de foco del entrenamiento (acción `hero-focus`
existente, solo con la ventana de plan abierta).

**Carrera**: temporadas, series y mapas G–P con win rate de mapas, títulos con TI ganados/jugados, equipos,
premios (y salarios); máximos históricos: MMR, mejor valoración, mejor rating de temporada (año) y
reputación máxima. **Historial**: tabla por temporada (año, equipo, series, títulos, rating de temporada,
MMR, valoración) + las tres curvas existentes. **Trofeos**: títulos de `trophies.list` con enlace a la sala.

Prueba: `node tools/profile-test.js` (nueva, avanzada, título inyectado en una copia, foco, ES/EN).
Capturas: `design-demos/ui04-baseline/`.

---

## Addendum · UI-05 · Historial competitivo (14/12/2026)

Nueva pestaña **Carrera › Historial** (`tab-career` = `history`); sin rutas nuevas. Solo lectura del estado.

**Granularidad real** (auditada sobre el estado): el motor guarda por **serie** `torneo.log[]` = fase, rival,
formato, marcador `w–l`, mapas (`"WLW"`), `mmrDelta` y `mmrAfter`; por **torneo** puesto, mapas G–P, rating y
premio; por **temporada** `acc`, rating, MMR y valoración final. **No hay héroe ni KDA por serie** (solo
agregados: `career.heroStats` por héroe y medias por temporada), así que la tabla no los muestra ni se puede
filtrar por héroe. Nada se inventa.

**Tabla** (`S.competitiveHistory`): temporada, torneo (nivel, fase, formato), equipo y rival con escudo
(`c.teamMark`), resultado en color **y** texto, mapas como fichas con tooltip `[data-tip]`, delta y MMR
resultante. Filas alternadas, filete de estado verde/rojo, hover con gate, cabecera pegajosa, scroll propio
(máx. 70vh), cabeceras ordenables (`hist-sort`, `aria-sort`) por fecha, torneo, rival, resultado y MMR.
≤768px colapsa a tarjetas (`data-label`). Sin paginación: una carrera completa son decenas o pocos
centenares de series.

**Filtros** (`hist-filter`, selects con `data-action`/`data-key`): temporada, equipo, torneo y resultado; las
opciones salen solo de valores presentes. El estado vive en `app.histView` (vista, no se guarda).
Resumen del filtro con **denominadores explícitos** (series y mapas G–P, % de N, MMR neto).

**Gráficos SVG** (sin librerías): MMR serie a serie (`ch().sparkline`, año solo en su primera serie),
comparación de temporadas cerradas (win rate de mapas y de series con `n/N`, rating y valoración),
distribución de héroes (top 8 por mapas de carrera, win rate y cuota en tooltip).

**Validación**: las filas suman exactamente `career.seriesPlayed/Won` y mapas `career.wins/losses`. En
pretemporada `season.tournaments` aún conserva los torneos del año cerrado: solo se toman los del año en
curso para no duplicar series. Guardados sin `log` muestran aviso y mantienen la comparación.

Prueba: `node tools/history-test.js`. Capturas: `design-demos/ui05-baseline/`.

---

## Addendum · UI-06 · Equipo, contratos y mercado (14/12/2026)

Solo presentación. Las acciones (`accept-offer`, `reject-offer`, `negotiate-ask`, `decline-offers`,
`wait-offers`) y la fachada (`acceptOfferAndMail`/`rejectOfferAndMail`) no cambian: un segundo envío sobre
una oferta que ya no existe vuelve sin efecto (comprobado en el test). Ninguna regla económica cambia.

**Equipo** (`S.team`): banda de identidad (reutiliza `.pf-hero` de UI-04) con escudo grande, nombre como `h1`,
bandera y región, tier, expectativa y seis cifras: ranking mundial (`world.rankOf`), prestigio
(reputación del club), calidad del roster, puntos, sinergia y recursos. **Colores de club**: el catálogo no
los guarda; la luz ambiental usa el color del tier, no se inventan.

**Plantilla**: una tarjeta por miembro en orden de posición 1→5 (`D.ROLE_LIST`): posición, nick, bandera
(`countryCode`), nombre, valoración, edad y contrato (salario · años) con su estado. **Estado del contrato**:
`contracts.yearsLeft` cuenta la temporada en curso cuando el contrato se firmó este año y, fuera del año de
firma, las que quedan tras la actual; por eso el año de firma se muestra aparte («Firmado esta temporada»),
0 = «Último año» y N = «N temporada(s) más tras esta». El potencial de los compañeros no se muestra (oculto).

**Tu contrato**: salario anual y mensual, duración y año de firma, % de premios, cláusula si existe,
expectativa, suplencia si aplica, bonus existentes y renovación: solo se anuncia si hay una oferta de
renovación real en `state.offers` (con botón al mercado).

**Mercado** (`offerCompareTable`, 2+ ofertas): club, región, tier, posición (aviso de cambio de rol), salario
anual y mensual, duración, **total = salario × años**, condiciones (renovación, titular/suplente, prueba,
cláusula, % de premios), reputación y expiración (`market.offerDaysLeft`, en rojo ≤7 días). Mejor salario
y mejor total en dorado. Cifras tabulares; scroll horizontal propio en pantallas estrechas.

Corrección: el catálogo ES traía `market.freeAgent` en inglés («Free Agent»).

Prueba: `node tools/team-market-test.js`. Capturas: `design-demos/ui06-baseline/`.

## UI-07 · Competición, temporada y legado

Reutiliza la banda `.pf-hero` (UI-04/06); catálogo `cp` (ES/EN); CSS `.cp-*`, `.ss-*`, `.lg-*`.

**Ranking** (`S.ranking`): banda con podio de los 3 primeros **de la vista activa** (mundial, región o
snapshot histórico `rkSnap`), cifras «Tu club» (#puesto y puntos, o sin equipo) y nº de equipos. La tabla
conserva movimiento, filtros, histórico y detalle; el club propio sigue destacado (`rk-me`). Solo lee
`world.rankingTable` (una llamada) y `rkSnap`.

**Temporada** (`S.season`): banda con series G–P, mapas G–P, winrate, torneos, títulos y mejor resultado
(de `acc`, `seriesWon/Lost` y `tournaments` guardados); fase (`game.phaseLabel`) solo si la temporada
mostrada es la del año en curso. Sustituye la tarjeta «Resumen» duplicada. Textos fijos en español → `cp`.

**Torneos** (vista en espera): en pretemporada `state.season` aún es el año cerrado; sus torneos ya no
cuentan como «jugados» de la temporada nueva y se listan como «Temporada N cerrada». El calendario usa el
año del plan (`season.year`) en su insignia y en la fila del TI.

**Brackets**: el motor solo guarda el camino del jugador (`live.log`, rivales por ronda), no los cruces
del resto; no se dibuja un bracket completo. La vista en vivo mantiene el «Camino al título» existente.

**Legado**: con la carrera en curso ya no está vacío: banda «Legado en construcción» (años pro, títulos,
TI, premios, patrimonio `finance.snapshot`, reputación redondeada, equipos, MMR máximo), gráfica de
carrera, vitrina/récords (`legacyAchievementsSection`) y enlaces a Trayectoria y Sala de trofeos. El legado
final conserva su estructura con todos los textos traducidos.

Prueba: `node tools/competition-test.js`. Capturas: `design-demos/ui07-baseline/`.

## UI-08 · Game feel, audio y QA visual

**Audio** (`DCS.ui.sfx`): tonos sintetizados con Web Audio (oscilador + envolvente < 250 ms), sin archivos
ni sonidos de Valve. Apagado por defecto; botón de icono en la topbar (`data-action="sfx-cycle"`) que
recorre apagado → bajo → alto, con `aria-label`/`aria-pressed` ES/EN. Preferencia de UI en
localStorage `dcs.sfx` (no es el guardado). El AudioContext nace dentro de una acción del usuario.
Ganchos solo en manejadores: toque en botones, ok/err en avisos con tono, ok al firmar contrato,
victoria/derrota al cerrar una serie y trofeo en la capa de campeón; sin doble sonido.

**Correcciones de regresiones del rediseño**
- Barra de avance en móvil: los botones se reparten según su contenido en una sola fila
  (`flex: 1 1 auto`, `nowrap`; guion solo como red de seguridad). A 360 px «Iniciar pretemporada» se salía.
- Atajo del botón de avance traducido (EN «space»).
- Topbar con nicks largos: la derecha ya no se parte en dos líneas (el HUD quedaba fuera de la fila a
  1366 px); encoge la identidad, que tiene elipsis. A ≤480 px se oculta el año y a ≤360 px el texto ES/EN
  (las banderas conservan su `aria-label`).

**Auditoría (sin cambios necesarios)**: barrido automático de todas las vistas y pestañas a 390, 768, 1366,
1920 y 2560 px en ES/EN con nick y club largos (sin scroll horizontal, elementos fuera de pantalla, texto
recortado ni topbar fuera de fila). `prefers-reduced-motion` ya lo cubre una regla global. CLS 0, primer
pintado ≈184 ms, pintado por vista ≤14 ms, heap ≈6 MB. El HTML pesa 1,55 MB (imágenes inline: 86 KB);
partirlo cambiaría la arquitectura de archivo único. Los 404 de logos solo ocurren sirviendo `dist/`.

Prueba: `node tools/sfx-test.js`. Capturas: `design-demos/ui08-baseline/`.
