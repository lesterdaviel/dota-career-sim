'use strict';
/* UI-05 · historial competitivo sobre dist/index.html.
   `node tools/history-test.js`. Simula una carrera y comprueba, solo
   leyendo el estado: filas de serie = suma de torneo.log sin duplicar la
   temporada en curso (en pretemporada season.tournaments aún guarda los
   del año cerrado), totales del pintado = career (series y mapas G–P),
   filtros por temporada/equipo/torneo/resultado, ordenación estable en
   ambos sentidos, carrera vacía, guardado antiguo sin log (copia) y ES/EN
   sin claves sin traducir ni undefined/NaN. No toca el motor. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
const G = DCS.game, S = DCS.ui.screens;
DCS.ui.app = Object.assign(DCS.ui.app, { toast() {} });
DCS.store.setSilent(true);

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const V0 = { season: '', team: '', tour: '', result: '', sort: 'date', dir: -1 };

function paint(name, state, view, lang) {
  DCS.i18n.setLang(lang, { render: false });
  DCS.runtime.bind(state); G.state = state;
  let html;
  try { html = S.competitiveHistory(state, view); } catch (e) { fail(name + '/' + lang + ': lanza ' + e.stack); }
  const text = html.replace(/<[^>]+>/g, ' ');
  ok(!/\b(hx|pf|ui|common)\.[a-zA-Z]/.test(text), name + '/' + lang + ': clave sin traducir: ' + (text.match(/\b(hx|pf|ui|common)\.[a-zA-Z.]+/) || [])[0]);
  ok(!/undefined|NaN|\[object/.test(html), name + '/' + lang + ': valor vacío');
  return html;
}

function simulate(seed, untilYear) {
  const s0 = G.start({ seed, name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  DCS.runtime.bind(s0); G.state = s0;
  for (let n = 0; n < 6000 && G.state.year < untilYear && !G.state.finished; n++) {
    const s = G.state, lt = s.season && s.season.liveTour;
    if (s.offers && s.offers.length && !s.pending) { try { G.acceptOffer(s.offers[0].id); continue; } catch (e) { /* sigue */ } }
    if (lt && !lt.done && (!s.pending || s.pending.type === 'tournament')) { G.simTournament(); continue; }
    if (lt && lt.done) { G.continueCalendar(); continue; }
    if (s.pending) {
      const p = s.pending.type;
      if (p === 'event') { if (DCS.engine.season.findUnresolvedEvent(s)) G.resolveEvent(0); else G.clearPending('event'); }
      else if (p === 'retirement') G.answerRetirement(false);
      else if (p === 'wealth') G.resolveWealth(false);
      else if (p === 'preseasonSpecial') G.resolvePreseasonChoice(0);
      else G.clearPending(p);
      continue;
    }
    G.advance();
  }
  return G.state;
}

/* 1 · carrera vacía */
const fresh = G.start({ seed: 'UI05-NEW', name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
ok(S.historyRows(fresh).length === 0, 'vacía: no debería haber filas');
['es', 'en'].forEach(l => ok(paint('vacía', fresh, V0, l).indexOf('class="empty"') >= 0, 'vacía/' + l + ': sin estado vacío'));

/* 2 · carrera avanzada (acaba en pretemporada: caso del duplicado) */
const st = simulate('UI04-ADV2', 2031);
const rows = S.historyRows(st);
const logged = st.history.reduce((n, h) => n + (h.tournaments || []).reduce((m, t) => m + (t.log || []).length, 0), 0);
const curThisYear = (st.season.tournaments || []).filter(t => t.year === st.year).reduce((m, t) => m + (t.log || []).length, 0);
ok(rows.length === logged + curThisYear, 'filas ' + rows.length + ' ≠ series registradas ' + (logged + curThisYear) + ' (¿duplicado de la temporada en curso?)');
ok(rows.length > 10, 'avanzada: la simulación produjo muy pocas series (' + rows.length + ')');
const c = st.career;
const sw = rows.filter(r => r.won).length, mw = rows.reduce((n, r) => n + r.w, 0), ml = rows.reduce((n, r) => n + r.l, 0);
ok(rows.length === c.seriesPlayed && sw === c.seriesWon, 'series ' + sw + '–' + (rows.length - sw) + ' ≠ career ' + c.seriesWon + '–' + c.seriesLost);
ok(mw === c.wins && ml === c.losses, 'mapas ' + mw + '–' + ml + ' ≠ career ' + c.wins + '–' + c.losses);
rows.forEach(r => ok(r.maps.length === r.w + r.l && r.maps.split('').filter(ch => ch === 'W').length === r.w, 'serie ' + r.order + ': mapas "' + r.maps + '" no casan con ' + r.w + '–' + r.l));

['es', 'en'].forEach(lang => {
  const h = paint('avanzada', st, V0, lang);
  ok((h.match(/<tr class="is-(win|loss)">/g) || []).length === rows.length, 'avanzada/' + lang + ': filas pintadas ≠ series');
  ok(h.indexOf(sw + '–' + (rows.length - sw)) >= 0 && h.indexOf(mw + '–' + ml) >= 0, 'avanzada/' + lang + ': el resumen no muestra los totales');
  ok(h.indexOf('aria-sort="descending"') >= 0, 'avanzada: sin aria-sort en la columna ordenada');
});

/* 3 · filtros (cada uno contra un cálculo independiente) */
const years = [...new Set(rows.map(r => r.year))];
years.forEach(y => {
  const f = S.historyFilter(rows, Object.assign({}, V0, { season: String(y) }));
  ok(f.length === rows.filter(r => r.year === y).length && f.every(r => r.year === y), 'filtro temporada ' + y);
});
const wins = S.historyFilter(rows, Object.assign({}, V0, { result: 'win' })), losses = S.historyFilter(rows, Object.assign({}, V0, { result: 'loss' }));
ok(wins.every(r => r.won) && losses.every(r => !r.won) && wins.length + losses.length === rows.length, 'filtro resultado');
const t0 = rows[0].tourKey;
ok(S.historyFilter(rows, Object.assign({}, V0, { tour: t0 })).every(r => r.tourKey === t0), 'filtro torneo');
const team0 = rows.find(r => r.teamName).teamName;
ok(S.historyFilter(rows, Object.assign({}, V0, { team: team0 })).every(r => r.teamName === team0), 'filtro equipo');
const combo = S.historyFilter(rows, Object.assign({}, V0, { season: String(years[0]), result: 'loss' }));
ok(combo.every(r => r.year === years[0] && !r.won), 'filtros combinados');
const none = paint('sin coincidencias', st, Object.assign({}, V0, { season: '1999' }), 'es');
ok(none.indexOf('class="empty"') >= 0, 'filtro sin resultados: falta estado vacío');

/* 4 · ordenación */
['date', 'mmr', 'opp', 'result', 'tour'].forEach(k => [1, -1].forEach(d => {
  const o = S.historySort(rows, k, d);
  ok(o.length === rows.length, 'orden ' + k + ': pierde filas');
  const key = { date: r => r.order, mmr: r => r.mmrDelta == null ? -Infinity : r.mmrDelta, opp: r => String(r.oppName).toLowerCase(),
    result: r => (r.won ? 1 : 0) * 100 + (r.w - r.l), tour: r => String(r.tourName).toLowerCase() }[k];
  for (let i = 1; i < o.length; i++) {
    const a = key(o[i - 1]), b = key(o[i]);
    ok(d === 1 ? a <= b : a >= b, 'orden ' + k + ' ' + d + ' roto en ' + i);
  }
}));

/* 5 · guardado antiguo sin log por serie (copia: nada se guarda) */
const old = JSON.parse(JSON.stringify(st));
old.history.forEach(h => (h.tournaments || []).forEach(t => delete t.log));
(old.season.tournaments || []).forEach(t => delete t.log);
ok(S.historyRows(old).length === 0, 'antiguo: sin log no debería haber filas');
['es', 'en'].forEach(l => {
  const h = paint('antiguo', old, V0, l);
  ok(h.indexOf('class="empty"') >= 0 && /hx-cmp/.test(h), 'antiguo/' + l + ': debe avisar y mantener la comparación de temporadas');
});

console.log('OK: history — ' + rows.length + ' series (' + sw + '–' + (rows.length - sw) + ', mapas ' + mw + '–' + ml + ') = career, sin duplicar la temporada en curso; filtros, orden en 5 claves × 2 sentidos, vacía, sin coincidencias, guardado sin log, ES/EN.');
