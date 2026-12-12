'use strict';
/* POS-01: evaluación por posición sobre dist/index.html.
   `node tools/posperf-test.js`. Semillas fijas; exit 1 al fallar.
   P1 criterios distintos y configurables por posición · P2 la nota sube
   con el nivel en las 5 posiciones · P3 la duración escala los totales y
   no infla la nota · P4 contexto: rival, resultado y héroe · P5 MVP: las 5
   posiciones optan y un pos 5 lo gana sin kills · P6 carrera real en las
   5 posiciones: cada mapa evaluado, historial, progresión, scouting,
   guardado y determinismo. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, M = E.match, PF = E.performance, Rng = DCS.rng.Rng;
function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const ROLES = ['carry', 'mid', 'offlane', 'pos4', 'pos5'];
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const median = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
const line = (role, r, lvl, win, dur) => PF.scaleLine(M.statLineFor({ role, cons: 55 }, r, lvl, win, {}), dur);
const out = [];

/* P1 criterios por posición: 3 ejes propios, datos que su línea genera */
{
  const sets = ROLES.map(role => {
    const axes = PF.AXES[role];
    ok(axes && axes.length === 3, 'P1: ' + role + ' sin 3 ejes');
    const model = DCS.data.ROLES[role].statModel;
    axes.forEach(a => a.keys.forEach(([k, w]) => ok((k === 'kda' || model[k]) && w > 0, 'P1: ' + role + '.' + a.id + ' usa ' + k + ' que su línea no genera')));
    return axes.map(a => a.id).join(',');
  });
  ok(new Set(sets).size === 5, 'P1: dos posiciones comparten criterios (' + sets.join(' / ') + ')');
  const keysOf = role => new Set(PF.AXES[role].flatMap(a => a.keys.map(k => k[0])));
  ok(keysOf('carry').has('gpm') && !keysOf('pos5').has('gpm'), 'P1: el pos 5 se juzga por farm');
  ok(keysOf('pos5').has('obsWards') && !keysOf('carry').has('obsWards'), 'P1: el carry se juzga por wards');
  out.push('criterios: ' + sets.join(' | '));
}

/* P2 la nota sube con el nivel (las 5) */
{
  ROLES.forEach(role => {
    const at = lvl => avg(Array.from({ length: 1500 }, (_, i) => PF.mapEval(role, line(role, new Rng('P2|' + role + '|' + i, 0), lvl, i % 2 === 0, 38), { dur: 38, win: i % 2 === 0 }).s));
    const lo = at(45), hi = at(80);
    ok(hi - lo >= 8, 'P2: ' + role + ' nota apenas cambia con el nivel (' + lo.toFixed(1) + ' → ' + hi.toFixed(1) + ')');
    ok(lo > 35 && hi < 92, 'P2: ' + role + ' nota fuera de escala (' + lo.toFixed(1) + '/' + hi.toFixed(1) + ')');
  });
}

/* P3 duración: totales proporcionales, nota estable */
{
  ROLES.forEach(role => {
    const a = line(role, new Rng('P3|' + role, 0), 65, true, 26), b = line(role, new Rng('P3|' + role, 0), 65, true, 50);
    ok(b.deaths > a.deaths && Math.abs(b.gpm - a.gpm) < 1e-9 && Math.abs(b.killPart - a.killPart) < 1e-9, 'P3: ' + role + ' escala mal (totales o ritmos)');
    const ea = PF.mapEval(role, a, { dur: 26, win: true }), eb = PF.mapEval(role, b, { dur: 50, win: true });
    ok(Math.abs(ea.s - eb.s) <= 1, 'P3: ' + role + ' la duración cambia la nota (' + ea.s + ' vs ' + eb.s + ')');
  });
  const durs = Array.from({ length: 3000 }, (_, i) => PF.mapDuration(M.simulateTeamMap(new Rng('P3d|' + i, 0), { teamLevel: 58 + i % 20, oppLevel: 66, us: { style: ['early', 'late', 'balanced'][i % 3] }, them: { style: 'balanced' } }).phases));
  ok(Math.abs(avg(durs) - PF.DUR_REF) < 2 && Math.min(...durs) >= 22 && Math.max(...durs) <= 62, 'P3: duración media ' + avg(durs).toFixed(1) + ' lejos de DUR_REF');
  const early = avg(durs.filter((_, i) => i % 3 === 0)), late = avg(durs.filter((_, i) => i % 3 === 1));
  ok(late > early + 2, 'P3: el estilo no alarga/acorta el mapa (' + early.toFixed(1) + '/' + late.toFixed(1) + ')');
  out.push('duración media ' + avg(durs).toFixed(1) + ' min (temprano ' + early.toFixed(1) + ', tardío ' + late.toFixed(1) + ')');
}

/* P4 contexto: rival, resultado y héroe (misma línea) */
{
  ROLES.forEach(role => {
    const l = line(role, new Rng('P4|' + role, 0), 60, true, 38), ev = c => PF.mapEval(role, l, Object.assign({ dur: 38, win: true }, c)).s;
    ok(ev({ oppLevel: 75, teamLevel: 60 }) > ev({ oppLevel: 50, teamLevel: 60 }), 'P4: ' + role + ' rival más fuerte no suma');
    ok(ev({ hc: 25 }) > ev({ hc: 90 }), 'P4: ' + role + ' héroe incómodo no suma');
    const lw = line(role, new Rng('P4w|' + role, 0), 60, true, 38), ll = line(role, new Rng('P4w|' + role, 0), 60, false, 38);
    /* la derrota baja la línea, pero se juzga contra lo esperable al perder: la nota no se hunde */
    ok(Math.abs(PF.mapEval(role, lw, { dur: 38, win: true }).s - PF.mapEval(role, ll, { dur: 38, win: false }).s) <= 8, 'P4: ' + role + ' el resultado domina la nota');
  });
}

/* P5 MVP: las 5 posiciones optan; un pos 5 lo gana con pocas kills */
{
  const share = {}, kills = {};
  ROLES.forEach(role => {
    let w = 0, mv = 0; kills[role] = [];
    for (let i = 0; i < 3000; i++) {
      const win = i % 2 === 0, dur = 28 + i % 20, l = line(role, new Rng('P5|' + role + '|' + i, 0), 65, win, dur);
      const pe = PF.mapEval(role, l, { dur, win });
      const m = PF.mapMvp(new Rng('P5s|' + role + '|' + i, 0), pe, ROLES.filter(x => x !== role).map(x => ({ role: x, level: 65 })), 65, { dur, win });
      ok(win || !m.mvp, 'P5: MVP en un mapa perdido');
      ok(m.rank >= 1 && m.rank <= 5, 'P5: rango fuera de 1..5');
      if (win) { w++; if (m.mvp) { mv++; kills[role].push(l.kills); } }
    }
    share[role] = mv / w;
    ok(share[role] >= 0.08 && share[role] <= 0.45, 'P5: ' + role + ' MVP en ' + (share[role] * 100).toFixed(1) + '% de las victorias');
  });
  ok(median(kills.pos5) <= 5 && median(kills.pos5) < median(kills.carry) / 2, 'P5: los MVP de pos 5 necesitan kills (' + median(kills.pos5).toFixed(1) + ')');
  out.push('MVP/victoria ' + ROLES.map(r => r + ' ' + (share[r] * 100).toFixed(0) + '%').join(' · ') + '; kills medianas del MVP pos5 ' + median(kills.pos5).toFixed(1) + ' vs carry ' + median(kills.carry).toFixed(1));
}

/* P6 carrera real en las 5 posiciones */
function play(seed, role, years) {
  const s = DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role, archetype: 'mechanical' });
  DCS.game.state = s; DCS.runtime.bind(s);
  const y0 = s.year, maps = [];
  let g = 0;
  while (!s.finished && s.year < y0 + years && g++ < 4000) {
    if (s.pending) {
      const t = s.pending.type;
      if (t === 'event') E.season.resolvePendingEvent(s, 0);
      else if (t === 'wealth') E.finance.resolveSpecial(s, false);
      else if (t === 'tournament') {
        E.season.playLive(s, true); s.pending = null;
        const lt = s.season.liveTour; if (lt && lt.last) maps.push.apply(maps, lt.last.maps);
        if (lt && lt.done) E.season.continueCompetition(s);
      } else { s.pending = null; s.career.lastRetirementPrompt = s.year; }
      continue;
    }
    const o = E.season.advance(s);
    if (o && o.blocked && o.reason === 'offers' && s.offers.length) {
      const bySal = s.offers.slice().sort((a, b) => b.salary - a.salary);
      E.market.acceptOffer(s, bySal.find(x => x.role === role) || bySal[0]); s.offers = [];
    }
  }
  return { s, maps };
}
{
  ROLES.forEach(role => {
    const { s, maps } = play('POS-' + role, role, 3);
    const acc = s.career.acc;
    /* play() prefiere ofertas de su puesto; si solo llegan de otro, cambiar es
       legítimo (CORE-04): el scouting se juzga con el puesto actual */
    const cur = s.player.role;
    if (cur !== role) out.push(role + '→' + cur + ' (solo ofertas de otro puesto)');
    ok(acc.maps > 0, 'P6: ' + role + ' sin mapas oficiales');
    ok(acc.peN === acc.maps, 'P6: ' + role + ' mapas sin evaluar (' + acc.peN + '/' + acc.maps + ')');
    ok((acc.mvps || 0) <= acc.wins, 'P6: ' + role + ' más MVP que victorias');
    const ax = PF.axisAverages(acc);
    ok(PF.AXES[role].every(a => ax[a.id] >= 0 && ax[a.id] <= 100), 'P6: ' + role + ' ejes de carrera incompletos');
    maps.forEach(m => {
      ok(m.pe && m.pe.s >= 1 && m.pe.s <= 99 && m.dur >= 22 && m.dur <= 62, 'P6: ' + role + ' mapa sin nota o duración');
      ok(m.line.kills >= 0 && m.line.gpm > 0 && m.line.xpm > 0 && m.line.killPart > 0, 'P6: ' + role + ' línea incoherente');
    });
    const h = s.history.filter(x => x.acc && x.acc.maps);
    ok(h.length && h.every(x => x.acc.peN === x.acc.maps && typeof x.rating === 'number'), 'P6: ' + role + ' historial sin evaluación');
    const sp = PF.scoutProfile(s);
    const fits = x => x && PF.AXES[cur].some(a => a.id === x.best) && PF.AXES[cur].some(a => a.id === x.worst);
    /* recién cambiado de puesto aún no hay mapas suficientes en el nuevo: perfil vacío es correcto */
    ok(cur === role ? fits(sp) : (!sp || fits(sp)), 'P6: ' + role + ' scouting sin perfil de su posición actual (' + cur + ')');
    /* informes ES/EN con la nota, los MVP y los ejes de la posición */
    ['es', 'en'].forEach(lang => {
      DCS.i18n.setLang(lang, { render: false });
      const html = DCS.ui.screens.posPerfKv(role, acc);
      ok(html && !/posPerf\./.test(html) && html.indexOf(String(acc.mvps || 0)) >= 0, 'P6: informe ' + lang + ' sin traducir o sin MVP');
    });
    DCS.i18n.setLang('es', { render: false });
    DCS.store.setSilent(false); ok(DCS.store.save(s), 'P6: no guarda'); DCS.store.setSilent(true);
    const c = DCS.store.load();
    ok(c && JSON.stringify(c.career.acc) === JSON.stringify(acc), 'P6: ' + role + ' el guardado pierde la evaluación');
    out.push(role + ' ' + acc.maps + ' mapas, nota ' + (acc.pe / acc.peN).toFixed(1) + ', ' + (acc.mvps || 0) + ' MVP' + (sp ? ', fuerte en ' + sp.best + ', flojo en ' + sp.worst : ', perfil pendiente en ' + cur));
  });
  const a = play('POS-det', 'pos5', 2).s, b = play('POS-det', 'pos5', 2).s;
  ok(JSON.stringify(a.history) === JSON.stringify(b.history), 'P6: no determinista');
}

console.log('OK: posperf — 5 posiciones con criterios propios, nota por mapa con duración/rival/resultado/héroe, MVP de cualquier posición, historial, scouting y guardado. ' + out.join('; '));
