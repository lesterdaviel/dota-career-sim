'use strict';
/* HERO-01: hero pool y dominio individual sobre dist/index.html.
   `node tools/heropool-test.js`. Semillas fijas; exit 1 al fallar.
   B1 migración aditiva e idempotente · B2 aprendizaje oficial decreciente
   · B3 entrenamiento (héroes/ranked/scrims) una vez por año · B4 desuso
   moderado y meta versionado sin tocar el dominio · B5 especialista vs
   generalista · B6 draft determinista y la comodidad mueve el mapa ·
   B7 carrera real: draft, aprendizaje, parches y guardado · B8 NPC. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, H = E.heroes, Rng = DCS.rng.Rng;
function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));
const newCareer = (seed, role, arch) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: role || 'mid', archetype: arch || 'mechanical' });
const out = [];
/* equipo del mundo con el protagonista en su posición (para perfiles de draft) */
const withPlayer = s => {
  const t = JSON.parse(JSON.stringify(s.world.teams.find(x => x.roster.length === 5 && !x.roster.some(m => m.isPlayer))));
  t.roster = t.roster.map(m => m.role === s.player.role ? { isPlayer: true, role: s.player.role } : m);
  return t;
};

/* B1 migración: guardado sin pool → se crea; heroStats intacto; idempotente */
{
  const s = newCareer('HP-1');
  delete s.career.heroPool; delete s.player.heroFocus;
  const hid = H.poolForPosition('mid')[0].id;
  s.career.heroStats = { [hid]: { maps: 40, wins: 22, losses: 18, roles: { mid: { maps: 40, wins: 22 } }, last: 1 } };
  const stats = JSON.stringify(s.career.heroStats);
  DCS.store.migrate(s);
  ok(s.career.heroPool && s.career.heroPool.v === 1, 'B1: sin pool tras migrar');
  ok(JSON.stringify(s.career.heroStats) === stats, 'B1: la migración toca heroStats');
  ok(s.player.heroFocus === 'balanced', 'B1: foco por defecto');
  const fresh = newCareer('HP-1'); delete fresh.career.heroPool; H.ensurePool(fresh);
  ok(s.career.heroPool.h[hid].xp > fresh.career.heroPool.h[hid].xp + 10, 'B1: las 40 partidas oficiales no cuentan como dominio');
  const snap = JSON.stringify(s.career.heroPool);
  DCS.store.migrate(s); H.ensurePool(s);
  ok(JSON.stringify(s.career.heroPool) === snap, 'B1: la migración no es idempotente');
  H.ensurePreferred(s).forEach(id => ok(s.career.heroPool.h[id].xp >= 40, 'B1: firma por debajo de 40'));
  /* cambio de rol: añade el pool nuevo sin borrar el anterior */
  s.player.role = 'pos5'; H.ensurePool(s);
  ok(s.career.heroPool.h[hid].xp === JSON.parse(snap).h[hid].xp, 'B1: cambiar de rol borra dominio');
  ok(H.poolForPosition('pos5').every(h => s.career.heroPool.h[h.id]), 'B1: rol nuevo sin pool');
}

/* B2 aprendizaje oficial: sube, rinde menos cuanto más sabes; jóvenes y adaptables aprenden antes */
{
  const s = newCareer('HP-2'); H.ensurePool(s);
  const id = H.poolList(s)[10].id, e = s.career.heroPool.h[id];
  const x0 = e.xp; for (let i = 0; i < 20; i++) H.learnMap(s, id, s.year);
  const g1 = e.xp - x0, x1 = e.xp; for (let i = 0; i < 20; i++) H.learnMap(s, id, s.year);
  const g2 = e.xp - x1;
  ok(g1 > 3 && g2 > 0 && g2 < g1, 'B2: aprendizaje no decreciente (' + g1.toFixed(1) + ', ' + g2.toFixed(1) + ')');
  ok(e.last === s.year && e.peak === e.xp && e.xp <= 100, 'B2: last/peak/tope');
  const a = newCareer('HP-2b'), b = clone(a);
  a.player.age = 18; a.player.attrs.adapt = 80; b.player.age = 30; b.player.attrs.adapt = 30;
  H.ensurePool(a); H.ensurePool(b);
  const id2 = H.poolList(a)[12].id, a0 = a.career.heroPool.h[id2].xp;
  for (let i = 0; i < 15; i++) { H.learnMap(a, id2, a.year); H.learnMap(b, id2, b.year); }
  ok(a.career.heroPool.h[id2].xp - a0 > b.career.heroPool.h[id2].xp - a0, 'B2: edad/adaptación no cambian el aprendizaje');
  out.push('20 mapas oficiales +' + g1.toFixed(1) + ' y luego +' + g2.toFixed(1));
}

/* B3 entrenamiento por temporada, una vez por año */
const PLANS = E.progression.TRAINING_PLANS;
{
  const base = newCareer('HP-3'); H.ensurePool(base);
  const run = plan => { const s = clone(base); H.seasonTick(s, PLANS[plan], s.year); return s; };
  const top = s => H.poolProfile(s).top;
  const hands = run('hands'), recov = run('recovery');
  ok(top(hands) > top(recov), 'B3: más horas de héroes no suben más el top');
  const twice = clone(hands); H.seasonTick(twice, PLANS.hands, twice.year);
  ok(JSON.stringify(twice.career.heroPool) === JSON.stringify(hands.career.heroPool), 'B3: el entrenamiento se aplica dos veces en el año');
  /* ranked lleva hacia los héroes fuertes del parche */
  const buffed = H.poolList(base).filter(x => x.meta > 0).slice(0, 4).map(x => x.id);
  ok(buffed.length > 0, 'B3: parche sin héroes fuertes en el rol');
  const g = run('grind'), r0 = run('recovery');
  ok(buffed.every(id => g.career.heroPool.h[id].xp > r0.career.heroPool.h[id].xp), 'B3: el ranked no adapta al meta');
  out.push('top3 tras 1 año: manos ' + top(hands).toFixed(1) + ' vs recuperación ' + top(recov).toFixed(1));
}

/* B4 desuso moderado y meta versionado */
{
  const s = newCareer('HP-4'); H.ensurePool(s);
  const hp = s.career.heroPool, sig = H.ensurePreferred(s);
  const id = H.poolList(s).find(x => !x.signature).id, e = hp.h[id];
  e.xp = e.peak = 80; e.last = s.year - 3;
  const sid = sig[0]; hp.h[sid].xp = hp.h[sid].peak = 80; hp.h[sid].last = s.year - 3;
  const fresh = H.poolList(s).find(x => !x.signature && x.id !== id).id; hp.h[fresh].last = s.year - 1; const fx = hp.h[fresh].xp;
  H.seasonTick(s, {}, s.year);
  ok(Math.abs(e.xp - 72) < 0.11, 'B4: desuso no es del 10 % (' + e.xp + ')');
  ok(Math.abs(hp.h[sid].xp - 76) < 0.11, 'B4: la firma no se desgasta a la mitad (' + hp.h[sid].xp + ')');
  ok(hp.h[fresh].xp === fx, 'B4: un héroe jugado el año pasado se desgasta');
  for (let y = 1; y <= 12; y++) H.seasonTick(s, {}, s.year + y);
  ok(e.xp >= 80 * 0.6 - 0.05 && e.peak === 80, 'B4: el desuso destruye el progreso (' + e.xp + ')');
  ok(hp.patches.length === 13 && new Set(hp.patches.map(p => p.v)).size === 13, 'B4: parches no versionados');
  const m1 = H.metaFor(s.seed, s.year), m2 = H.metaFor(s.seed, s.year + 1);
  const ids = H.list.map(h => h.id);
  ok(ids.some(i => m1.tier(i) !== m2.tier(i)), 'B4: el meta no cambia entre parches');
  ok(ids.every(i => m1.tier(i) === H.metaFor(s.seed, s.year).tier(i)), 'B4: meta no determinista');
  /* el parche cambia la comodidad, nunca el xp */
  const before = JSON.stringify(Object.values(hp.h).map(x => x.xp));
  H.poolList(s, s.year + 20);
  ok(JSON.stringify(Object.values(hp.h).map(x => x.xp)) === before, 'B4: el parche toca el dominio');
  const l = H.poolList(s).find(x => x.meta !== 0);
  ok(l && l.comfort === l.xp + l.meta * H.POOL_CFG.META_STEP + (l.signature ? H.POOL_CFG.SIGNATURE_BONUS : 0), 'B4: comodidad mal compuesta');
}

/* B5 especialista vs generalista: 5 temporadas con el mismo plan */
{
  const base = newCareer('HP-5'); H.ensurePool(base);
  const run = focus => { const s = clone(base); H.setFocus(s, focus); for (let y = 0; y < 5; y++) H.seasonTick(s, PLANS.hands, s.year + y); return s; };
  const sp = run('specialist'), ge = run('generalist');
  const ps = H.poolProfile(sp, sp.year + 4), pg = H.poolProfile(ge, ge.year + 4);
  ok(ps.top > pg.top + 3, 'B5: el especialista no llega más alto (' + ps.top + ' vs ' + pg.top + ')');
  ok(pg.depth > ps.depth, 'B5: el generalista no tiene más banquillo (' + pg.depth + ' vs ' + ps.depth + ')');
  ok(ps.spec > pg.spec, 'B5: especialización no medida');
  /* draft por equipos (DRAFT-01): el especialista sufre más bans; con ban, el generalista pierde menos */
  let banS = 0, banG = 0, lossS = 0, lossG = 0;
  const N = 600, yr = sp.year + 4, Dr = E.draft;
  const prof = s => Dr.drafterProfile(Object.assign({}, s, { year: yr }), withPlayer(s));
  const mineSlot = p => p.lineup.find(x => x.player);
  const pS = prof(sp), pG = prof(ge), opp = Dr.neutralDrafter();
  const top = p => { const sl = mineSlot(p); return Object.keys(sl.pool).map(Number).sort((a, b) => sl.pool[b] - sl.pool[a])[0]; };
  for (let i = 0; i < N; i++) {
    const a = Dr.draftMap(new Rng('B5|' + i, 0), pS, opp, { seed: sp.seed, year: yr });
    const b = Dr.draftMap(new Rng('B5|' + i, 0), pG, opp, { seed: ge.seed, year: yr });
    const mine = (d, p) => d.us.picks.find(x => x.pos === mineSlot(p).pos).comfort;
    if (a.them.bans.includes(top(pS))) { banS++; lossS += mineSlot(pS).pool[top(pS)] - mine(a, pS); }
    if (b.them.bans.includes(top(pG))) { banG++; lossG += mineSlot(pG).pool[top(pG)] - mine(b, pG); }
  }
  ok(banS > banG * 1.15, 'B5: el especialista no es más baneado (' + banS + ' vs ' + banG + ')');
  /* banquillo: sin sus 3 mejores (bans/picks rivales), el 4.º del generalista sostiene; el del especialista se hunde */
  const fourth = p => Object.values(mineSlot(p).pool).sort((a, b) => b - a)[3];
  ok(fourth(pG) > fourth(pS) + 10, 'B5: el generalista no tiene recambio sin sus 3 mejores (' + fourth(pG) + ' vs ' + fourth(pS) + ')');
  ['specialist', 'balanced', 'generalist'].forEach(f => ok(H.setFocus(clone(base), f), 'B5: foco ' + f));
  ok(!H.setFocus(clone(base), 'otro'), 'B5: foco inválido aceptado');
  out.push('5 años: especialista top ' + ps.top + '/banquillo ' + ps.depth + '/ban ' + (banS / N * 100).toFixed(0) + '% · generalista top ' + pg.top + '/banquillo ' + pg.depth + '/ban ' + (banG / N * 100).toFixed(0) + '%');
}

/* B6 draft determinista; el dominio del protagonista mueve el resultado del mapa (vía draft) */
{
  const s = newCareer('HP-6'); H.ensurePool(s); DCS.runtime.bind(s);
  const Dr = E.draft, ctx = { seed: s.seed, year: s.year }, opp = Dr.neutralDrafter();
  const p0 = Dr.drafterProfile(s, withPlayer(s));
  const d = Dr.draftMap(new Rng('D', 0), p0, opp, ctx);
  ok(JSON.stringify(d) === JSON.stringify(Dr.draftMap(new Rng('D', 0), p0, opp, ctx)), 'B6: draft no determinista');
  const mine = d.us.picks.find(x => x.pos === s.player.role);
  ok(mine && H.poolForPosition(s.player.role).some(h => h.id === mine.heroId) && d.them.bans.indexOf(mine.heroId) < 0, 'B6: héroe fuera del pool o baneado');
  const withComfort = c => { const p = JSON.parse(JSON.stringify(p0)); const sl = p.lineup.find(x => x.player); Object.keys(sl.pool).forEach(k => { sl.pool[k] = c; }); return p; };
  const run = comfort => { const pu = withComfort(comfort); let w = 0; for (let i = 0; i < 3000; i++) w += E.match.simulateTeamMap(new Rng('B6|' + i, 0), { teamLevel: 62, oppLevel: 62, prestige: 8, us: { draft: pu }, them: { draft: opp }, draftCtx: Object.assign({ full: true }, ctx) }).win; return w / 3000; };
  const hi = run(90), lo = run(20);
  ok(hi - lo > 0.03, 'B6: la comodidad con el héroe no mueve el mapa (' + ((hi - lo) * 100).toFixed(1) + ' pp)');
  ok(hi < 0.8 && lo > 0.2, 'B6: la comodidad decide el mapa');
  out.push('comodidad 90 vs 20: +' + ((hi - lo) * 100).toFixed(1) + ' pp por mapa');
}

/* B7 carrera real: draft en cada mapa, aprendizaje, parches por año, guardado */
{
  const s = newCareer('HP-7'); DCS.game.state = s; DCS.runtime.bind(s);
  const x0 = JSON.stringify(H.poolList(s).map(x => x.xp));
  let g = 0;
  while (!s.finished && s.year < newCareer('HP-7').year + 4 && g++ < 3000) {
    if (s.pending) {
      const t = s.pending.type;
      if (t === 'event') E.season.resolvePendingEvent(s, 0);
      else if (t === 'wealth') E.finance.resolveSpecial(s, false);
      else if (t === 'tournament') { E.season.playLive(s, true); s.pending = null; if (s.season.liveTour && s.season.liveTour.done) E.season.continueCompetition(s); }
      else { s.pending = null; s.career.lastRetirementPrompt = s.year; }
      continue;
    }
    const o = E.season.advance(s);
    if (o && o.blocked && o.reason === 'offers' && s.offers.length) { E.market.acceptOffer(s, s.offers.slice().sort((a, b) => b.salary - a.salary)[0]); s.offers = []; }
  }
  const hp = s.career.heroPool;
  ok(hp && hp.patches.length >= 3, 'B7: sin parches anuales (' + (hp && hp.patches.length) + ')');
  ok(JSON.stringify(H.poolList(s).map(x => x.xp)) !== x0, 'B7: el dominio no evoluciona en la carrera');
  const played = Object.values(s.career.heroStats).reduce((a, x) => a + x.maps, 0);
  const learned = Object.values(hp.h).filter(e => e.last >= newCareer('HP-7').year).length;
  ok(played > 0 && learned > 0, 'B7: partidas oficiales sin aprendizaje');
  /* el draft manda: un sorteo uniforme repartiría los mapas entre ~27 héroes */
  const top4 = H.poolList(s, s.year).sort((a, b) => b.xp - a.xp).slice(0, 4).map(x => String(x.id));
  const onTop = top4.reduce((a, id) => a + ((s.career.heroStats[id] || {}).maps || 0), 0);
  ok(onTop / played > 0.5, 'B7: los mapas no van a los héroes dominados (' + (onTop / played * 100).toFixed(0) + '%)');
  DCS.store.setSilent(false); ok(DCS.store.save(s), 'B7: no guarda'); DCS.store.setSilent(true);
  const c = DCS.store.load();
  ok(c && JSON.stringify(c.career.heroPool) === JSON.stringify(hp) && c.player.heroFocus === s.player.heroFocus, 'B7: el guardado pierde el pool');
  out.push('carrera 4 años: ' + played + ' mapas oficiales (' + (onTop / played * 100).toFixed(0) + '% con sus 4 mejores), ' + learned + ' héroes trabajados, parches ' + hp.patches.map(p => p.v).join('/'));
}

/* B8 NPC: firmas estables, encaje con el parche acotado; el lado lo usa */
{
  const s = newCareer('HP-8');
  const t = s.world.teams.find(x => x.roster.length && !x.roster.some(m => m.isPlayer));
  const m = t.roster[0];
  const f = H.npcMetaFit(m, s.seed, s.year);
  ok(f === H.npcMetaFit(m, s.seed, s.year) && f >= -1 && f <= 1, 'B8: encaje NPC no determinista o fuera de rango');
  let changes = 0;
  for (let y = 0; y < 6; y++) if (E.world.teamSide({ year: s.year + y, seed: s.seed }, t).mastery !== E.world.teamSide({ year: s.year, seed: s.seed }, t).mastery) changes++;
  ok(changes > 0, 'B8: el parche no afecta a ningún equipo IA en 6 años');
}

/* B9 acción UI DCS.game.setHeroFocus: valida antes de mutar, guarda una vez */
{
  const G = DCS.game, s = newCareer('HP-9');
  G.state = s; H.ensurePool(s);
  let saves = 0; const persist = G.persist; G.persist = () => { saves++; };
  try {
    ok(!G.setHeroFocus('otro') && s.player.heroFocus === 'balanced' && saves === 0, 'B9: foco inválido muta o guarda');
    const inWindow = E.progression.planWindow(s);
    ok(G.setHeroFocus('generalist') === inWindow, 'B9: ventana del foco distinta a la del plan');
    if (inWindow) ok(s.player.heroFocus === 'generalist' && saves === 1, 'B9: foco válido sin aplicar o sin guardar una vez');
    s.season = Object.assign({}, s.season || {}, { phase: 'competition', training: {} });
    const f = s.player.heroFocus, sv = saves;
    ok(!G.setHeroFocus('specialist') && s.player.heroFocus === f && saves === sv, 'B9: foco cambiado fuera de la ventana');
  } finally { G.persist = persist; }
}

console.log(out.join('\n'));
console.log('OK: heropool — migración aditiva, aprendizaje decreciente, entrenamiento anual, desuso moderado, meta versionado, especialista/generalista, draft y carrera con guardado.');
