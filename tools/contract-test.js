'use strict';
/* CONTRACT-01 + FIX-05: contratos y negociación sobre dist/index.html.
   `node tools/contract-test.js`. Semillas fijas; exit 1 al fallar.
   C1 reglas puras y configurables (compartidas con MGR-03) · C2 ningún
   contrato imposible en carreras reales · C3 valoración por rendimiento,
   potencial, reputación y economía del club · C4 un equipo superior no
   siempre ofrece más · C5 negociación: acepta/contraoferta/planta/retira,
   riesgo visible ≈ real, beneficia y perjudica, rondas acotadas ·
   C6 cláusula de rescisión y economía de los clubes · C7 persistencia. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, C = E.contracts, MK = E.market, Rng = DCS.rng.Rng;
function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const out = [];
const newCareer = (seed, role) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: role || 'mid', archetype: 'mechanical' });

/* C1 reglas puras: sin state, deterministas, monótonas en recursos */
{
  const trap = new Proxy({}, { get() { throw new Error('FALLO C1: las reglas leyeron state'); } });
  const saved = DCS.game.state; DCS.game.state = trap;
  try {
    [1, 2, 3].forEach(tier => {
      let prev = 0;
      for (let res = 5; res <= 99; res += 6) {
        const cap = C.budgetCap({ tier, resources: res }, 0.7);
        ok(cap >= prev, 'C1: el techo baja con más recursos (T' + tier + ')');
        ok(cap >= C.band(tier, 0.7)[0] && cap <= C.band(tier, 0.7)[1] * C.RULES.bandOver + 1, 'C1: techo fuera de banda (T' + tier + ')');
        prev = cap;
      }
    });
    const o = { salary: 50000, years: 2 }, ctx = { cap: 70000, resources: 50, leverage: 0.5 };
    const a = Object.assign({}, o), b = Object.assign({}, o);
    ok(JSON.stringify(C.negotiate(a, 'firm', ctx, new Rng('c1', 0))) === JSON.stringify(C.negotiate(b, 'firm', ctx, new Rng('c1', 0))), 'C1: negociación no determinista');
  } finally { DCS.game.state = saved; }
  ok(C.RULES.neg.asks.hard > C.RULES.neg.asks.firm && C.RULES.neg.rounds >= 1, 'C1: reglas incompletas');
}

/* carrera real con captura de cada mercado */
function play(seed, role, years, onOffers) {
  const s = newCareer(seed, role); DCS.game.state = s; DCS.runtime.bind(s);
  const y0 = s.year; let g = 0;
  while (!s.finished && s.year < y0 + years && g++ < 6000) {
    if (s.pending) {
      const t = s.pending.type;
      if (t === 'event') E.season.resolvePendingEvent(s, 0);
      else if (t === 'wealth') E.finance.resolveSpecial(s, false);
      else if (t === 'tournament') { E.season.playLive(s, true); s.pending = null; if (s.season.liveTour && s.season.liveTour.done) E.season.continueCompetition(s); }
      else { s.pending = null; s.career.lastRetirementPrompt = s.year; }
      continue;
    }
    const o = E.season.advance(s);
    if (s.offers && s.offers.length && onOffers) onOffers(s, s.offers.slice());
    if (o && o.blocked && o.reason === 'offers' && s.offers.length) { MK.acceptOffer(s, s.offers.slice().sort((a, b) => b.salary - a.salary)[0]); s.offers = []; }
  }
  return s;
}

/* C2 + C4: sin contratos imposibles; el escalón superior no siempre paga más */
{
  let n = 0, pairs = 0, tradeoff = 0, withBuyout = 0;
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    play('CT-' + i, ['carry', 'mid', 'offlane', 'pos4', 'pos5'][i % 5], 10, (s, offers) => {
      offers.forEach(o => {
        if (seen.has(s.seed + o.id)) return; seen.add(s.seed + o.id); n++;
        const team = E.world.getTeam(s, o.teamId);
        const bad = C.validate(o, team, 1);
        ok(!bad.length, 'C2: contrato imposible ' + o.teamName + ' (' + bad.join(',') + ') ' + JSON.stringify({ salary: o.salary, years: o.years, res: team && team.resources }));
        ok(!o.unaffordable, 'C2: se ofreció un contrato que el club no puede pagar');
        if (o.buyout > 0) withBuyout++;
      });
    });
    const s = DCS.game.state;
    if (s.player.contract) ok(!C.validate(s.player.contract).length, 'C2: contrato firmado inválido');
    /* C4: la oferta que haría cada club del mundo al mismo jugador */
    const prof = MK.profile(s), built = s.world.teams.filter(t => !t.hasPlayer)
      .map(t => MK.buildOffer(s, new Rng('C4|' + i + '|' + t.id, 0), t, prof, false, null)).filter(o => !o.unaffordable);
    built.forEach(o => ok(!C.validate(o, E.world.getTeam(s, o.teamId), 1).length, 'C2: oferta construida imposible'));
    for (const a of built) for (const b of built) {
      if (a.tier >= b.tier) continue;                       /* a = club superior */
      pairs++;
      if (b.salary > a.salary || b.years > a.years || (b.starter && a.starter === false)) tradeoff++;
    }
  }
  ok(n >= 30, 'C2: muestra corta (' + n + ' ofertas)');
  ok(pairs >= 200 && tradeoff / pairs >= 0.25 && tradeoff / pairs <= 0.9, 'C4: el club superior casi siempre (o nunca) ofrece más (' + tradeoff + '/' + pairs + ')');
  out.push(n + ' ofertas válidas (' + withBuyout + ' con cláusula); club superior con peores condiciones en algo: ' + tradeoff + '/' + pairs);
}

/* C3 valoración: rendimiento, potencial/valor, reputación y economía */
{
  const s = newCareer('CT-val'); DCS.game.state = s; DCS.runtime.bind(s);
  const base = MK.profile(s), team = s.world.teams.filter(t => t.tier === 2)[0];
  const sal = (prof, tm) => MK.salaryFor(s, tm || team, prof, new Rng('val', 0), { years: 2 });
  const mod = o => Object.assign({}, base, o);
  ok(sal(mod({ form: 80 })) > sal(mod({ form: 30 })), 'C3: el rendimiento no mueve el salario');
  ok(sal(mod({ value: 75 })) > sal(mod({ value: 40 })), 'C3: el valor/potencial no mueve el salario');
  ok(sal(mod({ careerRep: 85 })) >= sal(mod({ careerRep: 30 })), 'C3: la reputación no mueve el salario');
  const rich = Object.assign({}, team, { resources: 95 }), poor = Object.assign({}, team, { resources: 10 });
  ok(sal(mod({ value: 75, form: 80 }), rich) > sal(mod({ value: 75, form: 80 }), poor), 'C3: la economía del club no mueve el salario');
}

/* C5 negociación: riesgo visible ≈ real, beneficia y perjudica, rondas acotadas */
{
  const cases = [
    { tag: 'club rico, te necesita', ctx: { cap: 200000, resources: 90, leverage: 0.9 } },
    { tag: 'club pobre, sin necesidad', ctx: { cap: 52000, resources: 10, leverage: 0.05 } }
  ];
  const freq = {};
  cases.forEach(cs => ['modest', 'firm', 'hard'].forEach(ask => {
    const N = 2000, cnt = { accept: 0, counter: 0, reject: 0, withdraw: 0 };
    const pv = C.preview({ salary: 50000 }, ask, cs.ctx);
    ok(Math.abs(pv.accept + pv.counter + pv.withdraw - 1) < 1e-9, 'C5: probabilidades no suman 1');
    for (let i = 0; i < N; i++) cnt[C.negotiate({ salary: 50000, years: 2 }, ask, cs.ctx, new Rng('C5|' + cs.tag + ask + i, 0)).outcome]++;
    ok(Math.abs(cnt.accept / N - pv.accept) < 0.06, 'C5: aceptación visible ' + pv.accept.toFixed(2) + ' ≠ real ' + (cnt.accept / N).toFixed(2) + ' (' + cs.tag + ', ' + ask + ')');
    ok(Math.abs(cnt.withdraw / N - pv.withdraw) < 0.06, 'C5: retirada visible ' + pv.withdraw.toFixed(2) + ' ≠ real ' + (cnt.withdraw / N).toFixed(2) + ' (' + cs.tag + ', ' + ask + ')');
    freq[cs.tag + '|' + ask] = cnt;
  }));
  const rich = freq['club rico, te necesita|modest'], poor = freq['club pobre, sin necesidad|hard'];
  ok(rich.accept / 2000 > 0.9, 'C5: pedir poco a quien te necesita no beneficia');
  ok(poor.withdraw / 2000 > 0.5, 'C5: apretar a un club pobre que no te necesita no tiene riesgo');
  const all = Object.values(freq).reduce((a, c) => { for (const k in c) a[k] = (a[k] || 0) + c[k]; return a; }, {});
  ok(all.accept && all.counter && all.reject && all.withdraw, 'C5: falta algún desenlace ' + JSON.stringify(all));
  /* efectos: aceptar sube, plantarse deja igual, contraoferta entre medias */
  for (let i = 0; i < 400; i++) {
    const o = { salary: 50000, years: 2 }, r = C.negotiate(o, 'firm', { cap: 58000, resources: 40, leverage: 0.4 }, new Rng('C5e' + i, 0));
    if (r.outcome === 'accept') ok(o.salary === 56000, 'C5: aceptar no da lo pedido');
    if (r.outcome === 'reject') ok(o.salary === 50000 && o.negotiated, 'C5: plantarse cambia la oferta o deja seguir');
    if (r.outcome === 'counter') ok(o.salary > 50000 && o.salary < 56000, 'C5: contraoferta fuera de rango');
  }
  /* rondas acotadas: nunca más de RULES.neg.rounds intentos */
  for (let i = 0; i < 300; i++) {
    const o = { salary: 50000, years: 2 }; let k = 0;
    while (!o.negotiated && k < 50) { C.negotiate(o, 'hard', { cap: 54000, resources: 60, leverage: 0.9 }, new Rng('C5r' + i + '|' + k, 0)); k++; }
    ok(k <= C.RULES.neg.rounds && o.negotiated, 'C5: reintentos sin fin (' + k + ')');
    ok(C.negotiate(o, 'modest', { cap: 99999 }, new Rng('x', 0)).outcome === 'exhausted', 'C5: se puede seguir tras la última palabra');
  }
  out.push('negociación (rico/te necesita, pide poco): acepta ' + (rich.accept / 20).toFixed(0) + '%; (pobre/no te necesita, aprieta): se retira ' + (poor.withdraw / 20).toFixed(0) + '%');
}

/* C5b motor real: aceptar directamente, negociar con beneficio y con pérdida */
{
  const s = newCareer('CT-neg'); DCS.game.state = s; DCS.runtime.bind(s);
  let g = 0;
  while (!(s.offers && s.offers.length >= 1 && s.season && s.season.phase === 'yearEnd') && g++ < 3000) {
    if (s.pending) { const t = s.pending.type; if (t === 'event') E.season.resolvePendingEvent(s, 0); else if (t === 'wealth') E.finance.resolveSpecial(s, false); else if (t === 'tournament') { E.season.playLive(s, true); s.pending = null; if (s.season.liveTour && s.season.liveTour.done) E.season.continueCompetition(s); } else s.pending = null; continue; }
    const o = E.season.advance(s);
    if (s.offers && s.offers.length && s.season && s.season.phase === 'yearEnd') break;
    if (o && o.blocked && o.reason === 'offers' && s.offers.length) { MK.acceptOffer(s, s.offers[0]); s.offers = []; }
  }
  ok(s.offers && s.offers.length, 'C5b: sin ofertas en el mercado');
  const snap = JSON.stringify(s);
  /* aceptar directamente */
  const s1 = JSON.parse(snap); DCS.runtime.bind(s1);
  ok(MK.acceptOffer(s1, s1.offers[0]), 'C5b: aceptar sin negociar no es válido');
  /* negociar: la vista previa coincide con el motor y el desenlace se aplica */
  const seen = {};
  for (let i = 0; i < 60 && Object.keys(seen).length < 3; i++) {
    const s2 = JSON.parse(snap), id = s2.offers[0].id, before = s2.offers[0].salary;
    const pv = MK.negotiationPreview(s2, id, 'hard');
    ok(pv && pv.target > before, 'C5b: sin vista previa');
    const r = MK.negotiateOffer(s2, id, new Rng('C5b' + i, 0), 'hard');
    seen[r.outcome] = 1;
    const after = s2.offers.filter(o => o.id === id)[0];
    if (r.outcome === 'withdraw') ok(!after, 'C5b: retirada sin quitar la oferta');
    else if (r.outcome === 'reject') ok(after.salary === before, 'C5b: plantarse cambió el salario');
    else ok(after.salary > before, 'C5b: aceptar/contraoferta no mejora');
  }
  out.push('motor real: ' + Object.keys(seen).join('/'));
}

/* C6 cláusula de rescisión: la paga el comprador, mueve la economía */
{
  const s = newCareer('CT-bo'); DCS.game.state = s; DCS.runtime.bind(s);
  const team = s.world.teams.filter(t => t.tier === 3)[0], buyer = s.world.teams.filter(t => t.tier === 2 && t.id !== team.id)[0];
  E.world.joinTeam(s, team, { years: 3, salary: 20000, prizeShare: 0.8, bonuses: null, signedYear: s.year - 1, expectation: team.expectation });
  ok(C.yearsLeft(s.player.contract, s.year) === 2 && C.buyout(s.player.contract, s.year) === 20000, 'C6: cláusula mal calculada');
  const prof = MK.profile(s);
  const o = MK.buildOffer(s, new Rng('bo', 0), buyer, prof, false, null);
  ok(o.buyout === 20000, 'C6: la oferta no lleva la cláusula');
  ok(o.salary + o.buyout / o.years <= C.budgetCap(buyer, 1), 'C6: salario + cláusula supera el presupuesto');
  const poor = Object.assign({}, buyer, { id: buyer.id, resources: 5 });
  s.player.contract.salary = 400000;
  ok(MK.buildOffer(s, new Rng('bo2', 0), poor, prof, false, null).unaffordable, 'C6: un club pobre «paga» una cláusula imposible');
  s.player.contract.salary = 20000;
  const r0 = team.resources, b0 = buyer.resources;
  ok(MK.acceptOffer(s, o), 'C6: no firma');
  ok(team.resources > r0 && buyer.resources < b0 && s.player.teamId === buyer.id, 'C6: la cláusula no mueve la economía de los clubes');
}

/* C7 persistencia: la negociación sobrevive a guardar/cargar y no se re-tira */
{
  const s = newCareer('CT-save'); DCS.game.state = s; DCS.runtime.bind(s);
  s.offers = [Object.assign(MK.buildOffer(s, new Rng('sv', 0), s.world.teams.filter(t => t.tier === 3)[0], MK.profile(s), false, null), {})];
  const id = s.offers[0].id;
  const r = DCS.game.negotiateOffer(id, 'firm');
  ok(r && r.outcome, 'C7: la fachada no negocia');
  DCS.store.setSilent(false); ok(DCS.store.save(DCS.game.state), 'C7: no guarda'); DCS.store.setSilent(true);
  const c = DCS.store.load();
  const o1 = (DCS.game.state.offers || []).filter(o => o.id === id)[0], o2 = (c.offers || []).filter(o => o.id === id)[0];
  ok(JSON.stringify(o1 || null) === JSON.stringify(o2 || null), 'C7: el guardado pierde la negociación');
  if (o2) ok(o2.negRounds === 1 && o2.negLast && o2.salary0, 'C7: faltan las rondas o el salario original');
}

console.log('OK: contratos — reglas puras compartibles, sin contratos imposibles, valoración por rendimiento/valor/reputación/economía, decisiones con contrapartidas, negociación con riesgo visible y rondas acotadas, cláusula y persistencia. ' + out.join('; '));
