'use strict';
/* CORE-05: mapa por fases (draft → early → mid → late) sobre dist/index.html.
   `node tools/phases-test.js`. Semillas fijas; exit 1 al fallar.
   A1 determinista y sin state · A2 cada fase condiciona la siguiente y hay
   remontadas · A3 calibración pWin ≈ victorias reales entre niveles ·
   A4 cada factor mueve el resultado en su sentido · A5 los atributos
   cambian la fase fuerte, no el total · A6 series: el favorito gana más
   en BO3/BO5, nunca siempre · A7 mismo adaptador para IA y protagonista. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const M = DCS.engine.match, W = DCS.engine.world, Rng = DCS.rng.Rng;
function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const pp = x => (x * 100).toFixed(1) + '%';
const N = 3000;
/* win rate con números aleatorios comunes (misma semilla i en cada brazo) */
function rate(ctx, tag, n) {
  let w = 0, pw = 0;
  for (let i = 0; i < (n || N); i++) { const r = M.simulateTeamMap(new Rng(tag + '|' + i, 0), ctx); w += r.win; pw += r.pWin; }
  return { w: w / (n || N), p: pw / (n || N) };
}
const BASE = { mech: 65, sense: 65, ment: 65, form: 50, fatigue: 0, mastery: 50, chemistry: 55, style: 'balanced' };
const side = o => Object.assign({}, BASE, o);

/* A1 determinista, sin state, sin mutar ctx */
const trap = new Proxy({}, { get() { throw new Error('FALLO A1: la ruta neutral leyó state'); } });
const saved = DCS.game.state; DCS.game.state = trap;
try {
  for (let i = 0; i < 50; i++) {
    const ctx = { teamLevel: 55 + i % 20, oppLevel: 65, prestige: [null, 6, 8, 10][i % 4], us: side({ form: 40 + i }), them: side({ style: 'late' }) };
    const before = JSON.stringify(ctx);
    const a = M.simulateTeamMap(new Rng('A1|' + i, 0), ctx);
    ok(JSON.stringify(ctx) === before, 'A1: ctx mutado');
    ok(JSON.stringify(a) === JSON.stringify(M.simulateTeamMap(new Rng('A1|' + i, 0), ctx)), 'A1: no determinista');
    ok(a.phases.lead.length === 4 && a.phases.err.length === 3, 'A1: fases incompletas');
    ok(a.win === (a.phases.lead[3] > 0), 'A1: el ganador no sale de la ventaja final');
  }
} finally { DCS.game.state = saved; }

/* A2 cada fase condiciona la siguiente; remontadas coherentes */
{
  const cnt = [0, 0, 0, 0], won = [0, 0, 0, 0];
  let comebacks = 0, cbLate = 0, cbEarly = 0, behindLate = 0, behindEarly = 0;
  for (let i = 0; i < N; i++) {
    const r = M.simulateTeamMap(new Rng('A2|' + i, 0), { teamLevel: 62, oppLevel: 62, us: side({}), them: side({}) });
    r.phases.lead.forEach((l, k) => { if (l > 0) { cnt[k]++; if (r.win) won[k]++; } });
    if (r.phases.comeback) comebacks++;
    /* quien va detrás tras mid remonta más con composición tardía */
    const L = M.simulateTeamMap(new Rng('A2|' + i, 0), { teamLevel: 62, oppLevel: 62, us: side({ style: 'late' }), them: side({ style: 'late' }) });
    const E = M.simulateTeamMap(new Rng('A2|' + i, 0), { teamLevel: 62, oppLevel: 62, us: side({ style: 'early' }), them: side({ style: 'late' }) });
    if (L.phases.lead[2] < 0) { behindLate++; if (L.win) cbLate++; }
    if (E.phases.lead[2] < 0) { behindEarly++; if (E.win) cbEarly++; }
  }
  const cond = won.map((w, k) => w / cnt[k]);
  ok(cond[0] > 0.5 && cond[1] > cond[0] && cond[2] > cond[1] && cond[3] === 1, 'A2: la ventaja no se arrastra ' + cond.map(pp).join(' '));
  const cbr = comebacks / N;
  ok(cbr > 0.05 && cbr < 0.3, 'A2: remontadas fuera de rango ' + pp(cbr));
  var A2 = 'P(gana|delante) draft ' + pp(cond[0]) + ' · early ' + pp(cond[1]) + ' · mid ' + pp(cond[2]) + ' · remontadas ' + pp(cbr);
  /* espejo late-vs-late frente a early-vs-late (el early tiene además el counter): la composición tardía remonta más */
  ok(cbLate / behindLate > cbEarly / behindEarly, 'A2: la composición tardía no remonta más (' + pp(cbLate / behindLate) + ' vs ' + pp(cbEarly / behindEarly) + ')');
}

/* A3 calibración entre niveles (prestige 6, 8 y 10) */
const A3 = [];
[6, 8, 10].forEach(prestige => {
  let prev = -1;
  [0, 4, 8, 12, 16, 24].forEach(gap => {
    const r = rate({ teamLevel: 60 + gap, oppLevel: 60, prestige, us: side({}), them: side({}) }, 'A3|' + prestige + '|' + gap);
    ok(Math.abs(r.w - r.p) < 0.025, 'A3: descalibrado prestige ' + prestige + ' gap ' + gap + ': real ' + pp(r.w) + ' vs pWin ' + pp(r.p));
    ok(r.w > prev, 'A3: no monótono en gap ' + gap);
    if (gap === 0) ok(Math.abs(r.w - 0.5) < 0.03, 'A3: igualdad sesgada ' + pp(r.w));
    if (gap === 24) { ok(r.w < 0.93, 'A3: el favorito gana casi siempre ' + pp(r.w)); A3.push('p' + prestige + ' +24 → ' + pp(r.w)); }
    prev = r.w;
  });
});

/* A4 cada factor mueve el resultado en su sentido (rival igual, CRN) */
const ctx0 = { teamLevel: 62, oppLevel: 62, prestige: 10 };
const ref = rate(Object.assign({ us: side({}), them: side({}) }, ctx0), 'A4').w;
const effects = {
  'forma 70': side({ form: 70 }), 'fatiga 40': side({ fatigue: 40 }), 'dominio 70': side({ mastery: 70 }),
  'mentalidad 80 (TI)': side({ ment: 80, mech: 57.5, sense: 57.5 }), 'química 30': side({ chemistry: 30 })
};
const A4 = [];
const sign = { 'forma 70': 1, 'fatiga 40': -1, 'dominio 70': 1, 'mentalidad 80 (TI)': 1 };
Object.keys(effects).forEach(k => {
  const d = rate(Object.assign({ us: effects[k], them: side({}) }, ctx0), 'A4').w - ref;
  A4.push(k + ' ' + (d >= 0 ? '+' : '') + pp(d));
  if (sign[k]) ok(d * sign[k] > 0.015, 'A4: ' + k + ' no mueve > 1,5 pp (' + pp(d) + ')');
});
/* la química ya está en el nivel (lineupStrength): aquí solo cambia los errores, no el total */
const dChem = rate(Object.assign({ us: effects['química 30'], them: side({}) }, ctx0), 'A4').w - ref;
ok(Math.abs(dChem) < 0.025, 'A4: la química cuenta doble (' + pp(dChem) + ')');
/* la mentalidad solo pesa bajo presión */
const dMentLow = rate({ teamLevel: 62, oppLevel: 62, prestige: 5, us: effects['mentalidad 80 (TI)'], them: side({}) }, 'A4').w - rate({ teamLevel: 62, oppLevel: 62, prestige: 5, us: side({}), them: side({}) }, 'A4').w;
ok(Math.abs(dMentLow) < 0.025, 'A4: la mentalidad pesa sin presión (' + pp(dMentLow) + ')');
/* counter cíclico: early > late > balanced > early */
[['early', 'late'], ['late', 'balanced'], ['balanced', 'early']].forEach(([a, b]) => {
  const d = rate(Object.assign({ us: side({ style: a }), them: side({ style: b }) }, ctx0), 'A4c').w - 0.5;
  ok(d > 0.01, 'A4: ' + a + ' no gana a ' + b + ' (' + pp(d) + ')');
});

/* A5 mecánica fuerte en early, táctica en mid; el total casi no cambia */
{
  const mech = side({ mech: 75, sense: 60, ment: 60 }), smart = side({ mech: 60, sense: 75, ment: 60 });
  let mE = 0, sE = 0, mW = 0, sW = 0;
  for (let i = 0; i < N; i++) {
    const a = M.simulateTeamMap(new Rng('A5|' + i, 0), { teamLevel: 62, oppLevel: 62, us: mech, them: side({}) });
    const b = M.simulateTeamMap(new Rng('A5|' + i, 0), { teamLevel: 62, oppLevel: 62, us: smart, them: side({}) });
    mE += a.phases.lead[1] > 0; sE += b.phases.lead[1] > 0; mW += a.win; sW += b.win;
  }
  ok(mE > sE + N * 0.01, 'A5: la mecánica no da ventaja en early (' + mE + ' vs ' + sE + ')');
  ok(Math.abs(mW - sW) / N < 0.03, 'A5: el perfil de atributos cambia el total (' + pp((mW - sW) / N) + ')');
  var A5 = 'early delante mecánico ' + pp(mE / N) + ' vs táctico ' + pp(sE / N);
}

/* A6 series entre niveles: el favorito gana más en BO3/BO5, nunca siempre */
const A6 = [];
[3, 8].forEach(gap => {
  const w = {};
  ['bo1', 'bo3', 'bo5'].forEach(format => {
    let s = 0;
    for (let i = 0; i < 1500; i++) s += M.simulateTeamSeries(new Rng('A6|' + gap + format + i, 0), { teamLevel: 60 + gap, oppLevel: 60, format, prestige: 8, us: side({}), them: side({}) }).won;
    w[format] = s / 1500;
  });
  ok(w.bo1 > 0.5 && w.bo3 > w.bo1 && w.bo5 > w.bo3 - 0.01, 'A6: el formato no amplifica al favorito (gap ' + gap + ')');
  ok(w.bo5 < 0.97, 'A6: resultado predeterminado en BO5 (' + pp(w.bo5) + ')');
  A6.push('+' + gap + ' BO1 ' + pp(w.bo1) + ' / BO3 ' + pp(w.bo3) + ' / BO5 ' + pp(w.bo5));
});

/* A7 mismo adaptador para IA y protagonista */
{
  const st = DCS.store.newState({ seed: 'PH-7', name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  const ai = st.world.teams.find(t => t.roster.length && !t.roster.some(m => m.isPlayer));
  ok(JSON.stringify(W.teamSide(st, ai)) === JSON.stringify(W.teamSide({ year: st.year, seed: st.seed }, ai)), 'A7: el lado de la IA depende del protagonista');
  const mine = W.getTeam(st, st.player.teamId);
  if (mine) {
    const a = W.teamSide(st, mine);
    st.player.attrs.mech += 20; st.player.fatigue = 50;
    const b = W.teamSide(st, mine);
    ok(b.mech > a.mech && b.fatigue > a.fatigue, 'A7: los atributos/fatiga del protagonista no entran en su equipo');
  }
  ['mech', 'sense', 'ment', 'mastery', 'form', 'chemistry', 'fatigue'].forEach(k => ok(Number.isFinite(W.teamSide(st, ai)[k]), 'A7: lado sin ' + k));
}

console.log(A2 + '\n' + A3.join(' · ') + '\n' + A4.join(' · ') + '\n' + A5 + '\n' + A6.join(' · '));
console.log('OK: phases — determinista, ventaja arrastrada, remontadas, calibrado en 3 prestigios × 6 niveles, factores con signo, formatos y adaptador compartido.');
