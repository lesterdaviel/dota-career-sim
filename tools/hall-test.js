'use strict';
/* LEGACY-01: legado, envejecimiento y salón de la fama sobre dist/index.html.
   `node tools/hall-test.js`. L1 la retirada deja mérito, veredicto e historia
   con datos reales · L2 meritocracia: pocos entran y todos cumplen la regla ·
   L3 envejecimiento: la mecánica alcanza su pico antes y cae más que la
   táctica; la experiencia nunca baja · L4 persistencia histórica (guardar,
   cargar, exportar/importar, salón entre carreras, sin duplicar, a prueba de
   datos rotos) · L5 historias personalizadas, ES/EN y pantalla. exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
const E = DCS.engine, R = E.retirement, S = DCS.store, G = DCS.game;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));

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
/* carrera completa hasta la retirada, guardando como lo hace el juego */
function career(seed, region, role, arch) {
  S.setSilent(true);
  const s = S.newState({ seed, name: 'Nombre ' + seed, nick: 'nick' + seed.replace(/\W/g, ''), nationality: 'España', region, role, archetype: arch });
  G.state = s; DCS.runtime.bind(s);
  let g = 0;
  while (!s.finished && g++ < 40000) step(s);
  ok(s.finished && s.legacy, seed + ': la carrera no termina en retirada');
  return s;
}

const roles = ['mid', 'carry', 'offlane', 'pos4', 'pos5'], regions = ['weu', 'cn', 'sea', 'eeu', 'na', 'sa'], archs = ['mechanical', 'smart', 'leader', 'aggressive', 'consistent'];
const careers = [];
for (let i = 0; i < 24; i++) careers.push(career('HOF-' + i, regions[i % regions.length], roles[i % roles.length], archs[i % archs.length]));

/* L1 la retirada deja mérito, veredicto e historia con datos reales */
careers.forEach(s => {
  const l = s.legacy, st = l.story;
  ok(l.merit && typeof l.merit.total === 'number' && l.hof && st && st.lines.length >= 2, 'L1 ' + s.seed + ': legado sin mérito, veredicto o historia');
  const sum = Object.values(l.merit.parts).reduce((a, b) => a + b, 0);
  ok(Math.round(sum) === l.merit.total, 'L1 ' + s.seed + ': el mérito no es la suma de sus partes');
  const played = s.history.filter(h => h.acc && h.acc.maps > 0);
  const debut = st.lines.find(x => x.k === 'debut');
  ok(!played.length || (debut && debut.v.team === played[0].teamName && debut.v.year === played[0].year), 'L1 ' + s.seed + ': el debut de la historia no es el real');
  if (s.career.tiWon) ok(st.lines.some(x => x.k === 'ti' || x.k === 'ti1'), 'L1 ' + s.seed + ': ganó TI y la historia no lo cuenta');
  ok(st.lines[st.lines.length - 1].v.age === l.retireAge, 'L1 ' + s.seed + ': la despedida no cuadra con la edad de retirada');
  (st.heroes || []).forEach(h => ok(h.name && !/^npc_dota_hero_/.test(h.name), 'L1 ' + s.seed + ': héroe de firma con nombre interno ' + h.name));
  (st.best || []).forEach(b => ok(s.history.some(h => h.tournaments.some(t => t.name === b.name && t.placement === b.placement)), 'L1 ' + s.seed + ': mejor actuación inventada ' + b.name));
});

/* L2 meritocracia */
const inducted = careers.filter(s => s.legacy.hof.inducted);
inducted.forEach(s => ok(s.legacy.merit.total >= R.HOF_MIN && R.HOF_CATS[s.legacy.category], 'L2 ' + s.seed + ': entra sin cumplir la regla'));
careers.filter(s => !s.legacy.hof.inducted).forEach(s => ok(s.legacy.hof.missing.length > 0, 'L2 ' + s.seed + ': no entra y no se explica por qué'));
ok(inducted.length <= careers.length * 0.3, 'L2: demasiados en el salón (' + inducted.length + '/' + careers.length + ')');
/* la regla: mérito sin élite no basta, élite sin mérito tampoco */
ok(!R.hofVerdict({ category: 'Campeón' }, { total: 99 }).inducted, 'L2: un Campeón con mucho mérito entra');
ok(!R.hofVerdict({ category: 'Superestrella' }, { total: R.HOF_MIN - 1 }).inducted, 'L2: una Superestrella sin mérito entra');
ok(R.hofVerdict({ category: 'Leyenda de Dota' }, { total: R.HOF_MIN }).inducted, 'L2: una Leyenda con mérito no entra');
const cats = {};
careers.forEach(s => { cats[s.legacy.category] = (cats[s.legacy.category] || 0) + 1; });
ok(Object.keys(cats).length >= 3, 'L2: todas las carreras acaban en la misma categoría');
/* muestra de élite: firma forzada en un Tier 1 (como progression-test) para
   comprobar que entrar es posible con una carrera real, y solo por méritos */
function eliteCareer(seed) {
  S.setSilent(true);
  const s = S.newState({ seed, name: 'Elite ' + seed, nick: 'elite' + seed.replace(/\W/g, ''), nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  G.state = s; DCS.runtime.bind(s);
  const team = s.world.teams.find(t => t.tier === 1 && t.region === s.player.region) || s.world.teams.find(t => t.tier === 1);
  E.market.acceptOffer(s, { id: 'force-1', teamId: team.id, teamName: team.name, region: team.region, tier: 1, role: s.player.role, years: 2, salary: 120000, expectation: team.expectation });
  s.offers = [];
  let g = 0;
  while (!s.finished && g++ < 40000) step(s);
  return s;
}
const elite = [];
for (let i = 0; i < 10; i++) elite.push(eliteCareer('HOF-E' + i));
const eliteIn = elite.filter(s => s.legacy.hof.inducted);
eliteIn.forEach(s => ok(s.legacy.merit.total >= R.HOF_MIN && R.HOF_CATS[s.legacy.category], 'L2 ' + s.seed + ': élite que entra sin cumplir la regla'));
ok(eliteIn.length >= 1, 'L2: ni forzando el Tier 1 entra nadie en el salón: el umbral es inalcanzable');
ok(eliteIn.length < elite.length, 'L2: toda la élite entra en el salón: no discrimina');

/* L3 envejecimiento diferenciado */
let mPeak = 0, tPeak = 0, mDrop = 0, tDrop = 0, n = 0;
careers.forEach(s => {
  const evo = R.evolution(s);
  ok(evo && evo.rows.length === s.history.length, 'L3 ' + s.seed + ': falta la evolución por temporada');
  evo.rows.forEach((r, i) => ok(i === 0 || r.exp >= evo.rows[i - 1].exp, 'L3 ' + s.seed + ': la experiencia baja en ' + r.year));
  if (s.legacy.retireAge >= 35) { mPeak += evo.mechPeak.age; tPeak += evo.tacPeak.age; mDrop += evo.mechDrop; tDrop += evo.tacDrop; n++; }
});
ok(n >= 10, 'L3: pocas carreras largas (' + n + ')');
ok(mPeak / n < tPeak / n, 'L3: la mecánica no llega antes a su pico (' + (mPeak / n).toFixed(1) + ' vs ' + (tPeak / n).toFixed(1) + ')');
ok(mDrop / n > tDrop / n, 'L3: la mecánica no cae más que la táctica al final (' + (mDrop / n).toFixed(1) + ' vs ' + (tDrop / n).toFixed(1) + ')');

/* L4 persistencia histórica */
{
  S.setSilent(false);
  Object.keys(mem).forEach(k => delete mem[k]);
  const s = careers[0];
  G.state = s; DCS.runtime.bind(s);
  s.legacy.hof.recorded = false;
  G.persist();
  const loaded = S.load();
  ok(loaded && JSON.stringify(loaded.history) === JSON.stringify(s.history) && JSON.stringify(loaded.legacy) === JSON.stringify(s.legacy), 'L4: guardar y cargar cambia el histórico o el legado');
  ok(loaded.history.every(h => h.attrsEnd && typeof h.expEnd === 'number'), 'L4: el histórico pierde la evolución al cargar');
  const imp = S.importJson(S.exportJson(s));
  ok(imp.ok && JSON.stringify(imp.state.history) === JSON.stringify(s.history) && JSON.stringify(imp.state.legacy) === JSON.stringify(s.legacy), 'L4: exportar/importar cambia el histórico o el legado');
  ok(S.hofList().length === 1 && s.legacy.hof.recorded, 'L4: la carrera retirada no queda registrada en el salón');
  G.persist(); G.persist();
  ok(S.hofList().length === 1, 'L4: guardar otra vez duplica la ficha del salón');
  /* empezar otra carrera no borra el salón; la siguiente retirada se suma */
  G.start({ seed: 'HOF-NEW', name: 'N', nick: 'nuevo', nationality: 'España', region: 'weu', role: 'mid', archetype: 'leader' });
  ok(S.hofList().length === 1, 'L4: empezar otra carrera borra el salón');
  const s2 = careers[1]; s2.legacy.hof.recorded = false;
  G.state = s2; DCS.runtime.bind(s2); G.persist();
  ok(S.hofList().length === 2, 'L4: una segunda carrera retirada no se suma al salón');
  /* todas las carreras: orden por mérito, sin duplicados */
  careers.slice(2).forEach(x => { x.legacy.hof.recorded = false; G.state = x; DCS.runtime.bind(x); G.persist(); });
  const list = S.hofList();
  ok(list.length === careers.length && new Set(list.map(e => e.id)).size === list.length, 'L4: el salón pierde o duplica fichas');
  ok(list.every((e, i) => i === 0 || list[i - 1].merit >= e.merit), 'L4: el salón no está ordenado por mérito');
  ok(list.filter(e => e.inducted).length === inducted.length, 'L4: el salón no respeta los veredictos');
  const hall = G.hallOfFame();
  ok(hall.evaluated === careers.length && hall.inducted.length === inducted.length, 'L4: hallOfFame no cuenta bien');
  /* datos rotos: no rompen nada */
  mem[S.HOF_KEY] = '{roto';
  ok(Array.isArray(S.hofList()) && S.hofList().length === 0, 'L4: un salón dañado rompe la lectura');
  /* partida antigua sin evolución por temporada: el legado se calcula igual */
  const old = clone(careers[3]);
  old.history.forEach(h => { delete h.attrsEnd; delete h.expEnd; });
  ok(R.evolution(old) === null && R.story(old, old.legacy).lines.length >= 2, 'L4: una partida antigua rompe la historia');
  S.setSilent(true);
}

/* L5 historias personalizadas, ES/EN y pantalla */
{
  const texts = new Set();
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    careers.slice(0, 6).forEach(s => {
      G.state = s;
      const html = DCS.ui.screens.legacy(s);
      ['lg2.', 'undefined', 'NaN', '{{'].forEach(bad => ok(html.indexOf(bad) < 0, 'L5 ' + lang + ' ' + s.seed + ': el legado muestra «' + bad + '»'));
      ['storyTitle', 'bestTitle', 'hallTitle'].forEach(k => ok(html.indexOf(DCS.t('lg2.' + k)) >= 0, 'L5 ' + lang + ': falta la tarjeta ' + k));
      if (s.legacy.story.evolution) ok(html.indexOf(DCS.t('lg2.evoTitle')) >= 0, 'L5 ' + lang + ': falta la evolución');
      if (lang === 'es') texts.add(s.legacy.story.lines.map(x => DCS.t('lg2.line.' + x.k, x.v)).join(' '));
    });
    ['debut', 'neverPlayed', 'prime', 'ti', 'ti1', 'bigTitle', 'titles', 'titles1', 'bestRun', 'rival', 'hero', 'aging', 'endAge', 'endChoice'].forEach(k =>
      ok(DCS.t('lg2.line.' + k, { year: 1, age: 2, team: 'T', from: 1, to: 2, avg: 3, n: 1, what: 'W', name: 'N', place: 1, w: 1, l: 1, maps: 1, mechAge: 1, tacAge: 2, exp: 3, years: 1, teams: 1 }, '').indexOf('{{') < 0, 'L5 ' + lang + ': lg2.line.' + k));
    ['merit', 'category'].forEach(k => ok(DCS.t('lg2.missing.' + k, { v: 3 }, ''), 'L5 ' + lang + ': lg2.missing.' + k));
  });
  DCS.i18n.setLang('es', { render: false });
  ok(texts.size === 6, 'L5: dos carreras distintas cuentan la misma historia');
}

const ages = careers.map(s => s.legacy.retireAge);
console.log('OK: salón de la fama — 24 carreras completas: ' + inducted.length + ' en el salón (mérito ≥ ' + R.HOF_MIN + ' y élite), categorías ' + JSON.stringify(cats) +
  '; élite forzada en Tier 1: ' + eliteIn.length + '/' + elite.length + ' entran (méritos ' + elite.map(s => s.legacy.merit.total).sort((a, b) => b - a).join('/') + ')' +
  '; mecánica pico ' + (mPeak / n).toFixed(1) + ' años y -' + (mDrop / n).toFixed(1) + ' al final, táctica pico ' + (tPeak / n).toFixed(1) + ' y -' + (tDrop / n).toFixed(1) + ', experiencia nunca baja; retirada ' + Math.min(...ages) + '-' + Math.max(...ages) +
  ' años; historias con datos reales y distintas; persistencia (guardar/cargar, exportar/importar, salón entre carreras sin duplicar, datos rotos, partidas antiguas); ES/EN.');
