'use strict';
/* UI-07 · competición, temporada y legado sobre dist/index.html.
   `node tools/competition-test.js`. Simula una carrera (termina en
   pretemporada) y pinta en ES/EN: ranking (podio = 3 primeros de la
   tabla, tu club destacado, vista histórica y por región, guardado sin
   snapshots), temporada (cifras de la banda = acc/series/torneos), centro
   de torneos en pretemporada (los torneos del año cerrado no cuentan para
   el nuevo), legado en curso y legado final (retirada en una copia).
   Solo lee estado salvo la retirada, que va sobre una copia. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
const G = DCS.game, S = DCS.ui.screens, W = DCS.engine.world;
DCS.ui.app = Object.assign(DCS.ui.app, { toast() {} });
DCS.store.setSilent(true);

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
let paints = 0;
const SPANISH = /Desglose por equipo|Frente al baremo|Sin mapas oficiales|Patrimonio final|Momento álgido|Y ahora|retirado a los|La carrera en números|Empezar una carrera nueva/;

function paint(name, fn, state, lang) {
  DCS.i18n.setLang(lang, { render: false });
  DCS.runtime.bind(state); G.state = state;
  let html;
  try { html = fn(state); } catch (e) { fail(name + '/' + lang + ': lanza ' + e.stack); }
  paints++;
  const text = html.replace(/<[^>]+>/g, ' ');
  ok(!/\b(cp|ranking|ui|common|tm|pf)\.[a-zA-Z]/.test(text), name + '/' + lang + ': clave sin traducir: ' + (text.match(/\b(cp|ranking|ui|common|tm|pf)\.[a-zA-Z.]+/) || [])[0]);
  ok(!/undefined|NaN|\[object/.test(html), name + '/' + lang + ': valor vacío');
  if (lang === 'en') ok(!SPANISH.test(text), name + '/en: texto fijo en español: ' + (text.match(SPANISH) || [])[0]);
  return html;
}
const both = (name, fn, st, check) => ['es', 'en'].forEach(l => check(paint(name, fn, st, l), l));
const podiumNames = h => (h.match(/<li class="cp-pod[^"]*">[\s\S]*?<\/li>/g) || []).map(li => li);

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

/* 0 · carrera nueva: ranking, temporada sin mapas, torneos y legado vacíos sin romper */
const fresh = G.start({ seed: 'UI07-NEW', name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
both('nueva/ranking', s => S.ranking(s, {}), fresh, h => ok(podiumNames(h).length === 3, 'nueva: podio sin 3 equipos'));
both('nueva/temporada', s => S.season(s, 'summary'), fresh, h => ok(h.indexOf('ss-hero') >= 0, 'nueva: sin banda de temporada'));
both('nueva/torneos', S.tournaments, fresh, () => {});
both('nueva/legado', s => S.legacy(s), fresh, h => ok(h.indexOf('lg-hero') >= 0, 'nueva: sin banda de legado en curso'));

/* 1 · carrera avanzada (acaba en pretemporada) */
const st = simulate('UI04-ADV2', 2031);
ok(st.season.year < st.year, 'semilla UI04-ADV2: se esperaba acabar en pretemporada (season.year < year)');

/* ranking: podio = 3 primeros de la tabla en el mismo orden visual de datos */
const table = W.rankingTable(st, null);
both('ranking', s => S.ranking(s, {}), st, h => {
  const pod = podiumNames(h);
  ok(pod.length === 3, 'ranking: podio ≠ 3');
  table.slice(0, 3).forEach((r, i) => {
    ok(pod[i].indexOf('is-p' + (i + 1)) >= 0 && pod[i].indexOf(DCS.ui.c.esc(r.name)) >= 0, 'ranking: puesto ' + (i + 1) + ' del podio no es ' + r.name);
    ok(pod[i].indexOf('>' + r.pts + ' pts<') >= 0, 'ranking: puntos de ' + r.name + ' alterados');
  });
  ok((h.match(/<tr[^>]*class="rk-me"/g) || []).length === (st.player.teamId ? 1 : 0), 'ranking: club propio mal destacado');
  ok((h.match(/<h1\b/g) || []).length === 1, 'ranking: debe haber un único h1');
});
/* club propio: en una copia con equipo asignado, aparece destacado en banda y tabla */
const withTeam = JSON.parse(JSON.stringify(st));
const tId = table[5].id; withTeam.player.teamId = tId;
both('ranking/club', s => S.ranking(s, {}), withTeam, h => {
  const r = W.rankingTable(withTeam, null).find(x => x.id === tId);
  ok(r && r.isPlayer, 'ranking/club: rankingTable no marca el club propio');
  ok(h.indexOf('<dd>#' + r.rank + '</dd>') >= 0, 'ranking/club: la banda no muestra tu puesto #' + r.rank);
  ok((h.match(/<tr[^>]*class="rk-me"/g) || []).length === 1, 'ranking/club: la fila propia no está destacada');
});
const years = Object.keys(st.world.rkSnap || {}).map(Number).filter(y => y < st.year);
ok(years.length, 'ranking: la simulación no dejó snapshots');
both('ranking/hist', s => S.ranking(s, { year: years[0] }), st, h => {
  const snap = st.world.rkSnap[years[0]];
  ok(podiumNames(h)[0].indexOf(DCS.ui.c.esc(snap[0][2])) >= 0, 'ranking/hist: el podio no sale del snapshot ' + years[0]);
});
both('ranking/región', s => S.ranking(s, { region: 'weu' }), st, h => {
  const reg = W.rankingTable(st, 'weu');
  ok(podiumNames(h)[0].indexOf(DCS.ui.c.esc(reg[0].name)) >= 0, 'ranking/región: el podio no es el de la región');
});
const oldRk = JSON.parse(JSON.stringify(st));
delete oldRk.world.rkSnap; delete oldRk.world.rkPrev; delete oldRk.world.rkLast;
both('ranking/antiguo', s => S.ranking(s, {}), oldRk, () => {});

/* temporada: la banda refleja acc, series y torneos guardados */
const hIdx = st.history.length - 1, rec = st.history[hIdx];
both('temporada/hist', s => S.season(s, 'summary', hIdx), st, h => {
  ok(h.indexOf('<dd>' + rec.seriesWon + '–' + rec.seriesLost + '</dd>') >= 0, 'temporada: series ≠ ' + rec.seriesWon + '–' + rec.seriesLost);
  ok(h.indexOf('<dd>' + rec.acc.wins + '–' + rec.acc.losses + '</dd>') >= 0, 'temporada: mapas ≠ acc');
  const titles = (rec.tournaments || []).filter(x => x.placement === 1).length;
  ok(new RegExp('<dt>[^<]+</dt><dd>' + titles + '</dd>').test(h), 'temporada: títulos ≠ ' + titles);
  ok((h.match(/<h1\b/g) || []).length === 1, 'temporada: un único h1');
});
['stats', 'tourn'].forEach(tab => both('temporada/' + tab, s => S.season(s, tab, hIdx), st, () => {}));
both('temporada/cerrada', s => S.season(s, 'summary'), st, h => ok(h.indexOf('ss-hero') >= 0, 'temporada provisional: sin banda'));
/* desglose por equipo (stints) en EN sin textos fijos: copia con dos tramos */
const stint = JSON.parse(JSON.stringify(st));
const r2 = stint.history[hIdx];
r2.stints = [{ teamId: 'a', teamName: 'Alpha', acc: { maps: 2, wins: 1, losses: 1 } }, { teamId: 'b', teamName: 'Beta', acc: { maps: 3, wins: 2, losses: 1 } }];
both('temporada/stints', s => S.season(s, 'summary', hIdx), stint, h => ok(h.indexOf('Alpha') >= 0 && h.indexOf('Beta') >= 0, 'stints: falta el desglose'));

/* centro de torneos en pretemporada: el año cerrado no cuenta para el nuevo */
both('torneos/pretemporada', S.tournaments, st, (h, l) => {
  ok(h.indexOf('>' + (l === 'es' ? 'Temporada ' : '') + st.season.year + (l === 'en' ? ' season closed' : ' cerrada')) >= 0, 'torneos: no marca la temporada ' + st.season.year + ' como cerrada');
  const played = h.match(/<div class="k">([^<]+)<\/div><div class="v">(\d+)<\/div>/);
  ok(played && played[2] === '0', 'torneos: en pretemporada los jugados de la temporada nueva deben ser 0 (' + (played && played[1] + '=' + played[2]) + ')');
});

/* legado en curso */
both('legado/curso', s => S.legacy(s), st, h => {
  ok(h.indexOf('lg-hero') >= 0 && h.indexOf('<dd>' + st.career.titles + '</dd>') >= 0, 'legado en curso: títulos');
  ok(h.indexOf(DCS.ui.fmt.money(st.career.earnings.prize)) >= 0, 'legado en curso: premios');
  ok(h.indexOf('data-action="nav" data-value="career"') >= 0, 'legado en curso: falta el enlace a la trayectoria');
});

const rep = JSON.parse(JSON.stringify(st)); rep.player.reputation = 42.6;
both('legado/reputación', s => S.legacy(s), rep, h => ok(h.indexOf('<dd>43</dd>') >= 0 && h.indexOf('<dd>42.6<') < 0, 'legado en curso: reputación sin redondear'));

/* legado final: retirada sobre una copia */
const fin = JSON.parse(JSON.stringify(st));
DCS.runtime.bind(fin); G.state = fin;
DCS.engine.retirement.retire(fin, 'choice');
ok(fin.legacy && fin.finished, 'retirada: no generó legado');
both('legado/final', s => S.legacy(s), fin, h => ok(h.indexOf('legacy-hero') >= 0 && h.indexOf(DCS.ui.c.esc(fin.legacy.category)) >= 0, 'legado final: sin categoría'));

console.log('OK: competition — ' + paints + ' pintados ES/EN: ranking (podio = top 3 de la tabla, club propio, histórico, región, guardado sin snapshots), temporada (banda = acc/series/títulos, stints), torneos en pretemporada sin contar el año cerrado, legado en curso y final.');
