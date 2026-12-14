'use strict';
/* MIND-01: estado mental del jugador sobre dist/index.html. `node tools/mind-test.js`.
   K1 éxito: rachas y torneos por encima de lo esperado suben la confianza, bajan
   el estrés y el efecto en el nivel es positivo y con tope · K2 derrotas: sin
   espiral (suelo, caídas decrecientes, efecto acotado) · K3 recuperación en
   pretemporada, también de la moral hundida · K4 resiliencia diferenciada ·
   K5 presión de prensa, conflictos, calendario y quemarse · K6 descanso como
   decisión (condiciones, una vez, efectos, atómico) · K7 sin rng y estado en
   la base = sin efecto · K8 carreras de 15 temporadas sin espirales
   irreversibles · K9 ES/EN y Perfil. exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, MI = E.mind;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));
const newCareer = (seed, arch) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: arch || 'leader' });
const fresh = seed => { const s = newCareer(seed); delete s.player.mind; MI.ensure(s.player); return s; };
const lvl = s => E.player.effectiveLevel(s.player, null);

/* K7 base: estado inicial sin efecto y sin rng */
{
  const s = newCareer('MND-0');
  const without = clone(s); delete without.player.mind;
  ok(MI.edge(s.player) === 0 && lvl(s) === E.player.effectiveLevel(without.player, null), 'K7: el estado base cambia el nivel');
  DCS.game.state = s; DCS.runtime.bind(s);
  const cur = DCS.runtime.get().cursor;
  MI.onSeries(s, false, -5, 8); MI.onTournament(s, { kind: 'event', placement: 9, field: 12, teamId: s.player.teamId, prestige: 8 }); MI.onEvent(s, 'persona_clash'); MI.onPreseason(s, { morale: 0 });
  ok(DCS.runtime.get().cursor === cur, 'K7: el estado mental consume rng');
}

/* K1 éxito */
{
  const s = fresh('MND-1');
  const l0 = lvl(s);
  for (let i = 0; i < 8; i++) MI.onSeries(s, true, i % 2 ? 14 : 0, 5);
  MI.onTournament(s, { kind: 'event', placement: 1, field: 16, teamId: s.player.teamId, prestige: 6 });
  const m = s.player.mind;
  ok(m.confidence > 65 && m.stress < 30 && m.streak === 8, 'K1: la racha no sube la confianza ni baja el estrés ' + JSON.stringify(m));
  ok(lvl(s) > l0 && MI.edge(s.player) > 0 && MI.edge(s.player) <= MI.EDGE_UP, 'K1: la confianza no mejora el nivel o no tiene tope');
  for (let i = 0; i < 60; i++) MI.onSeries(s, true, 20, 9);
  /* sin espiral positiva: la confianza se satura y el premio de nivel es menor que el castigo máximo */
  ok(m.confidence <= 100 && MI.edge(s.player) <= MI.EDGE_UP && MI.EDGE_UP < MI.EDGE, 'K1: la confianza se dispara sin tope');
  const c60 = m.confidence; MI.onSeries(s, true, 20, 9);
  ok(m.confidence - c60 <= 0.6, 'K1: arriba del todo la confianza sigue subiendo a ritmo pleno');
  ok(m.log.some(x => x.k === 'winStreak') && m.log.some(x => x.k === 'aboveExp'), 'K1: los cambios no quedan explicados');
}

/* K2 derrotas sin espiral */
{
  const s = fresh('MND-2');
  const drops = [];
  for (let i = 0; i < 40; i++) { const c0 = s.player.mind.confidence; MI.onSeries(s, false, -15, 9); drops.push(c0 - s.player.mind.confidence); }
  const m = s.player.mind;
  ok(m.confidence >= MI.CONF_FLOOR, 'K2: la confianza cae por debajo del suelo (' + m.confidence + ')');
  ok(drops[drops.length - 1] <= drops[0] + 1e-9, 'K2: las caídas no decrecen al hundirse');
  ok(MI.edge(s.player) >= -MI.EDGE, 'K2: el efecto negativo no tiene tope');
  ok(lvl(s) >= E.player.effectiveLevel(Object.assign(clone(s.player), { mind: undefined }), null) - MI.EDGE - 1e-9, 'K2: el nivel cae más que el tope');
}

/* K3 recuperación en pretemporada (también la moral hundida) */
{
  const s = fresh('MND-3');
  for (let i = 0; i < 30; i++) MI.onSeries(s, false, -15, 9);
  s.player.morale = 10;
  const before = clone(s.player.mind), mor0 = s.player.morale;
  MI.onPreseason(s, { morale: 0 });
  const m = s.player.mind;
  ok(m.stress < before.stress && m.confidence > before.confidence && m.streak === 0, 'K3: la pretemporada no recupera estrés y confianza');
  ok(s.player.morale > mor0, 'K3: la moral hundida no recupera nada');
  /* dos pretemporadas tranquilas: vuelta clara a la base */
  MI.onPreseason(s, { morale: 0 }); MI.onPreseason(s, { morale: 0 });
  ok(Math.abs(m.confidence - MI.BASE.confidence) < 12 && m.stress < 45, 'K3: no se vuelve a la base tras varias pretemporadas ' + JSON.stringify(m));
  /* un plan con más descanso recupera más estrés */
  const a = fresh('MND-3a'), b = fresh('MND-3b');
  a.player.mind.stress = b.player.mind.stress = 80;
  a.player.persona = b.player.persona = clone(s.player.persona); a.player.attrs.ment = b.player.attrs.ment = 50;
  MI.onPreseason(a, { morale: 6 }); MI.onPreseason(b, { morale: -4 });
  ok(a.player.mind.stress < b.player.mind.stress, 'K3: el descanso del plan no ayuda a recuperar');
}

/* K4 resiliencia diferenciada */
{
  const make = (res, ment) => { const s = fresh('MND-4'); s.player.persona.resilience = res; s.player.attrs.ment = ment; return s; };
  const tough = make(90, 85), soft = make(10, 20);
  ok(MI.lossMul(tough.player) < MI.lossMul(soft.player), 'K4: la resiliencia no cambia el multiplicador');
  for (let i = 0; i < 6; i++) { MI.onSeries(tough, false, -5, 8); MI.onSeries(soft, false, -5, 8); }
  ok(tough.player.mind.stress < soft.player.mind.stress && tough.player.mind.confidence > soft.player.mind.confidence, 'K4: el resiliente sufre igual que el frágil');
  ok(tough.player.mind.log.some(x => x.k === 'rebound') && soft.player.mind.log.some(x => x.k === 'lossStreak'), 'K4: falta la reacción del resiliente a la mala racha');
}

/* K5 prensa, conflictos, calendario y quemarse */
{
  const s = fresh('MND-5');
  s.media = { pressure: 90 };
  const st0 = s.player.mind.stress, fat0 = s.player.fatigue || 0;
  MI.onTournament(s, { kind: 'event', placement: 6, field: 12, teamId: s.player.teamId, prestige: 5 });
  ok(s.player.mind.stress > st0 && s.player.mind.log.some(x => x.k === 'media'), 'K5: la presión de la prensa no estresa');
  ok(s.player.fatigue > fat0, 'K5: el calendario no suma fatiga');
  const st1 = s.player.mind.stress;
  MI.onEvent(s, 'internal_conflict');
  ok(s.player.mind.stress > st1, 'K5: un conflicto no estresa');
  MI.onEvent(s, 'meta_shift');
  ok(s.player.mind.log[0].k === 'conflict', 'K5: un evento neutro cuenta como conflicto');
  s.player.mind.stress = 80; const mor = s.player.morale;
  MI.onTournament(s, { kind: 'event', placement: 6, field: 12, teamId: s.player.teamId, prestige: 5 });
  ok(s.player.morale < mor && s.player.mind.log[0].k === 'burnout', 'K5: el estrés alto no quema la moral');
}

/* K6 descanso como decisión */
{
  const s = fresh('MND-6');
  DCS.game.state = s; DCS.runtime.bind(s);
  s.season.phase = 'competition'; s.pending = null;
  ok(DCS.game.mindRest().reason === 'fine', 'K6: se puede descansar sin necesitarlo');
  s.player.mind.stress = 70; s.player.fatigue = 40;
  const form0 = s.player.form;
  const r = DCS.game.mindRest();
  const p = DCS.game.state.player;
  ok(r.ok && p.mind.stress === 55 && p.fatigue === 30 && p.form === Math.max(5, form0 - 3), 'K6: el descanso no aplica sus efectos ' + JSON.stringify(r));
  p.mind.stress = 90;
  ok(DCS.game.mindRest().reason === 'used', 'K6: se puede descansar dos veces en la misma temporada');
  DCS.game.state.season.phase = 'preseason';
  ok(DCS.game.mindRest().reason === 'phase', 'K6: se puede descansar fuera de la competición');
}

/* K8 carreras completas: sin espirales irreversibles */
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
let seasons = 0, deep = 0, maxDeepRun = 0, recovered = 0, lowEver = 0;
const archs = ['leader', 'mechanical', 'smart', 'aggressive', 'consistent'];
for (let i = 0; i < 15; i++) {
  const s = newCareer('MND-C' + i, archs[i % archs.length]);
  DCS.game.state = s; DCS.runtime.bind(s);
  const y0 = s.year; let y = s.year, g = 0, run = 0, wasLow = false;
  while (s.year < y0 + 15 && !s.finished && g++ < 16000) {
    step(s);
    const m = s.player.mind;
    if (m) {
      ok(m.stress >= 0 && m.stress <= 100 && m.confidence >= MI.CONF_FLOOR - 1e-9 && m.confidence <= 100, 'K8: estado mental fuera de rango ' + JSON.stringify(m));
      ok(Math.abs(MI.edge(s.player)) <= MI.EDGE + 1e-9, 'K8: efecto en el nivel sin tope');
    }
    if (s.year !== y) {
      seasons++;
      /* «hundido» al cerrar el año: confianza ≤ 25 y estrés ≥ 70 */
      const sunk = m && m.confidence <= 25 && m.stress >= 70;
      if (sunk) { deep++; run++; wasLow = true; lowEver++; } else { if (run && wasLow) recovered++; run = 0; }
      maxDeepRun = Math.max(maxDeepRun, run);
      y = s.year;
    }
  }
}
ok(seasons > 150, 'K8: muestra demasiado pequeña (' + seasons + ')');
ok(maxDeepRun <= 2, 'K8: espiral: ' + maxDeepRun + ' años seguidos hundido');
ok(deep / seasons < 0.1, 'K8: demasiados años hundido (' + deep + '/' + seasons + ')');

/* K9 ES/EN y Perfil */
{
  const s = fresh('MND-9');
  DCS.game.state = s; DCS.runtime.bind(s);
  ['winStreak', 'aboveExp', 'media', 'conflict', 'burnout', 'reset', 'rest', 'rebound', 'lossStreak', 'belowExp'].forEach(k => s.player.mind.log.push({ y: s.year, k, s: 2, c: -1 }));
  s.player.mind.log = s.player.mind.log.slice(0, 5);
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    ['title', 'sub', 'confidence', 'confidenceHint', 'stress', 'stressHint', 'motivation', 'motivationHint', 'fatigue', 'fatigueHint', 'edgeNone', 'recent', 'none', 'restBtn', 'restHint', 'restDone',
      'restWhy.phase', 'restWhy.used', 'restWhy.fine', 'log.winStreak', 'log.lossStreak', 'log.rebound', 'log.aboveExp', 'log.belowExp', 'log.media', 'log.conflict', 'log.burnout', 'log.reset', 'log.rest']
      .forEach(k => ok(DCS.t('mind.' + k, null, ''), 'K9 ' + lang + ': falta mind.' + k));
    ok(DCS.t('mind.edge', { v: '+1' }, '').indexOf('{{') < 0, 'K9 ' + lang + ': mind.edge');
    const html = DCS.ui.screens.profile(s);
    ['mind.', 'undefined', 'NaN', '{{'].forEach(bad => ok(html.indexOf(bad) < 0, 'K9 ' + lang + ': el Perfil muestra «' + bad + '»'));
    ok(html.indexOf(DCS.t('mind.title')) >= 0 && html.indexOf(DCS.t('mind.stress')) >= 0 && html.indexOf(DCS.t('mind.confidence')) >= 0, 'K9 ' + lang + ': falta la tarjeta de estado mental');
  });
  DCS.i18n.setLang('es', { render: false });
}

console.log('OK: mind — éxito (confianza↑ con rendimientos decrecientes, estrés↓, nivel +' + MI.EDGE_UP + ' máx.; estrés hasta -' + MI.EDGE + '), derrotas sin espiral (suelo ' + MI.CONF_FLOOR + ', caídas decrecientes), recuperación en pretemporada, resiliencia diferenciada, prensa/conflictos/calendario/quemarse, descanso una vez por temporada, sin rng; 15 carreras (' + seasons + ' temporadas): ' + deep + ' años hundido, máx. ' + maxDeepRun + ' seguidos, ' + recovered + ' recuperaciones; ES/EN.');
