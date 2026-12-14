# Arquitectura canónica

*Fijada el 4 sep 2026 tras auditar el proyecto entero. Revisada el 9 dic 2026
(ASSETS-01) con datos medidos: tamaño, catálogo, URLs y recursos remotos.*

---

## La regla, en una línea

> **Se edita `cursor-merge/latest-cursor2.html`. Se publican `dist/index.html`
> e `index.html` (raíz), que son sus copias byte a byte. Todo lo demás está congelado.**

```
cursor-merge/latest-cursor2.html   ←  aquí se edita
            │
            │  cp  (copia literal, sin build) → dist/index.html  (lo que prueban los tests)
            │  cp  (copia literal, sin build) → index.html       (lo que sirve Pages)
            ▼
   git push origin main  →  GitHub Pages (raíz de main)
            ▼
 https://lesterdaviel.github.io/dota-career-sim/
```

No hay build. No hay dependencias. `dist/index.html` pesa **1.241.636 bytes
(1,2 MB)** con el motor, los datos, la interfaz, los estilos y la i18n en 44
bloques `<script>`. Los logos de los 35 equipos **no** van dentro: son archivos
locales en `logos/DLTV_Top35_2026-11-23/logos/` (rutas relativas; hay que
publicarlos junto al HTML).

Recursos remotos (comprobado con `tools/qa.sh`, check «dominios remotos»):

| Recurso | Uso | Permiso verificado | Sin red |
|---|---|---|---|
| `flagcdn.com` | Banderas de países | Sí: «The flag images … are in the public domain and can be used freely without restriction» (flagpedia.net/terms, operador de flagcdn); el embed por `<img>` es el uso documentado en flagpedia.net/download/api | El juego funciona; se ve el texto alternativo |
| `cdn.cloudflare.steamstatic.com` | Retratos reales de los héroes | **No**: Valve no da permiso explícito para mostrar su arte en una web de terceros (el permiso de «Fan Art» del Steam Subscriber Agreement §2.D es para obras de fans no comerciales y no menciona webs ni enlazado). Se mantienen **por decisión del usuario (9 dic 2026), con el riesgo de marca aceptado** | Retrato propio inline (iniciales sobre el color del atributo) vía `onerror` |
| `dltv.org/ranking` | Enlace de crédito del catálogo (no se descarga nada) | — | — |

Las tipografías (Source Sans 3 y Barlow Condensed) no son remotas: van en
`fonts/` como `.woff2` locales con sus licencias SIL OFL 1.1 (`fonts/OFL-*.txt`)
y caen a Arial / Arial Narrow si faltan.

**Imágenes incrustadas con riesgo de marca aceptado** (decisión del usuario,
9 dic 2026): la medalla de rango «Ancestral I» de Dota y los logos de The
International, BLAST Slam, PGL Wallachia, ESL One y DreamLeague van en
`DCS.assetsInline` sin permiso verificado. Los nombres de héroes, equipos y
torneos son marcas de sus titulares; este proyecto no asume derechos sobre ellas.

Después de cada tanda de cambios:

```bash
cp cursor-merge/latest-cursor2.html dist/index.html
cp cursor-merge/latest-cursor2.html index.html
bash tools/qa.sh          # 26 tests + copias idénticas + dominios remotos + logos
```

---

## Por qué NO es `src/`

El README anterior decía que la fuente de verdad era `src/**/*.js` + `styles/main.css`
+ `index.html`. **Dejó de ser cierto el 31 ago 2026.** La evidencia, medida el
4 sep 2026 (y la distancia no ha hecho más que crecer: desde entonces el monolito
ha ganado ranking, mundo autónomo, NPC con atributos, decisiones, guardado
protegido…):

| Comprobación | Resultado (4 sep 2026) |
|---|---|
| `tools/build-dist.sh` (compila desde `src/`) | producía **1.493.516 bytes** frente a los **3.103.865** que había entonces en producción |
| Mercado de agentes libres (`faMarket`) | **no existe** en `src/` |
| Estadísticas de héroes (`heroStats`) | **no existe** en `src/` |
| Saneado de torneos a medias (`sanitizeLive`) | **no existe** en `src/` |
| Series majors (`MAJOR_SERIES`) | **no existe** en `src/` |
| Región por nacionalidad (`regionForNationality`) | **no existe** en `src/` |
| Catálogo de equipos | `src/` tiene **34**; producción tenía 53 y hoy tiene **35** (DLTV, 23 nov 2026) |
| API de la sala de trofeos | `src/` usa `category` + `fresh` + `migrate`; producción usa `design` + `newSinceLastVisit` + `seenIds` |
| Contrato de `season.advance` | producción bloquea el avance con ofertas sin responder; `src/` no |

> ⛔ **Nunca ejecutar `tools/build-dist.sh` ni `tools/build-dist.ps1`.**
> Escriben en `dist/index.html` y sustituirían el juego publicado por una
> versión de agosto a la que le falta más de la mitad.

`src/` (35 archivos) queda **congelado, no borrado**: aún lo cargan
`tools/balance.html`/`balance.js` y los scripts de build heredados, y es la
versión legible del motor antiguo. Ningún test actual lo usa: todos cargan
`dist/index.html` vía `tools/load-dist.js`.

---

## Mapa de archivos

### CANÓNICO — define el producto

| Ruta | Función | Runtime | Deploy | Riesgo al tocar | Recomendación |
|---|---|---|---|---|---|
| `cursor-merge/latest-cursor2.html` | El juego entero: motor, datos, UI, CSS, i18n. 44 bloques `<script>` colgando del namespace `DCS` | — | indirecto | alto (es el producto) | **Único archivo donde se programa** |
| `logos/DLTV_Top35_2026-11-23/` | 35 logos PNG + `equipos.json` del catálogo | sí | **sí** | medio | Se publica junto al HTML |
| `tools/load-dist.js` | Carga el monolito en Node con un stub de DOM, para los tests | no | no | medio | Mantener junto al monolito |
| `tools/*-test.js` (26) | Tests sobre `dist/index.html` (motor, mapa por fases, hero pool, draft, rendimiento por posición, contratos y negociación, finanzas, torneos, mundo, guardado…) | no | no | bajo | `bash tools/qa.sh` antes de publicar |
| `tools/qa.sh` | Ejecuta los tests y comprueba copias, dominios remotos y logos | no | no | bajo | Antes de cada push |
| `tools/serve.ps1` | Servidor estático local; sirve la raíz del repo (su `index.html` es copia del monolito); `-Root dist` es opcional | no | no | bajo | Opcional |
| `.claude/launch.json` | Arranque del preview | no | no | bajo | — |
| `README.md` · `ARCHITECTURE.md` | Documentación | no | no | bajo | Mantener al día |
| `design-demos/direction-approved.md` | Dirección artística aprobada (D1/D2/D3) | no | no | bajo | Referencia viva de diseño |
| `design-demos/design-system.md` · `SPEC.md` | Sistema visual y especificación | no | no | bajo | Referencia |

### DERIVADO — generado desde otro archivo

| Ruta | Origen | Cómo se regenera |
|---|---|---|
| `dist/index.html` | `cursor-merge/latest-cursor2.html` | `cp cursor-merge/latest-cursor2.html dist/index.html` |
| `index.html` (raíz) | `cursor-merge/latest-cursor2.html` | `cp cursor-merge/latest-cursor2.html index.html` — es lo que sirve Pages |
| `docs/` | `dist/index.html` | Carpeta de publicación opcional. Está en `.gitignore` |

### LEGACY — congelado, no editar

| Ruta | Qué era | Por qué se conserva |
|---|---|---|
| `src/**/*.js` (35 archivos) | La versión modular del juego | Referencia legible; la usa `tools/balance.html` |
| `styles/main.css` | Los estilos de la versión modular | Ídem. Apunta a `../assets/cover-*.svg` |
| `create-identidad.html` | Prototipo suelto de la pantalla de creación | Histórico |
| `tools/balance.html` · `tools/balance.js` | Test de balance en navegador sobre `src/` | Sus cifras ya no describen el juego publicado |
| `tools/build-dist.sh` · `tools/build-dist.ps1` | El build de `src/` a un solo archivo | **Peligroso**: sobrescribiría producción. Solo referencia |
| `cursor-merge/*.html` (salvo `latest-cursor2`) | Instantáneas del trabajo con Cursor | Registro de estados anteriores a git. Ver `cursor-merge/README.md` |
| `cursor-merge/zip-check/` | Zip de i18n descomprimido | Histórico |
| `assets/cover-*.svg` (5) | Fondos de la portada | Ya están dentro del monolito; solo los usa `styles/main.css` |
| `index.zip` | Zip de un `index.html` de 2,2 KB del 26 ago (entrada de `src/`) | Único registro de ese archivo; 913 bytes |
| `dist/artifact.html` | Showcase de 282 KB para publicar en foros | Material de marketing, no es el juego |

### RETIRADOS DEL ÁRBOL (siguen en el historial de git)

| Ruta | Qué era | Recuperar |
|---|---|---|
| `index1.html` | Build publicado a 4 sep 2026 (3.030.859 bytes); sin referencias; enlazaba retratos de Steam | `git show e930dd5:index1.html > index1.html` |
| `dota-career-sim.zip` | Paquete del 31 ago (3,6 MB): 26 de sus 28 archivos ya están en el historial; los otros dos son un README de plantilla y un `.nojekyll` vacío | `git show e930dd5:dota-career-sim.zip > dota-career-sim.zip` |
| `assets/teams/` | Logos del catálogo antiguo de 53 equipos | En el historial anterior a TEAMS-01 |
| `cursor-merge/latest-cursor.html` · `broken-inbox.html` | Instantáneas del 30 ago; enlazaban retratos de Steam | `git show a85409d:cursor-merge/<archivo>` |

### SIN SEGUIMIENTO (locales, no se suben ni se borran)

`dota2-career-sim-v2-final.html` (3,1 MB, mismo contenido que un blob ya en el
historial), `dota-career-sim-actualizado.zip.zip` (2,2 MB),
`assets/cover-career-arena.png` (2 MB, sin referencias en el juego), `.agents/`,
`.codex/`, `.autodev/`, `.claude/agents/`, `.claude/skills/`.

---

## Lo que gobierna producción

**Únicamente `index.html` de la raíz de `main`** (copia de `dist/index.html`) en
[lesterdaviel/dota-career-sim](https://github.com/lesterdaviel/dota-career-sim),
servido por GitHub Pages en **https://lesterdaviel.github.io/dota-career-sim/**.
Pages sirve el repositorio entero: cualquier archivo versionado es público.

Comprobado el 9 dic 2026: esa URL responde 200 y sirve exactamente el
`dist/index.html` local (1.240.904 bytes antes de ASSETS-01). La antigua
`glester872-commits.github.io/dota-career-sim/` responde **404**; la URL
`github.com/glester872-commits/dota-career-sim` redirige al repo de lesterdaviel.

---

## Reglas de trabajo

1. **Se programa en `cursor-merge/latest-cursor2.html`.** Nada más.
2. **`dist/index.html` e `index.html` se regeneran con `cp`**, nunca se editan a
   mano y nunca con `build-dist`.
3. **Antes de publicar**: `bash tools/qa.sh` (debe acabar en `RESULTADO: PASS`).
   Los tests cargan el artefacto real, no `src/`.
4. **Nada de `src/`, `styles/` ni `tools/balance.*`.** Están congelados. Si algo
   de ahí parece útil, se copia al monolito.
5. **Ningún recurso remoto nuevo** sin permiso verificable o decisión explícita del usuario; el check «dominios
   remotos» de `qa.sh` falla si aparece uno.
6. **Un commit por tanda.** El histórico ya no vive en copias `*-latest-*.html`.
