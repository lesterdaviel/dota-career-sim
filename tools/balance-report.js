'use strict';
/* BAL-01 (paso A): informe de balance multi-temporada, reproducible y
   comparable entre versiones. Informativo, fuera de qa.sh.

   node tools/balance-report.js [--quick] [--seeds N] [--seasons N]
        [--only career|strategies|manager] [--out f.json]
   node tools/balance-report.js --compare a.json b.json
   DCS_DIST=<otro index.html> node tools/balance-report.js ...  (build antiguo)

   Determinista: semillas fijas BAL-i y MGR-i, sin Math.random; Date solo en
   msTotal, que --compare y la comparación de ejecuciones ignoran.
   Cada métrica lleva n e IC95 (Wilson para tasas; media ± 1,96·sd/√n para
   medias). Lo que un build no tenga sale como «n/d», nunca como excepción.
   exit 1: falta una clave del informe o hay una excepción. */
const fs = require('fs');

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const QUICK = argv.includes('--quick');
const ND = 'n/d';

/* ---------- estadística ---------- */
const Z = 1.96;
function r1(x) { return Math.round(x * 10) / 10; }
function r3(x) { return Math.round(x * 1000) / 1000; }
/* ponytail: wilson/rate/q copiados de tools/progression-test.js:113-121 (no exporta nada; requerirlo ejecutaría el test) */
function wilson(k, n) {
  if (!n) return [0, 0];
  const p = k / n, d = 1 + Z * Z / n, c = p + Z * Z / (2 * n), m = Z * Math.sqrt(p * (1 - p) / n + Z * Z / (4 * n * n));
  return [r1((c - m) / d * 100), r1((c + m) / d * 100)];
}
function rate(k, n) { return { k, n, pct: n ? r1(k * 100 / n) : 0, ic95: wilson(k, n) }; }
function q(v, p) { v = v.slice().sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)] : null; }
/* media con IC95 normal y percentiles; ic95 null si n < 2 (no se compara) */
function mean(v) {
  v = v.filter(x => typeof x === 'number' && isFinite(x));
  const n = v.length;
  if (!n) return { n: 0, mean: null, ic95: null, p10: null, med: null, p90: null, max: null };
  const m = v.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / (n - 1)) : 0;
  const h = Z * sd / Math.sqrt(n);
  return { n, mean: r3(m), ic95: n > 1 ? [r3(m - h), r3(m + h)] : null, p10: r3(q(v, 0.1)), med: r3(q(v, 0.5)), p90: r3(q(v, 0.9)), max: r3(Math.max.apply(null, v)) };
}
function val(o) { return o && typeof o === 'object' ? (o.pct != null ? o.pct : o.mean) : null; }
function overlap(a, b) { return !(a.ic95 && b.ic95) || !(a.ic95[1] < b.ic95[0] || b.ic95[1] < a.ic95[0]); }

/* ---------- A3: --compare (no carga el motor) ---------- */
if (argv.includes('--compare')) {
  const i = argv.indexOf('--compare'), A = JSON.parse(fs.readFileSync(argv[i + 1], 'utf8')), B = JSON.parse(fs.readFileSync(argv[i + 2], 'utf8'));
  const leaves = (o, p, out) => {
    if (o && typeof o === 'object') {
      if ('ic95' in o && typeof o.n === 'number') out[p] = o;
      else Object.keys(o).forEach(k => leaves(o[k], p ? p + '.' + k : k, out));
    } else if (o === ND || (typeof o === 'string' && o.indexOf(ND) === 0)) out[p] = ND;
    return out;
  };
  const la = leaves(A, '', {}), lb = leaves(B, '', {});
  let comp = 0, conc = 0, nd = 0;
  Object.keys(Object.assign({}, la, lb)).sort().forEach(k => {
    const a = la[k], b = lb[k];
    if (!a || !b || a === ND || b === ND) { nd++; console.log('n/d          ' + k + '  (' + [a === ND || !a ? 'A' : '', b === ND || !b ? 'B' : ''].filter(Boolean).join('+') + ' sin dato)'); return; }
    if (!a.n || !b.n || !a.ic95 || !b.ic95) return;
    comp++;
    const c = !overlap(a, b);
    if (c) conc++;
    console.log((c ? 'CONCLUYENTE  ' : '             ') + k + '  ' + val(a) + ' -> ' + val(b) + '  (delta ' + r3(val(b) - val(a)) +
      ', IC95 ' + JSON.stringify(a.ic95) + ' vs ' + JSON.stringify(b.ic95) + ', n ' + a.n + '/' + b.n + ')');
  });
  console.log('COMPARE: ' + comp + ' métricas comparadas, ' + conc + ' concluyentes (IC95 sin solapar), ' + nd + ' n/d. A=' + argv[i + 1] + ' B=' + argv[i + 2]);
  process.exit(0);
}

/* ---------- motor ---------- */
const t0 = Date.now();
global.localStorage = { setItem() {}, getItem() { return null; }, removeItem() {} };
const DIST = require('./load-dist.js').DIST;
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, P = E.progression, F = E.finance;
const SEEDS = Math.max(2, Number(arg('--seeds')) || (QUICK ? 40 : 80));
const SEASONS = Math.max(2, Number(arg('--seasons')) || (QUICK ? 12 : 16));
const MGR_SEEDS = QUICK ? 2 : 3, MGR_SEASONS = 12;
const ONLY = arg('--only', null);
const REGIONS = ['weu', 'eeu', 'cn', 'sea', 'na', 'sa'];
const ROLES = ['carry', 'mid', 'offlane', 'pos4', 'pos5'];
const ARCHS = ['mechanical', 'smart', 'aggressive', 'consistent', 'leader'];
const MECH = ['mech', 'pool'], TAC = ['sense', 'team', 'adapt', 'lead']; /* = MECH_GROUP/TAC_GROUP de LEGACY-01 */

/* ponytail: newCareer copiado de progression-test.js:36, pero el arquetipo
   rota con floor(i/5): allí rol y arquetipo van ligados (i%5) y no se pueden separar */
function newCareer(i) {
  return DCS.store.newState({ seed: 'BAL-' + i, name: 'T', nick: 't', nationality: 'España',
    region: REGIONS[i % 6], role: ROLES[i % 5], archetype: ARCHS[Math.floor(i / 5) % 5] });
}
function curTier(s) {
  const t = s.player.teamId && s.world.teams.find(x => x.id === s.player.teamId);
  if (t) return t.tier;
  const h = (s.history || []).filter(x => x.tier).pop();
  return h ? h.tier : 3;
}
/* política de ofertas del mercado: base = la mejor pagada (la de progression-test) */
function pick(offers, policy, s) {
  const bySal = (a, b) => b.salary - a.salary;
  if (policy === 'tier') return offers.slice().sort((a, b) => ((a.tier || 9) - (b.tier || 9)) || bySal(a, b))[0];
  if (policy === 'same') { const c = curTier(s), same = offers.filter(o => o.tier === c); return (same.length ? same : offers).slice().sort(bySal)[0]; }
  return offers.slice().sort(bySal)[0];
}

/* ponytail: bucle de progression-test.js:54 (play) con ganchos de estrategia y
   tope de temporadas; nunca retira. onYear(prevYear) al cambiar de año. */
function play(s, st, onYear) {
  DCS.game.state = s;
  let g = 0, y0 = s.year, comYear = null;
  while (!s.finished && g++ < 4000 && s.history.length < SEASONS) {
    if (s.year !== y0) { if (onYear) onYear(y0); y0 = s.year; }
    if (st.plan && P.planWindow(s) && s.player.trainingPlan !== st.plan) P.setTrainingPlan(s, st.plan);
    if (st.econ && P.planWindow(s) && comYear !== s.year) { comYear = s.year; F.offersFor(s).slice().forEach(o => F.acceptDeal(s, o.id)); }
    if (st.rest && E.mind.restInfo(s).available) E.mind.rest(s);
    if (s.pending) {
      const t = s.pending.type;
      if (t === 'event') E.season.resolvePendingEvent(s, 0);
      else if (t === 'wealth') E.finance.resolveSpecial(s, false);
      else if (t === 'tournament') { E.season.playLive(s, true); s.pending = null; if (s.season.liveTour && s.season.liveTour.done) E.season.continueCompetition(s); }
      else { s.pending = null; s.career.lastRetirementPrompt = s.year; }
      continue;
    }
    const o = E.season.advance(s);
    if (o && o.blocked && o.reason === 'offers' && s.offers.length) { E.market.acceptOffer(s, pick(s.offers, st.offer, s)); s.offers = []; }
  }
  if (onYear && s.year !== y0) onYear(y0);
  return s;
}

function played(h) { return (h.stints || []).some(x => x.acc && x.acc.maps > 0); }
function grp(a, keys) { if (!a) return null; const v = keys.map(k => a[k]).filter(x => typeof x === 'number'); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; }
function row(s, i, pot) {
  const h = s.history || [], c = s.career || {}, e = c.earnings || {};
  const iT1 = h.findIndex(x => x.tier === 1), iT2 = h.findIndex(x => x.tier === 1 || x.tier === 2);
  const logs = [];
  h.forEach(x => (x.tournaments || []).forEach(t => (t.log || []).forEach(l => logs.push(l))));
  const multi = logs.filter(l => typeof l.maps === 'string' && l.maps.length > 1);
  return {
    i, role: ROLES[i % 5], arch: ARCHS[Math.floor(i / 5) % 5], region: REGIONS[i % 6], pot,
    t2: iT2 >= 0, t1: iT1 >= 0, yT2: iT2 >= 0 ? iT2 + 1 : null, yT1: iT1 >= 0 ? iT1 + 1 : null,
    seasons: h.length, idle: h.filter(x => !played(x)).length,
    tiers: h.map(x => (played(x) && x.tier) || 0),
    sW: c.seriesWon || 0, sP: c.seriesPlayed || 0,
    titles: Array.isArray(c.titles) ? c.titles.length : (c.titles || 0),
    peak: s.player.peakOverall || 0,
    earn: (e.salary || 0) + (e.prize || 0) + (e.other || 0) + ((s.wealth && s.wealth.com && s.wealth.com.earned) || 0),
    ages: h.map(x => ({ age: x.age, ov: x.overallEnd, mech: grp(x.attrsEnd, MECH), tac: grp(x.attrsEnd, TAC) })),
    cbN: multi.filter(l => l.maps[0] === 'L').length, cbK: multi.filter(l => l.maps[0] === 'L' && l.won === true).length,
    blN: multi.filter(l => l.maps[0] === 'W').length, blK: multi.filter(l => l.maps[0] === 'W' && l.won === false).length,
    draft: logs.filter(l => l.dec).length
  };
}

/* mundo: foto al cerrar cada año (solo en la carrera base) */
function worldSnap(s, y) {
  const tiers = {};
  [1, 2, 3].forEach(t => {
    const teams = s.world.teams.filter(x => x.tier === t);
    const npc = [].concat.apply([], teams.map(x => x.roster.filter(m => !m.isPlayer)));
    const sal = npc.map(m => m.contract && m.contract.salary).filter(x => typeof x === 'number');
    const pr = teams.map(x => x.econ && x.econ.y === y ? x.econ.prize : null).filter(x => typeof x === 'number');
    tiers[t] = { sal: sal.length ? sal.reduce((a, b) => a + b, 0) / sal.length : null,
      rat: npc.length ? npc.reduce((a, m) => a + m.rating, 0) / npc.length : null,
      prize: pr.length ? pr.reduce((a, b) => a + b, 0) / pr.length : null };
  });
  const titles = {};
  let rk = false;
  s.world.teams.forEach(t => { if (t.rk && Array.isArray(t.rk.titles)) { rk = true; t.rk.titles.forEach(x => { if (x.y === y) titles[t.id] = (titles[t.id] || 0) + 1; }); } });
  return { tiers, titles: rk ? titles : null };
}

function runCareer(i, st, withWorld) {
  const s = newCareer(i), pot = s.player.potential, snaps = [];
  play(s, st, withWorld ? y => snaps.push(worldSnap(s, y)) : null);
  const out = row(s, i, pot);
  if (withWorld) {
    out.snaps = snaps;
    const mob = {};
    s.world.teams.forEach(t => {
      const ys = Object.keys(t.tierHistory || {}).map(Number).sort((a, b) => a - b);
      for (let k = 1; k < ys.length; k++) if (ys[k] === ys[k - 1] + 1) { const key = t.tierHistory[ys[k - 1]] + '>' + t.tierHistory[ys[k]]; mob[key] = (mob[key] || 0) + 1; }
    });
    out.mob = mob;
  }
  return out;
}

/* ---------- A2: dimensiones de carrera ---------- */
function careerDims(rows) {
  const n = rows.length, seasons = rows.reduce((a, r) => a + r.seasons, 0);
  const t1rate = rs => rate(rs.filter(r => r.t1).length, rs.length);
  const by = (k, keys) => { const o = {}; keys.forEach(v => (o[v] = { t1: t1rate(rows.filter(r => r[k] === v)), t2: rate(rows.filter(r => r[k] === v && r.t2).length, rows.filter(r => r[k] === v).length) })); return o; };
  const pots = rows.map(r => r.pot).filter(x => typeof x === 'number');
  const c1 = q(pots, 1 / 3), c2 = q(pots, 2 / 3);
  const potB = r => typeof r.pot !== 'number' ? null : r.pot <= c1 ? 'bajo' : r.pot <= c2 ? 'medio' : 'alto';
  rows.forEach(r => (r.potB = potB(r)));
  const tierDist = {};
  [[1, 'T1'], [2, 'T2'], [3, 'T3'], [0, 'sinEquipo']].forEach(([t, k]) => (tierDist[k] = rate(rows.reduce((a, r) => a + r.tiers.filter(x => x === t).length, 0), seasons)));
  const ageCurve = {};
  [[16, 20], [21, 23], [24, 26], [27, 29], [30, 32], [33, 99]].forEach(([a, b]) => {
    const pts = [].concat.apply([], rows.map(r => r.ages.filter(x => x.age >= a && x.age <= b)));
    const mech = mean(pts.map(x => x.mech)), tac = mean(pts.map(x => x.tac));
    ageCurve[a + '-' + (b === 99 ? '+' : b)] = { overall: mean(pts.map(x => x.ov)), mech: mech.n ? mech : ND, tac: tac.n ? tac : ND };
  });
  /* inflación: media entre semillas del primer año cerrado frente al último */
  const inflation = {};
  [1, 2, 3].forEach(t => {
    const first = rows.map(r => r.snaps[0] && r.snaps[0].tiers[t]), last = rows.map(r => r.snaps.length && r.snaps[r.snaps.length - 1].tiers[t]);
    const o = { years: rows[0].snaps.length };
    ['sal', 'rat', 'prize'].forEach(k => {
      const a = mean(first.map(x => x && x[k])), b = mean(last.map(x => x && x[k]));
      o[k] = a.n && b.n ? { first: a, last: b, ratio: r3(b.mean / a.mean) } : ND;
    });
    o.byYear = rows[0].snaps.map((_, y) => ({ sal: r1(mean(rows.map(r => r.snaps[y] && r.snaps[y].tiers[t].sal)).mean || 0), rat: r1(mean(rows.map(r => r.snaps[y] && r.snaps[y].tiers[t].rat)).mean || 0) }));
    inflation['T' + t] = o;
  });
  const mobility = { matrix: {} };
  rows.forEach(r => Object.keys(r.mob).forEach(k => (mobility.matrix[k] = (mobility.matrix[k] || 0) + r.mob[k])));
  [1, 2, 3].forEach(t => {
    const from = Object.keys(mobility.matrix).filter(k => k.split('>')[0] === String(t)), tot = from.reduce((a, k) => a + mobility.matrix[k], 0);
    mobility['T' + t] = { up: rate(from.filter(k => +k.split('>')[1] < t).reduce((a, k) => a + mobility.matrix[k], 0), tot),
      down: rate(from.filter(k => +k.split('>')[1] > t).reduce((a, k) => a + mobility.matrix[k], 0), tot) };
  });
  let dominance = ND;
  if (rows.every(r => r.snaps.every(x => x.titles))) {
    const top1 = [], top5 = [], tot = [];
    rows.forEach(r => {
      const c = {};
      r.snaps.forEach(x => Object.keys(x.titles).forEach(id => (c[id] = (c[id] || 0) + x.titles[id])));
      const v = Object.values(c).sort((a, b) => b - a), sum = v.reduce((a, b) => a + b, 0);
      if (!sum) return;
      tot.push(sum); top1.push(100 * v[0] / sum); top5.push(100 * v.slice(0, 5).reduce((a, b) => a + b, 0) / sum);
    });
    dominance = { titlesPerWorld: mean(tot), top1SharePct: mean(top1), top5SharePct: mean(top5),
      note: 'rk.titles guarda 20 por equipo; se cuenta año a año al cerrar cada temporada' };
  }
  const sum = k => rows.reduce((a, r) => a + r[k], 0);
  return {
    n, seasonsCap: SEASONS,
    progression: {
      t2: rate(rows.filter(r => r.t2).length, n), t1: rate(rows.filter(r => r.t1).length, n),
      timeToT2: mean(rows.map(r => r.yT2)), timeToT1: mean(rows.map(r => r.yT1)),
      seriesWin: rate(sum('sW'), sum('sP')), idle: rate(sum('idle'), seasons), tierDist,
      titles: mean(rows.map(r => r.titles)), peakOverall: mean(rows.map(r => r.peak)), earnings: mean(rows.map(r => r.earn))
    },
    ageCurve,
    profiles: { role: by('role', ROLES), archetype: by('arch', ARCHS), region: by('region', REGIONS),
      potential: Object.assign(by('potB', ['bajo', 'medio', 'alto']), { cuts: [c1, c2] }) },
    talents: ND + ' (el motor no expone talentos del jugador; el potencial oculto va en profiles.potential)',
    inflation, mobility, dominance,
    comebacks: { winAfterLosingMap1: rate(sum('cbK'), sum('cbN')), loseAfterWinningMap1: rate(sum('blK'), sum('blN')) },
    draft: sum('draft') ? { seriesWithDecisions: sum('draft') } : ND + ' (la simulación automática no registra decisiones de draft en los logs)'
  };
}

/* ---------- A4: estrategias frente a la base emparejada ---------- */
/* UMBRALES (constantes; no se ajustan a la vista del resultado):
   - DOMINANTE: en al menos una métrica la variante mejora con IC95 sin solapar
     con la base (mismo criterio que --compare), el signo favorable se repite en
     >= MAJORITY de los roles con datos y ninguna otra métrica empeora con IC95
     sin solapar (sin coste).
   - SIN IMPACTO: en TODAS las métricas |delta emparejado| < semiancho del IC95
     de la base (el ruido entre semillas con ese n) y ningún IC95 del delta
     emparejado excluye 0. Si alguno lo excluye: EFECTO PEQUEÑO (real con la
     misma semilla, pero por debajo del ruido entre carreras).
   - EXTREMO: p90/mediana > EXT_RATIO (con mediana > 0) o máximo > EXT_MAX. */
const MAJORITY = 0.6;
const EXT_RATIO = 5;
const EXT_MAX = { titles: 40, peakOverall: 98, earnings: 15e6 }; /* 40 títulos/carrera y 15 M ya superan a los récords reales; overall se acota en ~99 */
const METRICS = [ /* [clave, de row, mayor es mejor] */
  ['t1', r => (r.t1 ? 1 : 0), true], ['yearsT1', r => r.yT1, false], ['titles', r => r.titles, true],
  ['peakOverall', r => r.peak, true], ['earnings', r => r.earn, true]
];
function metricObj(k, rs) { return k === 't1' ? rate(rs.filter(r => r.t1).length, rs.length) : mean(rs.map(METRICS.find(m => m[0] === k)[1])); }
function variants() {
  const v = {};
  const plans = (P && P.TRAINING_PLANS) ? Object.keys(P.TRAINING_PLANS).filter(p => p !== P.DEFAULT_PLAN) : [];
  plans.forEach(p => (v['plan:' + p] = { plan: p }));
  v['offer:tier'] = { offer: 'tier' }; v['offer:same'] = { offer: 'same' };
  v['rest:always'] = E.mind && E.mind.restInfo ? { rest: true } : null;
  v['econ:all'] = F && F.offersFor && F.acceptDeal ? { econ: true } : null;
  return v;
}
function classify(name, base, rows) {
  const res = { n: rows.length, metrics: {}, delta: {}, findings: [] };
  const changed = rows.filter((r, k) => JSON.stringify(r) !== JSON.stringify(base[k])).length;
  res.seedsChanged = rate(changed, rows.length);
  let better = [], worse = [], noise = true, paired = [];
  METRICS.forEach(([k, f, up]) => {
    const a = metricObj(k, base), b = metricObj(k, rows);
    res.metrics[k] = b;
    const d = [];
    rows.forEach((r, j) => { const x = f(r), y = f(base[j]); if (typeof x === 'number' && typeof y === 'number') d.push(x - y); });
    const dm = mean(d);
    if (k === 't1') { dm.mean = r3(dm.mean * 100); dm.ic95 = dm.ic95 && dm.ic95.map(x => r3(x * 100)); }
    res.delta[k] = dm;
    const half = a.ic95 ? (a.ic95[1] - a.ic95[0]) / 2 : 0;
    if (dm.n && Math.abs(dm.mean) > half) noise = false;
    if (dm.ic95 && (dm.ic95[0] > 0 || dm.ic95[1] < 0)) paired.push(k + ' ' + (dm.mean > 0 ? '+' : '') + dm.mean + ' [' + dm.ic95.join(', ') + ']');
    if (a.n && b.n && !overlap(a, b)) (((val(b) > val(a)) === up) ? better : worse).push(k);
  });
  const roleOk = k => {
    const [, f, up] = METRICS.find(m => m[0] === k);
    const signs = ROLES.map(ro => {
      const d = rows.map((r, j) => r.role === ro ? [f(r), f(base[j])] : null).filter(x => x && typeof x[0] === 'number' && typeof x[1] === 'number');
      if (!d.length) return null;
      const s = d.reduce((a, x) => a + x[0] - x[1], 0);
      return up ? s > 0 : s < 0;
    }).filter(x => x !== null);
    return signs.length && signs.filter(Boolean).length / signs.length >= MAJORITY;
  };
  const dom = better.filter(roleOk);
  res.class = dom.length && !worse.length ? 'DOMINANTE' : noise ? (paired.length ? 'EFECTO PEQUEÑO' : 'SIN IMPACTO') : better.length || worse.length ? 'CONCLUYENTE' : 'compromiso';
  res.better = better; res.worse = worse; res.paired = paired;
  if (res.class === 'DOMINANTE') res.findings.push('DOMINANTE en ' + dom.join(',') + ' (IC95 sin solapar, >= ' + MAJORITY * 100 + ' % de roles, sin coste), n=' + rows.length);
  if (noise) res.findings.push(res.class + ': |delta| < semiancho IC95 de la base en todas las métricas, n=' + rows.length + ', semillas con algún cambio ' + changed + '/' + rows.length);
  if (paired.length) res.findings.push('delta emparejado con IC95 que excluye 0: ' + paired.join('; ') + ', n=' + rows.length);
  if (better.length || worse.length) res.findings.push('concluyente (IC95 sin solapar): mejora ' + (better.join(',') || '-') + ' / empeora ' + (worse.join(',') || '-') + ', n=' + rows.length);
  ['titles', 'peakOverall', 'earnings'].forEach(k => {
    const m = res.metrics[k];
    if (!m.n) return;
    const ratio = m.med > 0 ? m.p90 / m.med : null;
    if ((ratio && ratio > EXT_RATIO) || m.max > EXT_MAX[k]) res.findings.push('EXTREMO ' + k + ': p90/mediana ' + (ratio ? r3(ratio) : '-') + ' (umbral ' + EXT_RATIO + '), máx ' + m.max + ' (umbral ' + EXT_MAX[k] + '), n=' + m.n);
  });
  return res;
}

/* ---------- A5: manager ---------- */
/* ponytail: make/invest/STRATS copiados de tools/manager-playtest.js:31-51 (no exporta; requerirlo lo ejecuta) */
function managerReport() {
  const M = E.manager, S = DCS.store, D = DCS.data;
  if (!M || !M.startSeason || !M.closeSeason) return ND;
  const ROLESET = D.ROLE_LIST.slice().sort().join();
  const who = { nick: 'pt', name: 'Playtest' }, PLAN = { aggression: 'early', scaling: 'secure', mapControl: 'press' };
  const make = (seed, choice) => {
    const d = S.newManagerState({ seed, year: 2026 });
    let c = choice;
    if (choice.tier) c = { teamId: M.listOrgs(d.world, choice.region).filter(t => t.tier === choice.tier)[0].id };
    const r = M.takeControl(d, c, who);
    if (!r.ok) throw new Error(seed + ': takeControl ' + JSON.stringify(r));
    return d;
  };
  const invest = s => {
    const team = M.teamOf(s), best = M.marketFor(s, null, 999).filter(x => !x.reason)[0];
    if (best && M.signFreeAgent(s, best.id).ok) { const cur = team.roster.find(m => m.role === best.role); if (cur && best.rating > cur.rating) M.substitute(s, best.id); }
  };
  const STRATS = {
    passive: () => {},
    plan: s => { if (!s.mgrCareer.matchPlan) M.setMatchPlan(s, PLAN); },
    investor: s => { invest(s); if (!s.mgrCareer.matchPlan) M.setMatchPlan(s, PLAN); }
  };
  const ORGS = { 'weu-T1': { region: 'weu', tier: 1 }, 'weu-T2': { region: 'weu', tier: 2 }, 'weu-T3f': { fictional: { name: 'Balance Garage', region: 'weu' } } };
  const out = { seeds: MGR_SEEDS, seasons: MGR_SEASONS };
  Object.keys(STRATS).forEach(st => Object.keys(ORGS).forEach(o => {
    const runs = [];
    for (let k = 0; k < MGR_SEEDS; k++) {
      const s = make('MGR-' + k, ORGS[o]);
      let neg = 0, minCash = Infinity, invalid = 0, rot = 0, titles = 0, rank = null, prev = M.teamOf(s).roster.map(m => m.id);
      for (let y = 0; y < MGR_SEASONS; y++) {
        STRATS[st](s);
        if (!M.startSeason(s).ok) throw new Error(st + '/' + o + ': startSeason');
        let g = 0;
        while (M.playNext(s).ok && g++ < 60);
        const c = M.closeSeason(s);
        if (!c.ok) throw new Error(st + '/' + o + ': closeSeason ' + JSON.stringify(c));
        const team = M.teamOf(s), ids = team.roster.map(m => m.id);
        if (!(team.roster.length === 5 && team.roster.map(m => m.role).sort().join() === ROLESET && M.validLineup(team))) invalid++;
        rot += ids.filter(id => prev.indexOf(id) < 0).length; prev = ids;
        const sm = c.summary;
        if (sm.balanceEnd < 0) neg++;
        minCash = Math.min(minCash, sm.balanceEnd); titles += sm.record.titles; rank = sm.rankEnd;
      }
      runs.push({ cash: s.mgrCareer.finance.balance, minCash, neg, invalid, rot: rot / MGR_SEASONS, titles, rank });
    }
    out[st + '|' + o] = {
      cashEnd: mean(runs.map(r => r.cash)), cashMin: mean(runs.map(r => r.minCash)),
      negSeasons: rate(runs.reduce((a, r) => a + r.neg, 0), runs.length * MGR_SEASONS),
      invalidSeasons: rate(runs.reduce((a, r) => a + r.invalid, 0), runs.length * MGR_SEASONS),
      rotationPerSeason: mean(runs.map(r => r.rot)), titles: mean(runs.map(r => r.titles)), rankEnd: mean(runs.map(r => r.rank))
    };
  }));
  return out;
}

/* ---------- ejecución ---------- */
const REQUIRED = {
  career: ['progression.timeToT2', 'progression.timeToT1', 'progression.seriesWin', 'progression.tierDist', 'progression.idle', 'ageCurve',
    'profiles.role', 'profiles.archetype', 'profiles.region', 'profiles.potential', 'talents', 'inflation', 'mobility', 'dominance', 'comebacks', 'draft'],
  strategies: ['thresholds', 'variants'],
  manager: []
};
const report = { build: require('path').basename(DIST), blocks: DCS.__blocks, params: { seeds: SEEDS, seasons: SEASONS, quick: QUICK, mgrSeeds: MGR_SEEDS, mgrSeasons: MGR_SEASONS } };
const want = k => !ONLY || ONLY === k;
let base = null;
if (want('career') || want('strategies')) {
  base = [];
  for (let i = 0; i < SEEDS; i++) base.push(runCareer(i, { offer: 'salary' }, true));
}
if (want('career')) report.career = careerDims(base);
if (want('strategies')) {
  const strip = r => { const o = Object.assign({}, r); delete o.snaps; delete o.mob; delete o.potB; return o; };
  const b = base.map(strip), V = variants(), out = {};
  Object.keys(V).forEach(name => {
    if (!V[name]) { out[name] = ND; return; }
    const rows = [];
    for (let i = 0; i < SEEDS; i++) rows.push(runCareer(i, Object.assign({ offer: 'salary' }, V[name]), false));
    out[name] = classify(name, b, rows);
  });
  report.strategies = { thresholds: { MAJORITY, EXT_RATIO, EXT_MAX, noise: 'semiancho IC95 de la base', overlap: 'IC95 sin solapar' },
    base: { t1: metricObj('t1', b), yearsT1: metricObj('yearsT1', b), titles: metricObj('titles', b), peakOverall: metricObj('peakOverall', b), earnings: metricObj('earnings', b) },
    variants: out };
}
if (want('manager')) report.manager = managerReport();

/* claves obligatorias (valor o n/d) */
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const missing = [];
Object.keys(REQUIRED).forEach(sec => { if (!want(sec)) return; if (report[sec] === undefined) missing.push(sec); REQUIRED[sec].forEach(p => { if (get(report[sec], p) === undefined) missing.push(sec + '.' + p); }); });
report.msTotal = Date.now() - t0;

/* ---------- salida legible ---------- */
const fmtR = o => (o === ND || typeof o === 'string') ? ND : o.pct != null ? o.pct + '% [' + o.ic95.join('-') + '] k=' + o.k + ' n=' + o.n : o.n ? o.mean + ' [' + (o.ic95 || ['-']).join('-') + '] med ' + o.med + ' p10 ' + o.p10 + ' p90 ' + o.p90 + ' n=' + o.n : 'n=0';
if (report.career) {
  const c = report.career, pr = c.progression;
  console.log('== Carrera base (n=' + c.n + ', tope ' + c.seasonsCap + ' temporadas, oferta mejor pagada, plan por defecto)');
  ['t2', 't1', 'timeToT2', 'timeToT1', 'seriesWin', 'idle', 'titles', 'peakOverall', 'earnings'].forEach(k => console.log('  ' + k + ': ' + fmtR(pr[k])));
  console.log('  tiers por temporada: ' + Object.keys(pr.tierDist).map(k => k + ' ' + fmtR(pr.tierDist[k])).join(' | '));
  ['role', 'archetype', 'region', 'potential'].forEach(d => console.log('  T1 por ' + d + ': ' + Object.keys(c.profiles[d]).filter(k => k !== 'cuts').map(k => k + ' ' + c.profiles[d][k].t1.pct + '% [' + c.profiles[d][k].t1.ic95.join('-') + '] n=' + c.profiles[d][k].t1.n).join(' | ')));
  console.log('  edad: ' + Object.keys(c.ageCurve).map(k => k + ' ov ' + (c.ageCurve[k].overall.mean == null ? '-' : r1(c.ageCurve[k].overall.mean)) + ' mec ' + (c.ageCurve[k].mech === ND ? ND : r1(c.ageCurve[k].mech.mean)) + ' tac ' + (c.ageCurve[k].tac === ND ? ND : r1(c.ageCurve[k].tac.mean))).join(' | '));
  Object.keys(c.inflation).forEach(t => { const x = c.inflation[t]; console.log('  inflación ' + t + ': ' + ['sal', 'rat', 'prize'].map(k => k + ' ' + (x[k] === ND ? ND : Math.round(x[k].first.mean) + '->' + Math.round(x[k].last.mean) + ' (x' + x[k].ratio + ')')).join(', ') + ' en ' + x.years + ' años'); });
  console.log('  movilidad: ' + [1, 2, 3].map(t => 'T' + t + ' sube ' + fmtR(c.mobility['T' + t].up) + ' / baja ' + fmtR(c.mobility['T' + t].down)).join(' | '));
  console.log('  dominio: ' + (c.dominance === ND ? ND : 'top1 ' + fmtR(c.dominance.top1SharePct) + ' | top5 ' + fmtR(c.dominance.top5SharePct)));
  console.log('  remontadas (gana tras perder el mapa 1): ' + fmtR(c.comebacks.winAfterLosingMap1) + ' | pierde tras ganar el mapa 1: ' + fmtR(c.comebacks.loseAfterWinningMap1));
  console.log('  draft: ' + (typeof c.draft === 'string' ? c.draft : JSON.stringify(c.draft)) + ' | talentos: ' + c.talents);
}
if (report.strategies) {
  console.log('== Estrategias (misma semilla que la base; umbrales: mayoría ' + MAJORITY * 100 + ' % de roles, extremo p90/med > ' + EXT_RATIO + ' o máx > ' + JSON.stringify(EXT_MAX) + ')');
  Object.keys(report.strategies.variants).forEach(k => {
    const v = report.strategies.variants[k];
    if (v === ND) { console.log('  ' + k + ': ' + ND); return; }
    console.log('  ' + k + ' -> ' + v.class + ' | ' + METRICS.map(([m]) => m + ' ' + val(v.metrics[m]) + ' (Δ ' + v.delta[m].mean + ' [' + (v.delta[m].ic95 || ['-']).join('-') + '])').join(', ') + ' | semillas cambiadas ' + v.seedsChanged.k + '/' + v.n);
    v.findings.forEach(f => console.log('      HALLAZGO ' + k + ': ' + f));
  });
}
if (report.manager && report.manager !== ND) {
  console.log('== Manager (' + report.manager.seeds + ' semillas × ' + report.manager.seasons + ' temporadas)');
  Object.keys(report.manager).filter(k => k.indexOf('|') > 0).forEach(k => {
    const m = report.manager[k];
    console.log('  ' + k + ': caja final ' + Math.round(m.cashEnd.mean) + ' (mín ' + Math.round(m.cashMin.mean) + '), temporadas en negativo ' + m.negSeasons.pct + '% [' + m.negSeasons.ic95.join('-') + '] n=' + m.negSeasons.n +
      ', inválidas ' + m.invalidSeasons.k + ', rotación ' + r1(m.rotationPerSeason.mean) + '/temp, títulos ' + r1(m.titles.mean) + ', ranking final ' + r1(m.rankEnd.mean) + ' (máx ' + m.rankEnd.max + ')');
  });
} else if (report.manager) console.log('== Manager: ' + ND);

if (arg('--out')) fs.writeFileSync(arg('--out'), JSON.stringify(report, null, 1));
if (missing.length) { console.error('FALLO: faltan claves del informe: ' + missing.join(', ')); process.exit(1); }
console.log('OK: balance-report — ' + report.build + ', ' + SEEDS + ' semillas × ' + SEASONS + ' temporadas, ' + Math.round(report.msTotal / 1000) + ' s');
