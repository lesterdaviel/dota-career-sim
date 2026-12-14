'use strict';
/* ECON-01: economía personal sobre dist/index.html. `node tools/econ-test.js`.
   X1 historial verificable: caja = inicial + ingresos − gastos en cada cierre
   de año de carreras completas (con inversión, venta y lujo) · X2 recargar no
   duplica cobros (salario, premios, patrocinio) · X3 ofertas coherentes con
   reputación, audiencia, región, rendimiento y trayectoria · X4 compromisos:
   ventana, tope de carga, coste en entrenamiento/fatiga/estrés, cobro ligado a
   jugar y a títulos · X5 progresión: firmar todo frente a nada (ingresos,
   peso comercial, desarrollo) · X6 dinero personal separado de la caja del
   club (modo manager) · X7 ES/EN y pantalla de Finanzas. exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, F = E.finance;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));
const newCareer = (seed, region) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: region || 'weu', role: 'mid', archetype: 'leader' });

function step(x, opts) {
  if (x.pending) {
    const t = x.pending.type;
    if (t === 'event') E.season.resolvePendingEvent(x, 0);
    else if (t === 'wealth') E.finance.resolveSpecial(x, false);
    else if (t === 'tournament') { E.season.playLive(x, true); x.pending = null; if (x.season.liveTour && x.season.liveTour.done) E.season.continueCompetition(x); }
    else { x.pending = null; x.career.lastRetirementPrompt = x.year; }
    return;
  }
  const ph = x.season && x.season.phase;
  const o = E.season.advance(x);
  if (o && o.blocked && o.reason === 'offers' && x.offers.length) { E.market.acceptOffer(x, x.offers.slice().sort((p, q) => q.salary - p.salary)[0]); x.offers = []; }
  if (opts && opts.spend && (ph === 'review' || ph === 'yearEnd')) {
    const w = F.pull(x);
    if (w.cash >= 20000) F.invest(x, x.year % 2 ? 'funds' : 'realEstate', 10000);
    if (w.cash >= 15000 && (!w.luxurySpent || x.year % 3 === 0)) F.luxury(x, 10000);
    if (w.buckets.funds >= 25000 && x.year % 4 === 0) F.withdraw(x, 'funds', 10000);
  }
}
function play(s, years, opts) {
  DCS.game.state = s; DCS.runtime.bind(s);
  const y0 = s.year; let y = s.year, g = 0;
  while (s.year < y0 + years && !s.finished && g++ < 16000) {
    step(s, opts);
    F.commercialSync(s);                    /* lo que hace DCS.game.persist */
    if (opts && opts.sign && E.progression.planWindow(s)) {
      (s.wealth.com.offers || []).slice().forEach(o => F.acceptDeal(s, o.id));
    }
    if (s.year !== y) {
      const bad = F.verify(s);
      ok(!bad.length, 'X1 ' + s.seed + '@' + s.year + ': ' + bad.join('; '));
      if (opts && opts.onYear) opts.onYear(s);
      y = s.year;
    }
  }
  return s;
}

/* X1 historial verificable en carreras completas con inversión, venta y lujo */
let cats = {};
['ECO-1', 'ECO-2', 'ECO-3'].forEach(seed => {
  const s = play(newCareer(seed), 14, { spend: true, sign: true });
  const w = s.wealth;
  ok(w.cash === w.lbase + w.flows.in - w.flows.out, 'X1 ' + seed + ': la caja no cuadra con el historial');
  Object.values(w.byYear).forEach(Y => Object.keys(Y.in).concat(Object.keys(Y.out)).forEach(c => { cats[c] = 1; }));
});
['salary', 'prize', 'invest', 'luxury'].forEach(c => ok(cats[c], 'X1: el historial no registra movimientos de ' + c));

/* X2 recargar no duplica cobros */
{
  const s = play(newCareer('ECO-R'), 3, { sign: true });
  const cash = s.wealth.cash, n = s.wealth.ledger.length;
  for (let i = 0; i < 3; i++) {
    const back = clone(s);               /* = guardar y recargar */
    F.pull(back); F.commercialSync(back); F.pull(back); F.commercialSync(back);
    ok(back.wealth.cash === cash && back.wealth.ledger.length === n, 'X2: recargar vuelve a cobrar (' + back.wealth.cash + ' vs ' + cash + ')');
  }
  /* un mismo cobro con clave no se aplica dos veces */
  const d = (s.wealth.com.deals || []).find(x => x.settled && x.kind === 'sponsor');
  if (d) {
    const paid = d.paid;
    d.settled = false;
    F.settleDeals(s);
    ok(d.paid === paid && s.wealth.cash === cash, 'X2: liquidar dos veces un patrocinio paga otra vez');
  }
  ok(!F.verify(s).length, 'X2: ' + F.verify(s).join('; '));
}

/* X3 ofertas coherentes con el perfil */
function offersWith(tweak) {
  const s = newCareer('ECO-O');
  DCS.game.state = s; DCS.runtime.bind(s);
  tweak(s);
  s.wealth = undefined;
  s.season = null;                        /* ventana abierta: entre temporadas */
  return F.offersFor(s);
}
{
  const base = offersWith(s => { s.player.reputation = 40; s.media = { popularity: 30 }; });
  const star = offersWith(s => { s.player.reputation = 85; s.media = { popularity: 80 }; s.career.titles = 8; s.player.proYears = 8; s.career.lastRating = 82; });
  const nobody = offersWith(s => { s.player.reputation = 5; s.media = { popularity: 5 }; s.player.teamId = null; });
  const val = (list, k) => (list.find(o => o.kind === k) || {}).value || 0;
  ok(nobody.length === 0, 'X3: un desconocido sin equipo recibe ofertas');
  const rookie = offersWith(s => { s.player.reputation = 5; s.media = { popularity: 3 }; s.career.lastRating = 31; });
  ok(rookie.length === 0, 'X3: un novato sin atractivo recibe un patrocinio');
  ok(base.every(o => o.value >= 1500), 'X3: hay ofertas de migajas');
  ok(star.length >= base.length && val(star, 'stream') > val(base, 'stream'), 'X3: más audiencia no da más streaming');
  ok(!base.some(o => o.kind === 'appearance') && star.some(o => o.kind === 'appearance'), 'X3: los eventos promocionales no dependen de reputación/trayectoria');
  ok(star[0].basis.score > base[0].basis.score, 'X3: el atractivo no refleja rendimiento y trayectoria');
  /* mismo perfil, mercados distintos (región) */
  const inRegion = region => offersWith(s => { s.player.reputation = 60; s.media = { popularity: 50 }; const t = E.world.getTeam(s, s.player.teamId); if (t) t.region = region; s.player.region = region; });
  ok(val(inRegion('na'), 'stream') > val(inRegion('sa'), 'stream'), 'X3: la región no cambia el tamaño del mercado');
  /* determinista y sin rng deportivo */
  const s = newCareer('ECO-D'); DCS.game.state = s; DCS.runtime.bind(s); s.season = null;
  const cur = DCS.runtime.get().cursor;
  const a = JSON.stringify(F.offersFor(s)); s.wealth.com.year = null;
  ok(JSON.stringify(F.offersFor(s)) === a && DCS.runtime.get().cursor === cur, 'X3: las ofertas no son deterministas o tocan el rng deportivo');
}

/* X4 compromisos: ventana, tope, costes y cobro ligado a la competición */
{
  const s = newCareer('ECO-C');
  DCS.game.state = s; DCS.runtime.bind(s);
  s.player.reputation = 80; s.media = { popularity: 70 }; s.career.titles = 4; s.player.proYears = 6;
  s.season = null; s.wealth = undefined;
  const offers = F.offersFor(s).slice();
  ok(offers.length === 3, 'X4: un jugador conocido debería recibir patrocinio, streaming y evento');
  const p = s.player, tm0 = p.trainingMod || 0, fat0 = p.fatigue || 0, st0 = E.mind ? E.mind.ensure(p).stress : 0, cash0 = F.pull(s).cash;
  const spon = offers.find(o => o.kind === 'sponsor'), str = offers.find(o => o.kind === 'stream'), app = offers.find(o => o.kind === 'appearance');
  const r1 = F.acceptDeal(s, spon.id);
  ok(r1.ok && s.wealth.cash === cash0 + Math.round(spon.value / 2), 'X4: el patrocinio no paga la mitad al firmar');
  ok(p.trainingMod < tm0 && p.fatigue > fat0 && (!E.mind || p.mind.stress > st0), 'X4: el compromiso no cuesta entrenamiento, fatiga y estrés');
  ok(F.acceptDeal(s, str.id).ok, 'X4: no se puede firmar el streaming');
  const r3 = F.acceptDeal(s, app.id);
  ok(!r3.ok && r3.reason === 'load', 'X4: se superan los compromisos máximos (' + JSON.stringify(r3) + ')');
  ok(F.acceptDeal(s, spon.id).reason === 'gone', 'X4: se puede firmar dos veces la misma oferta');
  /* fuera de la ventana no se firma */
  const t = newCareer('ECO-W'); DCS.game.state = t; t.season.phase = 'competition'; t.season.training = {};
  ok(F.acceptDeal(t, 'x').reason === 'window', 'X4: se puede firmar en plena competición');
  /* cierre de temporada: jugó y ganó 2 títulos → resto + 2 bonus; no jugó → incumplido */
  const settle = (played, titles) => {
    const x = clone(s);
    x.history = (x.history || []).concat([{ year: x.year, acc: { maps: played ? 30 : 0 }, titles }]);
    const before = x.wealth.cash, d = x.wealth.com.deals.find(z => z.kind === 'sponsor');
    F.settleDeals(x);
    return { x, d: x.wealth.com.deals.find(z => z.kind === 'sponsor'), gain: x.wealth.cash - before };
  };
  const good = settle(true, 2), bad = settle(false, 0);
  const sp = good.d, stv = str.value;
  ok(good.gain === (spon.value - Math.round(spon.value / 2)) + 2 * spon.titleBonus + stv && sp.outcome === 'bonus', 'X4: el cierre no paga resto + bonus por títulos (' + good.gain + ')');
  ok(bad.gain === stv && bad.d.outcome === 'missed', 'X4: sin jugar se cobra el segundo pago del patrocinio');
  ok(F.settleDeals(good.x) === 0, 'X4: liquidar otra vez vuelve a pagar');
  ok(!F.verify(good.x).length && !F.verify(bad.x).length, 'X4: historial descuadrado tras liquidar');
}

/* X5 progresión: firmar todo frente a no firmar nada (mismas semillas) */
/* Firmar no es gratis: las horas comerciales restan entrenamiento, así que
   en alguna carrera el jugador progresa menos y acaba cobrando menos en
   contrato y premios (ECO-P3 en la medición del 14 dic 2026). Se exige que
   lo comercial aporte sin desconectarse de competir, no que siempre gane. */
let share = [], devDiff = [], better = 0, withCom = 0;
const seedsP = ['ECO-P1', 'ECO-P2', 'ECO-P3', 'ECO-P4', 'ECO-P5', 'ECO-P6'];
seedsP.forEach(seed => {
  const yes = play(newCareer(seed), 12, { sign: true });
  const no = play(newCareer(seed), 12, null);
  const ey = F.snapshot(yes).earnings, en = F.snapshot(no).earnings, com = yes.wealth.com.earned || 0;
  if (com > 0) withCom++;
  if (ey >= en) better++;
  if (ey > 0) share.push(com / ey);
  devDiff.push(no.player.peakOverall - yes.player.peakOverall);
  ok(!F.verify(yes).length && !F.verify(no).length, 'X5 ' + seed + ': historial descuadrado');
});
const maxShare = Math.max.apply(null, share);
ok(withCom >= seedsP.length - 1, 'X5: casi nadie consigue ingresos comerciales (' + withCom + '/' + seedsP.length + ')');
ok(better >= seedsP.length / 2, 'X5: firmar sale a cuenta en muy pocas carreras (' + better + '/' + seedsP.length + ')');
ok(maxShare < 0.4, 'X5: lo comercial pesa demasiado frente a competir (' + Math.round(maxShare * 100) + ' % de los ingresos)');

/* X6 dinero personal separado de la caja del club */
{
  const s = newCareer('ECO-S');
  DCS.game.state = s; DCS.runtime.bind(s);
  F.pull(s);
  const w0 = JSON.stringify(s.wealth), team = E.world.getTeam(s, s.player.teamId), res0 = team && team.resources;
  /* un ingreso comercial personal no toca los recursos del club */
  s.player.reputation = 80; s.media = { popularity: 70 }; s.season = null;
  const o = F.offersFor(s)[0];
  if (o) F.acceptDeal(s, o.id);
  ok(!team || team.resources === res0, 'X6: un patrocinio personal cambia los recursos del club');
  /* modo manager: la caja del club vive en mgrCareer, sin patrimonio personal */
  const M = E.manager, GM = DCS.game.manager;
  const personal = JSON.stringify(s.wealth);
  GM.newDraft('ECO-MGR');
  const pick = GM.orgs('weu')[0];
  const r = GM.start({ teamId: pick.id }, { nick: 'mgr', name: 'M' });
  ok(r.ok, 'X6: no arranca la carrera de manager');
  const ms = GM.state;
  M.ensureFinance(ms);
  const bal0 = ms.mgrCareer.finance.balance;
  F.commercialSync(ms);
  ok(!ms.wealth && !ms.player, 'X6: el modo manager crea patrimonio personal');
  ok(M.payPeriod(ms, 1).ok && ms.mgrCareer.finance.balance < bal0, 'X6: la caja del club no paga sus salarios');
  ok(JSON.stringify(s.wealth) === personal, 'X6: pagar salarios del club toca el dinero personal');
  ok(JSON.stringify(s.wealth.byYear) !== w0, 'X6: el patrocinio no entra en el dinero personal');
}

/* X7 ES/EN y pantalla de Finanzas */
{
  const s = newCareer('ECO-UI');
  DCS.game.state = s; DCS.runtime.bind(s);
  s.player.reputation = 80; s.media = { popularity: 70 }; s.career.titles = 4; s.player.proYears = 6; s.season = null;
  F.offersFor(s);
  F.acceptDeal(s, s.wealth.com.offers[0].id);
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    s.season = null;
    let html = DCS.ui.screens.finances(s);
    ['econ.', 'undefined', 'NaN', '{{'].forEach(bad => ok(html.indexOf(bad) < 0, 'X7 ' + lang + ': Finanzas muestra «' + bad + '»'));
    ok(html.indexOf(DCS.t('econ.title')) >= 0 && html.indexOf(DCS.t('econ.ledger')) >= 0 && html.indexOf('econ-accept') >= 0, 'X7 ' + lang + ': faltan patrocinio, ofertas o historial');
    ok(html.indexOf(DCS.t('econ.checkOk', { base: '', inc: '', out: '', cash: '' }).slice(0, 6)) >= 0, 'X7 ' + lang + ': falta la comprobación del saldo');
    ['sponsor', 'stream', 'appearance'].forEach(k => ok(DCS.t('econ.kind.' + k, { brand: 'B' }, '').indexOf('{{') < 0, 'X7 ' + lang + ': econ.kind.' + k));
    ['salary', 'prize', 'other', 'rent', 'invest', 'withdraw', 'luxury', 'sponsor', 'stream', 'appearance'].forEach(k => ok(DCS.t('econ.cat.' + k, null, ''), 'X7 ' + lang + ': econ.cat.' + k));
    ['window', 'gone', 'load'].forEach(k => ok(DCS.t('econ.why.' + k, null, ''), 'X7 ' + lang + ': econ.why.' + k));
  });
  DCS.i18n.setLang('es', { render: false });
}

console.log('OK: econ — historial verificable (caja = inicial + ingresos − gastos) en carreras completas con inversión, venta y lujo; recargar no duplica cobros; ofertas por reputación, audiencia, región, rendimiento y trayectoria (deterministas, sin rng deportivo); compromisos con tope ' + F.LOAD_MAX + ' y coste en entrenamiento/fatiga/estrés; cobro ligado a jugar y a títulos; firmar todo en ' + seedsP.length + ' carreras: sale a cuenta en ' + better + ', peso comercial máx. ' + Math.round(maxShare * 100) + ' % de los ingresos, valoración máxima ' + devDiff.map(d => (d > 0 ? '-' : '+') + Math.abs(d)).join('/') + ' frente a no firmar; dinero personal separado del club; ES/EN.');
