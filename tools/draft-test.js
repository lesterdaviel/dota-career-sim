'use strict';
/* DRAFT-01: draft por equipos sobre dist/index.html. `node tools/draft-test.js`.
   A1 composiciones válidas en todas las situaciones · A2 la IA elige según
   recursos, identidad y lectura · A3 el draft mueve el motor, acotado y
   configurable, sin datos inventados · A4 el jugador influye en su héroe y
   el capitán/manager dirige según su autoridad · A5 adaptación al rival y
   bans dirigidos · A6 carrera real, guardado y acción UI. Semillas fijas. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, Dr = E.draft, H = E.heroes, Rng = DCS.rng.Rng;
function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));
const newCareer = (seed, role) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: role || 'mid', archetype: 'mechanical' });
const out = [];
const s0 = newCareer('DR-0');
const ctx = { seed: s0.seed, year: s0.year };
const teams = s0.world.teams.filter(t => t.roster.length === 5 && !t.roster.some(m => m.isPlayer));
const profs = teams.map(t => Dr.drafterProfile(s0, t));
const withPlayer = (s, t) => { const c = clone(t); c.roster = c.roster.map(m => m.role === s.player.role ? { isPlayer: true, role: s.player.role } : m); return c; };
const pct = x => (x * 100).toFixed(1) + '%';

/* A1 composiciones válidas: IA, neutro, protagonista en cada rol, plantilla incompleta */
{
  let n = 0;
  const check = (d, tag) => {
    const bans = d.us.bans.concat(d.them.bans);
    ok(new Set(bans).size === bans.length && bans.length === 2 * Dr.RULES.bans, tag + ': bans repetidos o incompletos');
    ok(Dr.validateComp(d.us.picks, bans, d.them.picks) === null, tag + ': composición propia inválida ' + Dr.validateComp(d.us.picks, bans, d.them.picks));
    ok(Dr.validateComp(d.them.picks, bans, d.us.picks) === null, tag + ': composición rival inválida');
    ok(Math.abs(d.edge) <= Dr.RULES.cap + 1e-9, tag + ': ventaja fuera de la cota');
    ok(['early', 'late', 'balanced'].includes(d.us.style) && ['early', 'late', 'balanced'].includes(d.them.style), tag + ': estilo inválido');
    n++;
  };
  for (let i = 0; i < 300; i++) check(Dr.draftMap(new Rng('A1|' + i, 0), profs[i % profs.length], profs[(i * 7 + 3) % profs.length], ctx), 'IA ' + i);
  for (let i = 0; i < 50; i++) check(Dr.draftMap(new Rng('A1n|' + i, 0), profs[i % profs.length], Dr.neutralDrafter(), ctx), 'neutro ' + i);
  Dr.POSITIONS.forEach((role, r) => {
    const s = newCareer('DR-A1-' + role, role); H.ensurePool(s);
    const p = Dr.drafterProfile(s, withPlayer(s, teams[r]));
    ok(p.lineup.filter(x => x.player).length === 1 && p.lineup.find(x => x.player).pos === role, 'A1: el protagonista no ocupa su posición ' + role);
    for (let i = 0; i < 20; i++) {
      const d = Dr.draftMap(new Rng('A1p|' + role + i, 0), p, profs[i % profs.length], { seed: s.seed, year: s.year });
      check(d, 'jugador ' + role);
      ok(d.us.picks.some(x => x.pos === role), 'A1: sin héroe en la posición del jugador');
    }
  });
  const short = clone(teams[0]); short.roster = short.roster.slice(0, 3);
  const ps = Dr.drafterProfile(s0, short);
  ok(ps.lineup.length === 5 && new Set(ps.lineup.map(x => x.pos)).size === 5, 'A1: plantilla incompleta sin las 5 posiciones');
  check(Dr.draftMap(new Rng('A1s', 0), ps, profs[1], ctx), 'incompleta');
  /* composiciones de temporada de la IA (camino rápido) */
  for (let i = 0; i < profs.length; i++) {
    const q = Dr.quickDraft(profs[i], profs[(i + 1) % profs.length], ctx);
    ok(Dr.validateComp(q.us.picks) === null && Dr.validateComp(q.them.picks) === null, 'A1: composición de temporada inválida');
    ok(Math.abs(q.edge) <= Dr.RULES.cap + 1e-9, 'A1: ventaja rápida fuera de la cota');
  }
  /* validador: casos negativos */
  const good = Dr.draftMap(new Rng('neg', 0), profs[0], profs[1], ctx).us.picks;
  ok(Dr.validateComp(good.slice(0, 4)) === 'size', 'A1: valida 4 picks');
  ok(Dr.validateComp(good.map((x, i) => i === 1 ? Object.assign({}, x, { pos: good[0].pos }) : x)) !== null, 'A1: valida posiciones repetidas');
  ok(Dr.validateComp(good, [good[2].heroId]) !== null, 'A1: valida un héroe baneado');
  const wrong = H.poolForPosition('pos5').find(h => !H.poolForPosition('carry').some(c => c.id === h.id));
  ok(Dr.validateComp(good.map(x => x.pos === 'carry' ? Object.assign({}, x, { heroId: wrong.id }) : x)) !== null, 'A1: valida un héroe fuera de su posición');
  out.push(n + ' drafts completos válidos (IA, neutro, 5 roles del jugador, plantilla incompleta)');
}

/* A2 la IA elige según recursos, identidad y lectura */
{
  const t = clone(teams[0]);
  t.resources = 90; const rich = Dr.drafterProfile(s0, t);
  t.resources = 15; const poor = Dr.drafterProfile(s0, t);
  ok(rich.strat > poor.strat, 'A2: los recursos no suben la lectura de draft');
  const base = profs[0], N = 400;
  const styled = id => Object.assign(clone(base), { identity: id });
  let lateL = 0, lateE = 0;
  for (let i = 0; i < N; i++) {
    if (Dr.draftMap(new Rng('A2i|' + i, 0), styled('late'), profs[(i + 2) % profs.length], ctx).us.style === 'late') lateL++;
    if (Dr.draftMap(new Rng('A2i|' + i, 0), styled('early'), profs[(i + 2) % profs.length], ctx).us.style === 'late') lateE++;
  }
  ok(lateL > lateE + N * 0.1, 'A2: la identidad no cambia la composición (' + lateL + ' vs ' + lateE + ')');
  /* lectura alta: mejores sinergias, menos huecos y más counter que con lectura nula */
  const q = (strat, i) => { const d = Dr.draftMap(new Rng('A2s|' + i, 0), Object.assign(clone(base), { strat }), profs[(i + 5) % profs.length], ctx); return d.us.synergy - d.us.holes + Dr.edgeOf(d.us, d.them) * 0; };
  let hi = 0, lo = 0, eh = 0, el = 0;
  for (let i = 0; i < N; i++) {
    hi += q(1, i); lo += q(0, i);
    eh += Dr.draftMap(new Rng('A2e|' + i, 0), Object.assign(clone(base), { strat: 1 }), profs[(i + 5) % profs.length], ctx).edge;
    el += Dr.draftMap(new Rng('A2e|' + i, 0), Object.assign(clone(base), { strat: 0 }), profs[(i + 5) % profs.length], ctx).edge;
  }
  ok(hi > lo, 'A2: la lectura no mejora sinergias/huecos');
  ok(eh > el + N * 0.05, 'A2: la lectura no mejora la ventaja de draft (' + (eh / N).toFixed(2) + ' vs ' + (el / N).toFixed(2) + ')');
  out.push('identidad tardía → comp tardía ' + pct(lateL / N) + ' vs ' + pct(lateE / N) + ' · ventaja media lectura 1 vs 0: ' + (eh / N).toFixed(2) + ' vs ' + (el / N).toFixed(2));
}

/* A3 el draft mueve el motor, acotado y configurable; rasgos solo de las etiquetas del catálogo */
{
  const strong = clone(profs[0]); strong.strat = 1; strong.lineup.forEach(sl => Object.keys(sl.pool).forEach(k => { sl.pool[k] = Math.min(95, sl.pool[k] + 25); }));
  const weak = clone(profs[0]); weak.strat = 0; weak.lineup.forEach(sl => Object.keys(sl.pool).forEach(k => { sl.pool[k] = Math.max(5, sl.pool[k] - 25); }));
  const run = (U, T, tag) => { let w = 0, e = 0; for (let i = 0; i < 3000; i++) { const r = E.match.simulateTeamMap(new Rng(tag + i, 0), { teamLevel: 62, oppLevel: 62, prestige: 8, us: { draft: U }, them: { draft: T }, draftCtx: Object.assign({ full: true }, ctx) }); w += r.win; e += r.draft.edge; } return { w: w / 3000, e: e / 3000 }; };
  const r = run(strong, weak, 'A3|');
  ok(r.w > 0.56 && r.w < 0.85, 'A3: el draft no mueve el mapa o lo decide (' + pct(r.w) + ')');
  const sym = run(profs[3], profs[3], 'A3s|');
  ok(Math.abs(sym.w - 0.5) < 0.03, 'A3: espejo sesgado ' + pct(sym.w));
  /* configurable: con pesos de ventaja a cero el draft no cambia el resultado */
  const keep = clone(Dr.RULES.edge);
  Object.keys(Dr.RULES.edge).forEach(k => { Dr.RULES.edge[k] = 0; });
  const zero = run(strong, weak, 'A3|');
  Object.assign(Dr.RULES.edge, keep);
  ok(Math.abs(zero.e) < 1e-9, 'A3: la ventaja no sale de DRAFT_RULES');
  ok(zero.w < r.w - 0.03, 'A3: sin reglas el resultado no cambia');
  /* sin datos inventados: los rasgos son la suma de las reglas de sus etiquetas de rol */
  H.list.forEach(h => {
    const t = Dr.heroTraits(h.id), exp = {};
    Object.keys(t).forEach(k => { exp[k] = 0; });
    h.roles.forEach(tag => { const rr = Dr.RULES.traits[tag]; if (rr) Object.keys(rr).forEach(k => { exp[k] += rr[k]; }); });
    ok(JSON.stringify(t) === JSON.stringify(exp), 'A3: rasgos de ' + h.localized_name + ' no salen de sus etiquetas');
  });
  /* sin popularidad: nada de tasas de pick/ban en los datos del héroe */
  ok(H.list.every(h => Object.keys(h).every(k => !/pick|ban|win|rate|pop/i.test(k))), 'A3: el catálogo trae datos de popularidad');
  out.push('draft fuerte vs flojo: ' + pct(r.w) + ' (ventaja media ' + r.e.toFixed(2) + ', cota ' + Dr.RULES.cap + ') · con reglas a cero ' + pct(zero.w) + ' · espejo ' + pct(sym.w));
}

/* A4 el jugador influye en su héroe; el capitán/manager dirige según su autoridad */
{
  const s = newCareer('DR-A4', 'mid'); H.ensurePool(s);
  const team = withPlayer(s, teams[2]), p = Dr.drafterProfile(s, team);
  const slot = p.lineup.find(x => x.player);
  const ids = Object.keys(slot.pool).map(Number).sort((a, b) => slot.pool[b] - slot.pool[a]);
  const want = ids[8]; /* un héroe que no es de sus favoritos */
  let got = 0, avail = 0, cAuto = 0, cPref = 0;
  for (let i = 0; i < 300; i++) {
    const opp = profs[(i + 1) % profs.length];
    const dA = Dr.draftMap(new Rng('A4|' + i, 0), p, opp, { seed: s.seed, year: s.year });
    const dP = Dr.draftMap(new Rng('A4|' + i, 0), Object.assign(clone(p), { pref: want }), opp, { seed: s.seed, year: s.year });
    const mine = dP.us.picks.find(x => x.pos === 'mid');
    if (!dP.them.bans.includes(want) && !dP.them.picks.some(x => x.heroId === want)) { avail++; if (mine.heroId === want) got++; }
    cAuto += dA.us.picks.find(x => x.pos === 'mid').comfort; cPref += mine.comfort;
  }
  ok(avail > 200 && got / avail > 0.9, 'A4: el héroe pedido no se juega cuando está libre (' + got + '/' + avail + ')');
  ok(cPref < cAuto, 'A4: pedir un héroe peor no cuesta comodidad');
  /* autoridad: dirección «late» contra identidad «early» */
  const dirLate = a => Object.assign(clone(p), { identity: 'early', direction: 'late', authority: a });
  let l1 = 0, l0 = 0;
  for (let i = 0; i < 300; i++) {
    const opp = profs[(i + 3) % profs.length];
    if (Dr.draftMap(new Rng('A4d|' + i, 0), dirLate(1), opp, { seed: s.seed, year: s.year }).us.style === 'late') l1++;
    if (Dr.draftMap(new Rng('A4d|' + i, 0), dirLate(0.35), opp, { seed: s.seed, year: s.year }).us.style === 'late') l0++;
  }
  ok(l1 > l0 + 30, 'A4: la autoridad no cambia el peso de la dirección (' + l1 + ' vs ' + l0 + ')');
  /* autoridad del protagonista: capitán si su liderazgo es el más alto */
  const t2 = clone(team);
  s.player.attrs.lead = 99; ok(Dr.draftAuthority(s, t2) === 1, 'A4: con el mejor liderazgo no es capitán');
  s.player.attrs.lead = 1; ok(Dr.draftAuthority(s, t2) < 1, 'A4: sin liderazgo dirige el draft');
  out.push('héroe pedido jugado ' + got + '/' + avail + ' veces libre · dirección tardía: capitán ' + pct(l1 / 300) + ' vs propuesta ' + pct(l0 / 300));
}

/* A5 adaptación al rival y bans dirigidos */
{
  const base = profs[4], N = 400;
  let c1 = 0, c0 = 0;
  for (let i = 0; i < N; i++) {
    const opp = profs[(i + 6) % profs.length];
    const ctr = d => d.us.traits && d.them.traits ? Dr.edgeOf(Object.assign({}, d.us, { synergy: 0, holes: 0, comfort: 0, meta: 0 }), Object.assign({}, d.them, { synergy: 0, holes: 0, comfort: 0, meta: 0 })) : 0;
    c1 += ctr(Dr.draftMap(new Rng('A5|' + i, 0), Object.assign(clone(base), { strat: 1 }), opp, ctx));
    c0 += ctr(Dr.draftMap(new Rng('A5|' + i, 0), Object.assign(clone(base), { strat: 0 }), opp, ctx));
  }
  ok(c1 > c0, 'A5: la lectura no se adapta al rival (counter ' + (c1 / N).toFixed(2) + ' vs ' + (c0 / N).toFixed(2) + ')');
  /* bans: un jugador con un héroe muy por encima del resto se banea más que uno plano */
  const mk = gap => { const p = clone(profs[5]); const sl = p.lineup[1]; const ids = Object.keys(sl.pool); ids.forEach((k, j) => { sl.pool[k] = j === 0 ? (gap ? 95 : 62) : (gap ? 35 : 60); }); return p; };
  let bG = 0, bF = 0;
  const target = Number(Object.keys(mk(true).lineup[1].pool)[0]);
  for (let i = 0; i < N; i++) {
    if (Dr.draftMap(new Rng('A5b|' + i, 0), mk(true), profs[(i + 2) % profs.length], ctx).them.bans.includes(target)) bG++;
    if (Dr.draftMap(new Rng('A5b|' + i, 0), mk(false), profs[(i + 2) % profs.length], ctx).them.bans.includes(target)) bF++;
  }
  ok(bG > bF + N * 0.2, 'A5: el one-trick no se banea más (' + bG + ' vs ' + bF + ')');
  /* IA contra IA (camino rápido): quien sufre un counter lo recupera en parte según su lectura.
     adapt = ventaja final − ventaja de las composiciones; se aísla del efecto de la lectura en la composición */
  const ctrOf = q => Dr.edgeOf(Object.assign({}, q.us, { synergy: 0, holes: 0, comfort: 0, meta: 0 }), Object.assign({}, q.them, { synergy: 0, holes: 0, comfort: 0, meta: 0 }));
  const adaptOf = q => q.edge - Math.max(-Dr.RULES.cap, Math.min(Dr.RULES.cap, Dr.edgeOf(q.us, q.them)));
  let pairs = 0;
  for (let i = 0; i < profs.length && pairs < 5; i++) for (let j = 0; j < profs.length && pairs < 5; j++) {
    if (i === j) continue;
    const q1 = Dr.quickDraft(Object.assign(clone(profs[i]), { strat: 1 }), profs[j], ctx), q0 = Dr.quickDraft(Object.assign(clone(profs[i]), { strat: 0 }), profs[j], ctx);
    if (!(ctrOf(q1) < -0.05 && ctrOf(q0) < -0.05) || Math.abs(Dr.edgeOf(q1.us, q1.them)) > Dr.RULES.cap - 0.5) continue;
    pairs++;
    ok(adaptOf(q1) > 0 && Math.abs(adaptOf(q0)) < 1e-9, 'A5: la lectura no adapta en el camino rápido (' + adaptOf(q1).toFixed(3) + ' vs ' + adaptOf(q0).toFixed(3) + ')');
  }
  ok(pairs > 0, 'A5: ningún emparejamiento de IA con counter en contra');
  /* caché de temporada: un cambio de plantilla en el año no reutiliza la composición vieja */
  const tA = clone(teams[0]), tB = clone(teams[0]); tB.roster[0] = Object.assign({}, teams[1].roster.find(m => m.role === tB.roster[0].role), { role: tB.roster[0].role });
  ok(Dr.drafterProfile(s0, tA).key !== Dr.drafterProfile(s0, tB).key, 'A5: la clave del perfil no refleja la plantilla');
  out.push('counter medio lectura 1 vs 0: ' + (c1 / N).toFixed(2) + ' vs ' + (c0 / N).toFixed(2) + ' · ban del one-trick ' + pct(bG / N) + ' vs plano ' + pct(bF / N));
}

/* A6 carrera real: cada mapa del protagonista con draft; guardado; acción UI */
{
  const s = newCareer('DR-A6'); DCS.game.state = s; DCS.runtime.bind(s);
  const y0 = s.year; let g = 0, maps = 0, withDraft = 0;
  const seen = [];
  while (!s.finished && s.year < y0 + 2 && g++ < 3000) {
    if (s.pending) {
      const t = s.pending.type;
      if (t === 'event') E.season.resolvePendingEvent(s, 0);
      else if (t === 'wealth') E.finance.resolveSpecial(s, false);
      else if (t === 'tournament') {
        const lt = s.season.liveTour;
        /* jugar mapa a mapa para inspeccionar cada mapa (camino de decisiones) */
        if (lt && !lt.done && DCS.game.setHeroPick) {
          DCS.game.state = s;
          let k = 0;
          while (!lt.done && k++ < 40) {
            const before = lt.open ? lt.open.maps.length : 0;
            DCS.game.playMap();
            const open = lt.open;
            if (open && open.maps.length > before) { const m = open.maps[open.maps.length - 1]; maps++; if (m.dr && m.heroId != null) { withDraft++; seen.push(m); } }
          }
        }
        if (lt && !lt.done) E.season.playLive(s, true);
        s.pending = null; if (s.season.liveTour && s.season.liveTour.done) E.season.continueCompetition(s);
      } else { s.pending = null; s.career.lastRetirementPrompt = s.year; }
      continue;
    }
    const o = E.season.advance(s);
    if (o && o.blocked && o.reason === 'offers' && s.offers.length) { E.market.acceptOffer(s, s.offers.slice().sort((a, b) => b.salary - a.salary)[0]); s.offers = []; }
  }
  ok(maps > 0 && withDraft === maps, 'A6: mapas del protagonista sin draft (' + withDraft + '/' + maps + ')');
  ok(seen.every(m => H.poolForPosition(s.player.role).some(h => h.id === m.heroId) && !(m.bans || []).includes(m.heroId)), 'A6: héroe fuera de su posición o baneado');
  /* acción UI: valida antes de mutar y guarda una vez */
  const s2 = newCareer('DR-A6b'); DCS.game.state = s2; DCS.runtime.bind(s2);
  let saves = 0; const persist = DCS.game.persist; DCS.game.persist = () => { saves++; };
  try {
    ok(DCS.game.setHeroPick('auto') === false && saves === 0, 'A6: setHeroPick sin torneo en curso');
    s2.season = Object.assign({}, s2.season, { liveTour: { done: false, year: s2.year } });
    const mid = H.poolForPosition(s2.player.role)[0].id, other = H.list.find(h => !H.poolForPosition(s2.player.role).some(x => x.id === h.id)).id;
    ok(DCS.game.setHeroPick(String(other)) === false && saves === 0 && !(s2.season.liveTour.plan && s2.season.liveTour.plan.hero), 'A6: acepta un héroe de otra posición');
    ok(DCS.game.setHeroPick(String(mid)) === true && saves === 1 && s2.season.liveTour.plan.hero === mid, 'A6: no aplica el héroe pedido');
    ok(!DCS.engine.decisions.planActive(s2.season.liveTour.plan), 'A6: pedir héroe activa los mods de decisiones');
    ok(DCS.game.setHeroPick('auto') === true && s2.season.liveTour.plan.hero === 'auto' && saves === 2, 'A6: no vuelve a auto');
  } finally { DCS.game.persist = persist; }
  out.push('carrera 2 años mapa a mapa: ' + withDraft + '/' + maps + ' mapas con draft completo');
}

console.log(out.join('\n'));
console.log('OK: draft — composiciones válidas, IA por recursos/identidad/lectura, ventaja acotada y configurable, héroe del jugador y autoridad, adaptación y bans, carrera y acción UI.');
