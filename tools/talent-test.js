'use strict';
/* TALENT-01: cantera, scouting y población sostenible sobre dist/index.html.
   `node tools/talent-test.js`. Generación por región/rol/edad/potencial/
   personalidad/firmas de héroe, nivel actual ≠ potencial estimado, scouting
   (ranked, torneos menores, prueba) que reduce la incertidumbre, el mercado
   valora la estimación y no el potencial real, cupo anual de excepcionales,
   sin inflación (nadie pasa de su potencial), no todos llegan, población
   estable en 3 mundos × 20 temporadas, determinismo, migración y pantalla. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, W = E.world, D = DCS.data, T = W.TALENT, P = E.persona, H = E.heroes;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const newWorld = seed => {
  const s = DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  return s;
};
const close = (s, seed) => { W.evolveWorld(s, new DCS.rng.Rng(seed + '|w', s.year), []); s.year++; };
const npcs = s => s.world.teams.flatMap(t => t.roster.filter(m => !m.isPlayer).map(m => ({ m, tier: t.tier })));

/* 1. generación: una hornada por región con todo su perfil */
{
  const s = newWorld('TAL-GEN');
  ok(!s.world.prospects || s.world.prospects.length === 0, 'mundo nuevo con promesas antes del primer cierre');
  close(s, 'TAL-GEN');
  const pr = s.world.prospects;
  const regions = Object.keys(D.REGIONS);
  regions.forEach(r => ok(pr.filter(m => m.region === r).length >= 1, 'región sin promesas: ' + r));
  ok(s.world.talent.born === regions.length * T.perRegion, 'hornada ' + s.world.talent.born + ' ≠ ' + regions.length * T.perRegion);
  pr.forEach(m => {
    ok(m.age >= 16 && m.age <= 18, 'edad de promesa ' + m.age);
    ok(D.ROLE_LIST.indexOf(m.role) >= 0, 'rol inválido ' + m.role);
    ok(m.rating <= m.potential && m.potential >= 40 && m.potential <= 99, 'nivel/potencial incoherente ' + m.rating + '/' + m.potential);
    ok(P.valid(m.persona), 'promesa sin personalidad válida ' + m.id);
    ok(H.npcSignatures(m).length === 3, 'promesa sin firmas de héroe ' + m.id);
    ok(m.scout && m.scout.sd === T.sd0 && m.scout.src === 'ranked' && typeof m.scout.est === 'number', 'scouting inicial ' + JSON.stringify(m.scout));
    ok(!m.contract, 'promesa con contrato');
  });
  ok(new Set(pr.map(m => m.role)).size >= 3, 'hornada sin variedad de rol');
  ok(pr.some(m => m.scout.est !== m.potential), 'la estimación coincide siempre con el potencial real');
}

/* 2. scouting: cada fuente reduce la incertidumbre, con suelo, determinista */
{
  const base = () => ({ id: 'nX', role: 'mid', age: 18, rating: 40, potential: 80, isPlayer: false });
  const a = base(), b = base();
  W.ensureScout(a, 1); W.ensureScout(b, 1);
  ok(a.scout.sd === Math.max(T.sdMin, Math.min(T.sd0, Math.round((25 - 18) * 1.5))), 'sd inicial por edad ' + a.scout.sd);
  let prev = a.scout.sd;
  ['ranked', 'minor', 'tryout', 'ranked', 'minor', 'tryout', 'tryout'].forEach((src, i) => {
    W.scoutObserve(a, src, 2 + i); W.scoutObserve(b, src, 2 + i);
    ok(a.scout.sd <= prev && a.scout.sd >= T.sdMin, src + ': sd ' + prev + ' → ' + a.scout.sd);
    ok(a.scout.est === b.scout.est && a.scout.src === src, 'scouting no determinista');
    prev = a.scout.sd;
  });
  ok(a.scout.sd === T.sdMin, 'sd sin llegar al suelo ' + a.scout.sd);
  /* error medio: muestra grande, ruido alto vs bajo */
  const err = sd => {
    let e = 0;
    for (let i = 0; i < 400; i++) {
      const m = { id: 'e' + i, role: 'mid', age: 17, rating: 40, potential: 75, isPlayer: false, scout: { sd: sd / T.obs.tryout, est: 0 } };
      W.scoutObserve(m, 'tryout', 7); e += Math.abs(m.scout.est - 75);
    }
    return e / 400;
  };
  const hi = err(12), lo = err(T.sdMin);
  ok(lo < hi * 0.5, 'más observación no reduce el error: ' + hi.toFixed(2) + ' vs ' + lo.toFixed(2));
}

/* 3. el mercado valora lo que ve el scouting, no el potencial real */
{
  const m = { id: 'nV', role: 'mid', age: 19, rating: 50, potential: 90, isPlayer: false, scout: { est: 70, sd: 6 } };
  const v1 = W.npcValue(m);
  m.potential = 60; ok(W.npcValue(m) === v1, 'el valor depende del potencial oculto');
  m.scout.est = 85; ok(W.npcValue(m) > v1, 'el valor no sigue a la estimación');
}

/* 4. cupo de excepcionales */
{
  const s = newWorld('TAL-CAP');
  W.talentTick(s);   /* crea world.talent */
  s.year += 1;
  let kept = 0;
  for (let i = 0; i < 6; i++) {
    const m = { id: 'c' + i, role: 'mid', age: 18, rating: 93, potential: 96, isPlayer: false };
    W.capElite(s, m);
    if (m.potential >= T.elitePot) kept++; else ok(m.potential === T.elitePot - 1 && m.rating <= m.potential, 'recorte incoherente');
  }
  ok(kept === T.elitePerYear, 'cupo de excepcionales ' + kept + ' ≠ ' + T.elitePerYear);
}

/* 5. varias temporadas: población estable, sin inflación, no todos llegan */
const summary = [];
for (const seed of ['TAL-A', 'TAL-B', 'TAL-C']) {
  const s = newWorld(seed);
  const top0 = npcs(s).filter(x => x.m.rating >= 90).length;
  const seenElite = {}, born = {};
  for (let y = 0; y < 20; y++) {
    close(s, seed);
    const w = s.world;
    ok(w.talent.elite <= T.elitePerYear, seed + '@' + s.year + ': ' + w.talent.elite + ' excepcionales en un año');
    ok(w.prospects.length <= T.max && w.freeAgents.length <= 40, seed + ': cantera/pool sin acotar');
    ok(w.teams.length === 35 && w.teams.every(t => t.roster.length === 5), seed + ': plantillas rotas');
    w.prospects.forEach(m => { born[m.id] = m.potential; ok(m.age <= T.outAge, 'promesa caducada en la cantera'); });
    const all = npcs(s).map(x => x.m).concat(w.freeAgents, w.prospects);
    all.forEach(m => {
      ok(m.rating <= m.potential, seed + ': ' + m.nick + ' por encima de su potencial ' + m.rating + '/' + m.potential);
      ok(m.scout && m.scout.sd >= T.sdMin, seed + ': NPC sin scouting ' + m.id);
    });
    /* excepcionales nuevos del año (nunca vistos) ≤ cupo */
    const fresh = all.filter(m => m.potential >= T.elitePot && !seenElite[m.id] && +m.id.slice(1) > 175);
    ok(fresh.length <= T.elitePerYear, seed + '@' + s.year + ': ' + fresh.length + ' excepcionales nuevos');
    all.filter(m => m.potential >= T.elitePot).forEach(m => (seenElite[m.id] = 1));
  }
  const w = s.world, t = w.talent, all = npcs(s);
  ok(t.born === t.graduated + t.faded + w.prospects.length, seed + ': cuentas de cantera ' + JSON.stringify(t) + ' + ' + w.prospects.length);
  ok(t.graduated > 0 && t.faded > t.graduated, seed + ': no todos deben llegar ' + JSON.stringify(t));
  const grads = all.filter(x => born[x.m.id] !== undefined);
  ok(grads.length > 0, seed + ': ningún canterano en una plantilla');
  ok(grads.every(x => x.m.contract && x.m.contract.salary > 0), seed + ': canterano sin contrato');
  const elite = grads.filter(x => x.tier === 1).length;
  ok(elite < grads.length, seed + ': todos los canteranos en Tier 1');
  const top = all.filter(x => x.m.rating >= 90).length;
  const t1 = all.filter(x => x.tier === 1), t1mean = t1.reduce((a, x) => a + x.m.rating, 0) / t1.length;
  const age = all.reduce((a, x) => a + x.m.age, 0) / all.length;
  ok(top <= 15, seed + ': inflación de excepcionales ' + top0 + ' → ' + top);
  ok(t1mean <= 84, seed + ': inflación Tier 1 media ' + t1mean.toFixed(1));
  ok(age >= 24 && age <= 29, seed + ': pirámide de edades rota ' + age.toFixed(1));
  summary.push(seed + ' ' + t.born + '/' + t.graduated + '/' + t.faded + ' (≥90: ' + top0 + '→' + top + ', T1 ' + t1mean.toFixed(1) + ', edad ' + age.toFixed(1) + ', canteranos ' + grads.length + ' T1 ' + elite + ')');
}

/* 6. determinismo, guardar/cargar y migración de un guardado sin cantera */
{
  const a = newWorld('TAL-DET'), b = newWorld('TAL-DET');
  for (let i = 0; i < 4; i++) { close(a, 'TAL-DET'); close(b, 'TAL-DET'); }
  ok(JSON.stringify(a.world) === JSON.stringify(b.world), 'mundo no determinista');
  const c = JSON.parse(JSON.stringify(a));
  close(a, 'TAL-DET'); close(c, 'TAL-DET');
  ok(JSON.stringify(a.world) === JSON.stringify(c.world), 'guardar/cargar cambia la cantera');
  const old = newWorld('TAL-OLD');
  close(old, 'TAL-OLD');
  delete old.world.prospects; delete old.world.talent;
  old.world.teams.forEach(t => t.roster.forEach(m => delete m.scout));
  old.world.freeAgents.forEach(m => delete m.scout);
  close(old, 'TAL-OLD');
  ok(old.world.prospects.length > 0 && old.world.talent && npcs(old).every(x => x.m.scout), 'migración sin cantera/scouting');
}

/* 7. pantalla Mercado: promesas con estimación (ES/EN), sin potencial real */
{
  const s = newWorld('TAL-UI');
  close(s, 'TAL-UI'); close(s, 'TAL-UI');
  DCS.runtime.bind(s); DCS.game.state = s;
  const best = s.world.prospects.slice().sort((a, b) => b.scout.est - a.scout.est || b.rating - a.rating)[0];
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    s.offers = [];
    const html = DCS.ui.screens.offers(s);
    ok(html.indexOf(DCS.i18n.t('market.worldProspects')) >= 0 && !/market\.(world|scout_|potEst)/.test(html), lang + ': sección de promesas ausente o sin traducir');
    ok(html.indexOf(best.nick) >= 0 && html.indexOf('~' + best.scout.est) >= 0, lang + ': no muestra la promesa con su estimación');
  });
  DCS.i18n.setLang('es', { render: false });
}

console.log('OK: talento — hornadas por región con rol, edad, potencial oculto, personalidad y firmas; scouting ranked/menores/prueba reduce la incertidumbre; ' +
  'el mercado valora la estimación; cupo de excepcionales ' + T.elitePerYear + '/año; nadie pasa de su potencial; 3 mundos × 20 temporadas estables ' +
  '(nacidos/llegan/se quedan fuera): ' + summary.join('; ') + '; determinismo, migración y pantalla ES/EN.');
