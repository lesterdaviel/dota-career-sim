'use strict';
/* RIVAL-01: historial directo y rivalidades sobre dist/index.html. `node tools/rival-test.js`.
   R1 escenarios: historial (series, finales, eliminaciones, rachas), revancha,
   superación, dominio, reencuentro con un club anterior y niveles de rivalidad
   que emergen de hechos acumulados · R2 rivalidades personales: excompañeros,
   reencuentro, duelo, fichaje por un rival y entrevista provocadora · R3 topes
   (tensión, presión anual) · R4 audit detecta incoherencias · R5 carreras de 12
   temporadas: historial = recuento independiente, persiste toda la carrera y
   tras guardar/cargar, narrativa coherente · R6 ES/EN, Prensa y próximo rival.
   exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, MD = E.media;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));
const newCareer = (seed, region, role) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: region || 'weu', role: role || 'mid', archetype: 'leader' });

/* ---------- escenarios sintéticos ---------- */
let evN = 1;
const ser = (id, won) => ({ opp: { id, name: 'Team ' + id }, oppId: id, won });
/* torneo cerrado: log de series y desenlace */
function tour(year, teamId, log, placement, extra) {
  return Object.assign({ id: 'ev' + (evN++), name: 'Cup ' + evN, kind: 'event', prestige: 5, year, teamId, teamName: 'Mine ' + teamId,
    placement, result: placement === 1 ? 'CHAMPION' : 'PLACE:' + placement, log }, extra || {});
}
function scenario(seasons, current) {
  const s = newCareer('RIV-SYN');
  s.media = undefined; s.inbox = [];
  s.history = seasons.map(x => ({ year: x.year, stints: [{ teamId: x.team, teamName: 'Mine ' + x.team, acc: { maps: 10 } }], tournaments: x.tours }));
  s.season = Object.assign({}, s.season, { year: current.year, tournaments: current.tours, stints: [], events: [] });
  s.year = current.year;
  return s;
}
const kinds = s => s.media.feed.map(n => n.kind);

/* R1 historial y momentos */
{
  /* 2020: B te elimina en la final · 2021: otra vez B te tumba 3 veces · 2022: revancha y superación ante B, dominio ante C, reencuentro con A (club anterior) */
  const s = scenario([
    { year: 2020, team: 'A', tours: [tour(2020, 'A', [ser('C', true), ser('B', false)], 2)] },
    { year: 2021, team: 'X', tours: [tour(2021, 'X', [ser('B', false), ser('C', true), ser('B', false)], 3), tour(2021, 'X', [ser('B', false), ser('C', true)], 1)] }
  ], { year: 2022, tours: [tour(2022, 'X', [ser('B', true), ser('A', true), ser('B', true)], 1)] });
  MD.sync(s);
  const L = MD.ledger(s), b = L.opp.B, c = L.opp.C;
  ok(b.s === 6 && b.w === 2 && b.l === 4 && b.d === 0, 'R1: historial con B descuadrado ' + JSON.stringify(b));
  ok(b.finals === 2 && b.finalsWon === 1, 'R1: finales con B mal contadas ' + JSON.stringify(b));
  ok(b.elims === 2, 'R1: eliminaciones de B mal contadas (2 torneos perdidos ante B)');
  ok(c.w === 3 && c.streak === 3, 'R1: racha ante C mal contada');
  const keys = L.moments.map(x => x.kind + ':' + x.oppId);
  ok(keys.includes('revenge:B') && keys.filter(k => k === 'revenge:B').length === 1, 'R1: falta la revancha ante B (y solo una)');
  ok(keys.includes('overcome:B'), 'R1: falta la superación ante B tras 3 derrotas');
  ok(keys.includes('dominance:C'), 'R1: falta el dominio ante C (3 seguidas)');
  ok(keys.includes('reunionClub:A'), 'R1: falta el reencuentro con A, club anterior');
  ok(MD.rivalLevel(b, 0) === 2 && MD.rivalLevel(c, 0) === 0, 'R1: niveles de rivalidad sin emerger de los hechos (B ' + MD.rivalLevel(b, 0) + ', C ' + MD.rivalLevel(c, 0) + ')');
  /* las noticias solo salen de la temporada en curso; lo antiguo se registra sin titular */
  const k = kinds(s);
  ['revenge', 'overcome', 'reunionClub'].forEach(x => ok(k.includes(x), 'R1: sin noticia de ' + x));
  ok(k.filter(x => x === 'revenge').length === 1, 'R1: revancha repetida');
  ok(!MD.audit(s).length, 'R1: ' + MD.audit(s).join('; '));
  /* idempotente */
  const snap = JSON.stringify(s.media);
  ok(MD.sync(s) === 0 && JSON.stringify(s.media) === snap, 'R1: sync no idempotente');
  /* revancha: con una entrevista posible (máx. 3 al año, una abierta) */
  ok((s.inbox || []).filter(m => m.category === 'press').length === 1, 'R1: entrevistas de rivalidad mal limitadas');
}

/* R2 rivalidades personales */
{
  const s = newCareer('RIV-P', 'weu', 'mid');
  DCS.game.state = s; DCS.runtime.bind(s);
  const W = E.world;
  const other = s.world.teams.find(t => t.id !== s.player.teamId && t.roster.length === 5);
  const mate = other.roster.find(m => !m.isPlayer);
  s.media = undefined; MD.ensure(s);
  s.media.mates[mate.id] = { nick: mate.nick, teamId: 'old-club', team: 'Old Club', from: s.year - 2, to: s.year - 1 };
  s.season.tournaments = [tour(s.year, s.player.teamId || 'Z', [ser(other.id, true), ser(other.id, false), ser(other.id, true)], 3)];
  s.season.tournaments[0].log.forEach(e => { e.opp.name = other.name; });
  MD.sync(s);
  const pp = s.media.people[mate.id];
  ok(pp && pp.met === 3 && pp.w === 2 && pp.l === 1, 'R2: duelo individual mal contado ' + JSON.stringify(pp));
  const k = kinds(s);
  ok(k.includes('reunionMate') && k.includes('duel'), 'R2: faltan reencuentro o duelo con el excompañero');
  ok(MD.sync(s) === 0 && s.media.people[mate.id].met === 3, 'R2: el duelo se cuenta dos veces');
  const rw = MD.rivalryWith(s, other.id);
  ok(rw && rw.mates.includes(mate.nick) && rw.w === 2 && rw.l === 1, 'R2: rivalryWith sin excompañero o historial');
  /* provocación ante el excompañero: tensión personal con tope */
  for (let i = 0; i < 8; i++) {
    const mail = E.inbox.push(s, { dedupeKey: 'iv:duel' + i, category: 'press', meta: { kind: 'interview', topic: 'duel', year: s.year, mateId: mate.id, rivalId: other.id }, actions: [0, 1, 2].map(v => ({ id: 'interview', value: v })) });
    MD.answer(s, mail, 2);
    ok(/out2duel/.test(E.inbox.get(s, mail.id).resultKey), 'R2: la provocación no apunta al excompañero');
  }
  ok(s.media.people[mate.id].heat === MD.HEAT_MAX, 'R2: tensión personal sin tope');
  ok(!MD.audit(s).length, 'R2: ' + MD.audit(s).join('; '));
  /* fichaje de un excompañero por una organización rival */
  const x = clone(s);
  const rival = x.world.teams.find(t => t.id !== x.player.teamId && t.id !== other.id);
  const exId = 'npc-ex-' + rival.id;
  x.media.mates[exId] = { nick: 'Exy', teamId: 'old-club', team: 'Old Club', from: x.year - 3, to: x.year - 1 };
  x.season.tournaments = x.season.tournaments.concat([tour(x.year, 'Z', [ser(rival.id, false)], 2), tour(x.year, 'Z', [ser(rival.id, false)], 2)]);
  x.season.tournaments.slice(-2).forEach(r => r.log.forEach(e => { e.opp.name = rival.name; }));
  x.world.transfers = x.world.transfers || [];
  x.world.transfers.push({ year: x.year, teamId: rival.id, role: 'mid', out: null, in: exId, nick: 'Exy', reason: 'transfer', salary: 1 });
  MD.sync(x);
  ok(MD.rivalLevel(MD.ledger(x).opp[rival.id], 0) >= 1, 'R2: dos finales perdidas no generan rivalidad');
  ok(kinds(x).includes('mateToRival') && kinds(x).includes('rivalLevel'), 'R2: falta el fichaje del excompañero por el rival o el nivel de rivalidad');
  ok(!MD.audit(x).length, 'R2: ' + MD.audit(x).join('; '));
}

/* R3 topes: presión anual por rivalidades y tensión de organización */
{
  const tours = [];
  for (let i = 0; i < 12; i++) tours.push(tour(2030, 'X', [ser('R' + i, false), ser('Q' + i, false)], 2));
  for (let i = 0; i < 12; i++) tours.push(tour(2030, 'X', [ser('R' + i, false), ser('Q' + i, true)], 3));
  const s = scenario([], { year: 2030, tours });
  const pr0 = 20;
  MD.sync(s);
  ok((s.media.rivalPr[2030] || 0) <= MD.RIVAL_PRESSURE_YEAR, 'R3: presión por rivalidades sin tope anual (' + s.media.rivalPr[2030] + ')');
  ok(s.media.pressure <= 100 && s.media.pressure >= 0, 'R3: presión fuera de rango');
  for (let i = 0; i < 9; i++) {
    const mail = E.inbox.push(s, { dedupeKey: 'iv:o' + i, category: 'press', meta: { kind: 'interview', topic: 'rivalLevel', year: 2030, rivalId: 'R0', rival: 'Team R0' }, actions: [0, 1, 2].map(v => ({ id: 'interview', value: v })) });
    MD.answer(s, mail, 2);
  }
  ok(s.media.rivals.R0.heat === MD.HEAT_MAX, 'R3: tensión de organización sin tope');
  ok(!MD.audit(s).length, 'R3: ' + MD.audit(s).join('; '));
  ok(pr0 === 20, 'R3');
}

/* R4 audit detecta incoherencias */
{
  const s = scenario([{ year: 2020, team: 'A', tours: [tour(2020, 'A', [ser('B', false)], 2)] }],
    { year: 2021, tours: [tour(2021, 'X', [ser('B', true), ser('A', true)], 1)] });
  MD.sync(s);
  ok(!MD.audit(s).length, 'R4 base: ' + MD.audit(s).join('; '));
  const a = clone(s); a.media.feed.push({ k: 'revenge:Z:ev999:0', kind: 'revenge', year: a.year, v: 0, vars: { opp: 'Z', oppId: 'Z' } }); a.media.seen['revenge:Z:ev999:0'] = a.year;
  ok(MD.audit(a).some(x => /momento sin base/.test(x)), 'R4: no detecta una revancha inventada');
  const b = clone(s); b.media.feed.push({ k: 'rivalLvl:B:2', kind: 'rivalLevel', year: b.year, v: 0, vars: { opp: 'Team B', oppId: 'B', lvl: 2, w: 1, l: 1 } }); b.media.seen['rivalLvl:B:2'] = b.year;
  ok(MD.audit(b).some(x => /nivel de rivalidad sin base/.test(x)), 'R4: no detecta un clásico sin hechos');
  const c = clone(s); c.media.people.p1 = { nick: 'p', met: 3, w: 1, l: 1, heat: 0 };
  ok(MD.audit(c).some(x => /duelo descuadrado/.test(x)), 'R4: no detecta un duelo descuadrado');
}

/* R5 carreras completas: historial = recuento independiente, persiste y narrativa coherente */
function step(x) {
  if (x.pending) {
    const t = x.pending.type;
    if (t === 'event') E.season.resolvePendingEvent(x, 0);
    else if (t === 'wealth') E.finance.resolveSpecial(x, false);
    else if (t === 'tournament') { E.season.playLive(x, true); x.pending = null; if (x.season.liveTour && x.season.liveTour.done) E.season.continueCompetition(x); }
    else { x.pending = null; x.career.lastRetirementPrompt = x.year; }
    return;
  }
  const o = E.season.advance(x);
  if (o && o.blocked && o.reason === 'offers' && x.offers.length) { E.market.acceptOffer(x, x.offers.slice().sort((p, q) => q.salary - p.salary)[0]); x.offers = []; }
}
let totalOpp = 0, totalLvl = 0, totalMoments = 0, totalPeople = 0;
[['RIV-1', 'weu', 'mid'], ['RIV-2', 'cn', 'carry'], ['RIV-3', 'sea', 'pos5']].forEach(([seed, region, role]) => {
  const s = newCareer(seed, region, role);
  DCS.game.state = s; DCS.runtime.bind(s);
  const y0 = s.year; let y = s.year, g = 0;
  while (s.year < y0 + 12 && !s.finished && g++ < 14000) {
    step(s);
    MD.sync(s);
    if (s.year !== y) {
      const bad = MD.audit(s);
      ok(!bad.length, 'R5 ' + seed + '@' + s.year + ': ' + bad.join('; '));
      y = s.year;
    }
  }
  /* recuento independiente desde el histórico */
  const ind = {};
  const seen = {};
  s.history.forEach(h => (h.tournaments || []).forEach(r => {
    if (seen[r.id]) return; seen[r.id] = 1;
    (r.log || []).forEach(e => { if (!e || !e.opp || !e.opp.id) return; const o = ind[e.opp.id] = ind[e.opp.id] || { s: 0, w: 0, l: 0 }; o.s++; if (e.won === true) o.w++; else if (e.won === false) o.l++; });
  }));
  ((s.season && s.season.tournaments) || []).forEach(r => { if (seen[r.id]) return; seen[r.id] = 1; (r.log || []).forEach(e => { if (!e || !e.opp || !e.opp.id) return; const o = ind[e.opp.id] = ind[e.opp.id] || { s: 0, w: 0, l: 0 }; o.s++; if (e.won === true) o.w++; else if (e.won === false) o.l++; }); });
  const L = MD.ledger(s);
  Object.keys(ind).forEach(id => ok(L.opp[id] && L.opp[id].s === ind[id].s && L.opp[id].w === ind[id].w && L.opp[id].l === ind[id].l, 'R5 ' + seed + ': historial con ' + id + ' no cuadra con el recuento'));
  ok(Object.keys(L.opp).length === Object.keys(ind).length, 'R5 ' + seed + ': rivales de más o de menos');
  /* persiste toda la carrera: el primer cruce sigue contado al final */
  const firstYear = Math.min.apply(null, Object.values(L.opp).map(o => o.first).concat([9999]));
  ok(!Object.keys(L.opp).length || firstYear <= y0 + 2, 'R5 ' + seed + ': el historial pierde los primeros años');
  /* guardar/cargar conserva todo */
  const back = clone(s);
  if (DCS.store.migrate) DCS.store.migrate(back);
  ok(JSON.stringify(MD.ledger(back)) === JSON.stringify(L) && JSON.stringify(back.media.people) === JSON.stringify(s.media.people), 'R5 ' + seed + ': el historial no sobrevive al guardado');
  totalOpp += Object.keys(L.opp).length;
  totalLvl += Object.values(L.opp).filter(o => MD.rivalLevel(o, (s.media.rivals[o.id] || {}).heat) > 0).length;
  totalMoments += L.moments.length;
  totalPeople += Object.keys(s.media.people).length;
});
ok(totalLvl > 0, 'R5: ninguna rivalidad emerge en 36 temporadas');
ok(totalMoments > 0, 'R5: ningún momento (revancha, dominio, superación, reencuentro) en 36 temporadas');

/* R6 ES/EN, panel de Prensa y próximo rival */
{
  const s = scenario([{ year: 2020, team: 'A', tours: [tour(2020, 'A', [ser('B', false)], 2), tour(2020, 'A', [ser('B', false)], 2)] }],
    { year: 2021, tours: [tour(2021, 'X', [ser('B', true), ser('A', true)], 1)] });
  MD.sync(s);
  s.media.mates.pm = { nick: 'Pm', teamId: 'A', team: 'Mine A', from: 2019, to: 2020 };
  s.media.people.pm = { nick: 'Pm', team: 'Team B', met: 3, w: 2, l: 1, heat: 1 };
  const vars = { opp: 'O', event: 'E', n: 3, w: 2, l: 1, elims: 2, finals: 2, nick: 'N', team: 'T', was: 'W' };
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    ['revenge', 'overcome', 'dominance', 'reunionClub', 'reunionMate', 'duel', 'rivalLevel1', 'rivalLevel2', 'mateToRival'].forEach(k => [0, 1, 2].forEach(v => {
      const txt = DCS.t('media.news.' + k + '.v' + v, vars, '');
      ok(txt && txt.indexOf('{{') < 0, 'R6 ' + lang + ': titular ' + k + '.v' + v);
    }));
    ['revenge', 'overcome', 'dominance', 'reunionClub', 'reunionMate', 'duel', 'rivalLevel', 'mateToRival'].forEach(k => {
      const q = DCS.t('media.iv.q.' + k, vars, '');
      ok(q && q.indexOf('{{') < 0, 'R6 ' + lang + ': pregunta ' + k);
    });
    ok(DCS.t('media.iv.out2duelHot', { who: 'X', pop: '+4', rep: '-2', pressure: '+8' }, ''), 'R6 ' + lang + ': out2duelHot');
    DCS.game.state = s;
    const html = DCS.ui.screens.inbox(s, 'press');
    ['media.', 'undefined', 'NaN', '{{'].forEach(bad => ok(html.indexOf(bad) < 0, 'R6 ' + lang + ': Prensa muestra «' + bad + '»'));
    ok(html.indexOf(DCS.t('media.orgRivals')) >= 0 && html.indexOf('Team B') >= 0 && html.indexOf(DCS.t('media.level.2')) >= 0, 'R6 ' + lang + ': faltan rivalidades de organización');
    ok(html.indexOf(DCS.t('media.people')) >= 0 && html.indexOf('Pm') >= 0 && html.indexOf(DCS.t('media.duelTag')) >= 0, 'R6 ' + lang + ': faltan rivalidades personales');
    const rw = DCS.game.rivalryWith('B');
    const txt = DCS.ui.h2hText(rw);
    ok(rw && rw.w === 1 && rw.l === 2 && txt.indexOf('1-2') >= 0 && txt.indexOf('{{') < 0, 'R6 ' + lang + ': historial directo mal resumido «' + txt + '»');
  });
  DCS.i18n.setLang('es', { render: false });
}

console.log('OK: rivalidades — escenarios (historial, finales, eliminaciones, revancha, superación, dominio, reencuentro, niveles), duelos con excompañeros y fichaje por un rival, topes de tensión ' + MD.HEAT_MAX + ' y presión ' + MD.RIVAL_PRESSURE_YEAR + '/año, audit; 36 temporadas: ' + totalOpp + ' rivales con historial = recuento, ' + totalLvl + ' rivalidades, ' + totalMoments + ' momentos, ' + totalPeople + ' excompañeros enfrentados, persistente y coherente; ES/EN.');
