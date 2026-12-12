'use strict';
/* TAC-01 + FIX-06: decisiones tácticas contextuales sobre dist/index.html.
   `node tools/tactics-test.js`. A1 Roshan/high ground por atributos,
   química, composición y marcador (no moneda, 20-80 %) calibrados con
   semillas comparables; A2 línea según posición y ejecución del jugador;
   A3 capitán / propuesta / manager (órdenes vs ejecución); A4 gestión de
   ventaja en el late con efecto según el marcador; A5 topes, sin 0/100 %
   y rapidez; A6 carrera real determinista y panel ES/EN. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, D = DCS.data, G = DCS.game, M = E.match, DEC = E.decisions;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const P = o => Object.assign({ draft: 'auto', focus: 'auto', roshan: 'auto', hg: 'auto', adapt: 'auto', lane: 'auto', tempo: 'auto' }, o);
const side = (o) => Object.assign({ mech: 60, sense: 60, ment: 60, chemistry: 55, style: 'balanced', form: 50, mastery: 50 }, o);
const open0 = (lv, opp) => ({ fmt: 'bo3', teamLevel: lv || 60, oppLevel: opp || 60, mapsWon: 0, mapsLost: 0, momentum: 0, maps: [] });
const pct = x => (x * 100).toFixed(1) + ' %';
const out = [];

/* A1 · FIX-06: ya no es moneda; depende de atributos, contexto y composición */
{
  const eq = { us: side(), them: side() };
  ['roshan', 'hg'].forEach(k => ok(Math.abs(DEC.playChance(k, open0(), P({}), 'balanced', eq) - 0.5) < 1e-9, k + ': lados iguales ≠ 50 %'));
  const strong = { us: side({ sense: 72, mech: 70, ment: 72, chemistry: 70 }), them: side() };
  const weak = { us: side(), them: side({ sense: 72, mech: 70, ment: 72, chemistry: 70 }) };
  ['roshan', 'hg'].forEach(k => {
    const ps = DEC.playChance(k, open0(), P({}), 'balanced', strong), pw = DEC.playChance(k, open0(), P({}), 'balanced', weak);
    ok(ps > 0.6 && pw < 0.4, k + ': atributos sin peso real ' + pct(ps) + ' / ' + pct(pw));
  });
  /* cada eje empuja en su decisión */
  const g = (k, o) => DEC.playChance(k, open0(), P({}), 'balanced', { us: side(o), them: side() }) - 0.5;
  ok(g('roshan', { sense: 70 }) > g('roshan', { ment: 70 }), 'Roshan: la lectura no pesa más que la mentalidad');
  ok(g('hg', { ment: 70 }) > g('hg', { sense: 70 }), 'HG: la mentalidad no pesa más que la lectura');
  ok(g('hg', { chemistry: 70 }) > 0 && g('roshan', { chemistry: 70 }) > 0, 'la química no ayuda');
  /* composición y marcador */
  ok(DEC.playChance('hg', open0(), P({ draft: 'early' }), 'balanced', eq) > DEC.playChance('hg', open0(), P({ draft: 'late' }), 'balanced', eq), 'HG: composición temprana no empuja mejor');
  ok(DEC.playChance('hg', Object.assign(open0(), { mapsWon: 1 }), P({}), 'balanced', eq) > DEC.playChance('hg', Object.assign(open0(), { mapsLost: 1 }), P({}), 'balanced', eq), 'HG: el marcador no cuenta');
  ok(DEC.playChance('roshan', open0(66, 60), P({}), 'balanced', eq) > 0.6, 'Roshan: el nivel no cuenta');
  /* incertidumbre: nunca seguro ni imposible */
  const ext = { us: side({ sense: 99, mech: 99, ment: 99, chemistry: 99 }), them: side({ sense: 1, mech: 1, ment: 1, chemistry: 1 }) };
  ['roshan', 'hg'].forEach(k => {
    ok(DEC.playChance(k, open0(99, 1), P({ draft: 'early' }), 'early', ext) <= 0.8 + 1e-9, k + ': > 80 %');
    ok(DEC.playChance(k, open0(1, 99), P({ draft: 'late' }), 'late', { us: ext.them, them: ext.us }) >= 0.2 - 1e-9, k + ': < 20 %');
  });
  /* calibración con semillas comparables (CRN): mismas tiradas, lados distintos */
  const N = 2000;
  const run = (cx, plan) => {
    let ok1 = 0, dpSum = 0, wins = 0;
    for (let i = 0; i < N; i++) {
      const rm = DEC.resolveMods(open0(), plan, 'balanced', new DCS.rng.Rng('TAC-A1|' + i, 0), cx);
      ok(Math.abs(rm.mods.dp) <= DEC.CAP + 1e-12, 'dp por encima del tope');
      if (rm.events.some(e => /roshanWin|hgForce/.test(e.k))) ok1++;
      dpSum += rm.mods.dp;
      wins += M.simulateTeamMap(new DCS.rng.Rng('TAC-A1m|' + i, 0), { teamLevel: 60, oppLevel: 60, mods: rm.mods }).win ? 1 : 0;
    }
    return { hit: ok1 / N, dp: dpSum / N, wr: wins / N };
  };
  ['roshan', 'hg'].forEach(k => {
    const plan = P(k === 'roshan' ? { roshan: 'contest' } : { hg: 'force' });
    const a = run(strong, plan), b = run(weak, plan), c = run(eq, plan);
    const pa = DEC.playChance(k, open0(), plan, 'balanced', strong);
    ok(Math.abs(a.hit - pa) < 0.035, k + ': tasa de éxito ' + pct(a.hit) + ' lejos de su probabilidad ' + pct(pa));
    ok(a.hit > c.hit && c.hit > b.hit, k + ': el éxito no ordena fuerte > igual > débil');
    ok(a.wr > b.wr, k + ': mejor equipo no gana más mapas con la misma semilla');
    ok(a.dp - b.dp <= 0.08 + 1e-9, k + ': impacto por mapa > 8 pp');
    out.push(k + ' éxito ' + pct(b.hit) + '→' + pct(c.hit) + '→' + pct(a.hit) + ', mapas ' + pct(b.wr) + '→' + pct(a.wr));
  });
}

/* A2 · línea: solo lo compatible con la posición; ejecución del jugador */
{
  D.ROLE_LIST.forEach(r => ok(DEC.LANE_ROLES[r] && DEC.LANE_ROLES[r].length >= 2, 'rol sin opciones de línea ' + r));
  ok(!DEC.laneAllowed('pos5', 'press') && !DEC.laneAllowed('carry', 'rotate') && !DEC.laneAllowed('pos4', 'safe'), 'línea incompatible con la posición permitida');
  ok(DEC.laneAllowed('mid', 'rotate') && DEC.laneAllowed('pos5', 'rotate') && DEC.laneAllowed('carry', 'auto'), 'línea compatible rechazada');
  const bad = DEC.resolveMods(open0(), P({ lane: 'press' }), 'balanced', new DCS.rng.Rng('x', 0), { role: 'pos5', authority: 1 });
  ok(bad.mods.phase.early === 0 && !bad.events.some(e => /lane/.test(e.k)), 'una línea incompatible tiene efecto');
  const hi = DEC.laneChance('press', { attrs: { mech: 80 }, comfort: 80 }, open0(60, 60));
  const lo = DEC.laneChance('press', { attrs: { mech: 45 }, comfort: 30 }, open0(60, 60));
  ok(hi > 0.6 && lo < 0.4 && DEC.laneChance('rotate', { attrs: { sense: 80, mech: 40 } }, open0()) > 0.6, 'la línea no depende de mecánica, lectura y héroe');
  /* consecuencias reales: presionar con buena mecánica gana más mapas que ir seguro (CRN) */
  let wHi = 0, wLo = 0;
  for (let i = 0; i < 3000; i++) {
    const cxH = { role: 'mid', attrs: { mech: 82 }, comfort: 80, authority: 1 }, cxL = { role: 'mid', attrs: { mech: 40 }, comfort: 30, authority: 1 };
    const mH = DEC.resolveMods(open0(), P({ lane: 'press' }), 'balanced', new DCS.rng.Rng('TAC-A2|' + i, 0), cxH).mods;
    const mL = DEC.resolveMods(open0(), P({ lane: 'press' }), 'balanced', new DCS.rng.Rng('TAC-A2|' + i, 0), cxL).mods;
    wHi += M.simulateTeamMap(new DCS.rng.Rng('TAC-A2m|' + i, 0), { teamLevel: 60, oppLevel: 60, mods: mH }).win ? 1 : 0;
    wLo += M.simulateTeamMap(new DCS.rng.Rng('TAC-A2m|' + i, 0), { teamLevel: 60, oppLevel: 60, mods: mL }).win ? 1 : 0;
  }
  ok(wHi / 3000 - wLo / 3000 > 0.02, 'presionar la línea no tiene consecuencias según la ejecución (' + pct(wHi / 3000) + ' vs ' + pct(wLo / 3000) + ')');
  out.push('línea presionar mec. 82 ' + pct(wHi / 3000) + ' vs mec. 40 ' + pct(wLo / 3000));
}

/* A3 · atribuciones: capitán manda, sin capitanía propone, manager ordena (también línea y foco) pero no ejecuta */
{
  const plan = P({ roshan: 'contest', lane: 'press', focus: 'obj' });
  let heard = 0;
  const N = 3000;
  for (let i = 0; i < N; i++) {
    const cap = DEC.resolveMods(open0(), plan, 'balanced', new DCS.rng.Rng('TAC-A3|' + i, 0), { role: 'mid', authority: 1, attrs: {} });
    ok(cap.events.some(e => /roshan(Win|Lose)/.test(e.k)) && !cap.events.some(e => /proposalIgnored/.test(e.k)), 'el capitán no manda');
    const pro = DEC.resolveMods(open0(), plan, 'balanced', new DCS.rng.Rng('TAC-A3|' + i, 0), { role: 'mid', authority: 0.35, attrs: {} });
    const h = pro.events.some(e => /roshan(Win|Lose)/.test(e.k));
    ok(h !== pro.events.some(e => /proposalIgnored/.test(e.k)), 'propuesta sin registro claro');
    ok(pro.events.some(e => /lane/.test(e.k)), 'la ejecución individual depende de la capitanía');
    heard += h ? 1 : 0;
  }
  ok(Math.abs(heard / N - DEC.PROPOSAL) < 0.03, 'propuestas seguidas ' + pct(heard / N) + ' ≠ ' + pct(DEC.PROPOSAL));
  const mg = DEC.resolveMods(open0(), plan, 'balanced', new DCS.rng.Rng('TAC-A3m', 0), { role: 'mid', authority: 0, mode: 'manager', attrs: {} });
  ok(mg.events.some(e => /roshan(Win|Lose)/.test(e.k)) && mg.events.some(e => /lane/.test(e.k)) && !mg.events.some(e => /proposal/.test(e.k)) && mg.mods.us === 1.2, 'manager: no ordena táctica, línea o foco');
  /* ordena, no ejecuta: con la misma orden, la línea sale según la mecánica del jugador */
  const mgWin = mech => { let w = 0; for (let i = 0; i < 2000; i++) { const r = DEC.resolveMods(open0(), P({ lane: 'press' }), 'balanced', new DCS.rng.Rng('TAC-A3e|' + i, 0), { role: 'mid', authority: 0, mode: 'manager', attrs: { mech, sense: 60 }, comfort: 50 }); w += r.events.some(e => /lanePressWin/.test(e.k)) ? 1 : 0; } return w / 2000; };
  const mgHi = mgWin(85), mgLo = mgWin(40);
  ok(mgHi > mgLo + 0.1, 'manager: la ejecución no depende del jugador ' + pct(mgHi) + ' vs ' + pct(mgLo));
  out.push('manager línea mec 85/40 ' + pct(mgHi) + '/' + pct(mgLo));
  ok(Object.keys(DEC.OPTIONS).every(k => DEC.KIND[k] === 'tactical' || DEC.KIND[k] === 'individual'), 'decisión sin tipo táctico/individual');
  /* el draft ya aplica su autoridad en DRAFT-01: aquí no se filtra otra vez */
  for (let i = 0; i < 200; i++) {
    const d = DEC.resolveMods(open0(), P({ draft: 'early' }), 'late', new DCS.rng.Rng('TAC-A3d|' + i, 0), { role: 'mid', authority: 0.35, attrs: {} });
    ok(d.events.some(e => /draftCounter/.test(e.k)) && !d.events.some(e => /proposalIgnored/.test(e.k)), 'autoridad del draft duplicada');
  }
  out.push('propuestas seguidas ' + pct(heard / N));
}

/* A4 · ventaja: cerrar ayuda al favorito, arriesgar al que va por detrás; más remontadas */
{
  const N = 6000;
  const rate = (lv, opp, tempo) => {
    let w = 0, cb = 0;
    const mods = tempo ? DEC.resolveMods(open0(lv, opp), P({ tempo }), 'balanced', new DCS.rng.Rng('t', 0), { authority: 1 }).mods : null;
    for (let i = 0; i < N; i++) {
      const r = M.simulateTeamMap(new DCS.rng.Rng('TAC-A4|' + i, 0), { teamLevel: lv, oppLevel: opp, mods });
      w += r.win ? 1 : 0; cb += r.phases.comeback ? 1 : 0;
    }
    return { w: w / N, cb: cb / N };
  };
  const fa = rate(66, 60), fs = rate(66, 60, 'secure'), ug = rate(54, 60, 'gamble'), ua = rate(54, 60);
  ok(fs.w > fa.w + 0.01, 'cerrar no ayuda al favorito ' + pct(fa.w) + ' → ' + pct(fs.w));
  ok(ug.w > ua.w + 0.01, 'arriesgar no ayuda al que va por detrás ' + pct(ua.w) + ' → ' + pct(ug.w));
  ok(rate(60, 60, 'gamble').cb > rate(60, 60, 'secure').cb, 'arriesgar no da más remontadas');
  ok(rate(66, 60, 'gamble').w < fa.w, 'arriesgar siendo favorito no cuesta');
  out.push('cerrar favorito ' + pct(fa.w) + '→' + pct(fs.w) + ', arriesgar underdog ' + pct(ua.w) + '→' + pct(ug.w));
}

/* A5 · topes, sin 0/100 % y simulación rápida */
{
  const O = DEC.OPTIONS, r = new DCS.rng.Rng('TAC-A5', 0);
  const t0 = Date.now();
  for (let i = 0; i < 4000; i++) {
    const plan = {};
    Object.keys(O).forEach(k => (plan[k] = r.pick(O[k])));
    const cx = { us: side({ sense: r.int(30, 90), mech: r.int(30, 90), ment: r.int(30, 90) }), them: side(), role: r.pick(D.ROLE_LIST), attrs: { mech: r.int(30, 90), sense: r.int(30, 90) }, comfort: r.int(0, 100), authority: r.pick([1, 0.35]) };
    const rm = DEC.resolveMods(open0(r.int(40, 80), 60), plan, r.pick(['early', 'late', 'balanced']), new DCS.rng.Rng('TAC-A5|' + i, 0), cx);
    if (!rm.mods) continue;
    ok(Math.abs(rm.mods.dp) <= DEC.CAP + 1e-12, '|dp| > tope');
    ['early', 'mid', 'late'].forEach(k => ok(Math.abs(rm.mods.phase[k]) <= DEC.PHASE_CAP + 1e-12, 'fase ' + k + ' por encima del tope'));
    M.simulateTeamMap(new DCS.rng.Rng('TAC-A5m|' + i, 0), { teamLevel: 60, oppLevel: 60, mods: rm.mods });
  }
  const ms = Date.now() - t0;
  ok(ms < 3000, '4000 decisiones + mapas tardan ' + ms + ' ms');
  /* extremos: ninguna combinación decide el mapa sola */
  [[{ roshan: 'contest', hg: 'force', lane: 'press', tempo: 'gamble', draft: 'early', focus: 'obj' }], [{ roshan: 'cede', lane: 'safe', tempo: 'secure', draft: 'late', focus: 'farm' }]].forEach(([pl]) => {
    let w = 0;
    for (let i = 0; i < 400; i++) {
      const rm = DEC.resolveMods(open0(), P(pl), 'balanced', new DCS.rng.Rng('TAC-A5x|' + i, 0), { role: 'mid', attrs: { mech: 99, sense: 99 }, comfort: 100, authority: 1, us: side({ sense: 99, mech: 99, ment: 99 }), them: side() });
      w += M.simulateTeamMap(new DCS.rng.Rng('TAC-A5y|' + i, 0), { teamLevel: 60, oppLevel: 60, mods: rm.mods }).win ? 1 : 0;
    }
    ok(w > 0 && w < 400, 'combinación extrema decide siempre el mapa: ' + w + '/400');
  });
  out.push('4000 planes ' + ms + ' ms');
}

/* A6 · carrera real: plan con línea y ventaja, determinista y visible (ES/EN) */
{
  const s = DCS.store.newState({ seed: 'TAC-6', name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'pos5', archetype: 'mechanical' });
  G.state = s;
  const team0 = s.world.teams.find(t => t.tier === 2 && t.region === s.player.region) || s.world.teams.find(t => t.tier === 2);
  E.market.acceptOffer(s, { id: 'force-tac', teamId: team0.id, teamName: team0.name, region: team0.region,
    tier: team0.tier, role: s.player.role, years: 2, salary: 40000, expectation: team0.expectation });
  s.offers = [];
  const inLive = st => st.pending && st.pending.type === 'tournament' && st.season.liveTour && !st.season.liveTour.done;
  let g = 0;
  while (!inLive(s) && g++ < 4000) {
    if (s.pending) {
      const t = s.pending.type;
      if (t === 'event') E.season.resolvePendingEvent(s, 0);
      else if (t === 'wealth') E.finance.resolveSpecial(s, false);
      else { s.pending = null; s.career.lastRetirementPrompt = s.year; }
      continue;
    }
    const o = E.season.advance(s);
    if (o && o.blocked && o.reason === 'offers' && s.offers.length) { E.market.acceptOffer(s, s.offers.slice().sort((a, b) => b.salary - a.salary)[0]); s.offers = []; }
  }
  ok(inLive(s), 'no se llegó a un torneo en vivo');
  DCS.runtime.sync(s);
  const S0 = JSON.stringify(s);
  const load = () => { localStorage.setItem(DCS.store.KEY, S0); G.state = DCS.store.load(); return G.state; };
  const play = () => {
    load();
    ok(G.setPlan('lane', 'press') === false, 'setPlan acepta presionar la línea a un pos 5');
    ok(G.setPlan('lane', 'rotate') && G.setPlan('tempo', 'secure') && G.setPlan('roshan', 'contest'), 'setPlan rechaza un plan válido');
    const n0 = G.state.season.liveTour.seriesPlayed;
    for (let k = 0; k < 8 && G.state.season.liveTour.seriesPlayed === n0 && !G.state.season.liveTour.done; k++) G.playMap();
    DCS.runtime.sync(G.state);
    return G.state.season.liveTour.log.slice(-1)[0];
  };
  const a = play(), b = play();
  ok(JSON.stringify(a) === JSON.stringify(b), 'serie con plan táctico no determinista');
  const evs = [].concat.apply([], (a.dec || []).map(l => l.map(e => e.k)));
  ok(evs.some(k => /laneRotate/.test(k)), 'la serie no registra la línea: ' + evs.join());
  const captain = E.draft.draftAuthority(G.state, E.world.getTeam(G.state, G.state.player.teamId)) >= 1;
  ok(evs.some(k => (captain ? /tempoSecure/ : /tempoSecure|proposalIgnored/).test(k)), 'la serie no registra la orden táctica ni la propuesta: ' + evs.join());
  /* panel: línea filtrada por posición, tipo de decisión visible */
  load();
  const live = G.state.season.liveTour;
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const html = DCS.ui.c.decisionPanel(live, null);
    ok(/data-key="lane" data-val="rotate"/.test(html) && !/data-key="lane" data-val="press"/.test(html), lang + ': la línea no se filtra por posición');
    ok(/data-key="tempo" data-val="secure"/.test(html) && !/dec\.(label|opt|kind)/.test(html), lang + ': panel sin ventaja o sin traducir');
    ok(html.indexOf(DCS.i18n.t('dec.kind.individual')) >= 0, lang + ': no distingue la ejecución individual');
    ok(captain || html.indexOf(DCS.i18n.t('dec.kind.proposal', { pct: 35 })) >= 0, lang + ': sin capitanía no avisa de que es una propuesta');
  });
  DCS.i18n.setLang('es', { render: false });
  out.push('serie real pos 5: ' + evs.length + ' eventos');
}

console.log('OK: tácticas — FIX-06 Roshan/HG por atributos, química, composición y marcador (20-80 %), línea por posición y ejecución, capitán/propuesta/manager, gestión de ventaja según el marcador, topes y rapidez, carrera determinista y panel ES/EN: ' + out.join('; '));
