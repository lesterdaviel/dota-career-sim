'use strict';
/* MEDIA-01: prensa y entrevistas sobre dist/index.html. `node tools/media-test.js`.
   N1 carreras de 8 temporadas: noticias solo de hechos cerrados, sin repetir
   ni contradecir (audit), cobertura de resultados y titulares variados ·
   N2 idempotente y sin rng · N3 sin respuestas la simulación es idéntica ·
   N4 entrevistas: tope, una abierta, efectos por tono, relaciones, presión,
   caducidad · N5 reconocimiento, popularidad y reputación son medidas
   distintas · N6 audit detecta contradicciones · N7 i18n ES/EN y pantalla ·
   N8 guardado, partidas antiguas y acción por DCS.game. exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, MD = E.media;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));
const newCareer = (seed, region, role) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: region || 'weu', role: role || 'mid', archetype: 'leader' });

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
function play(s, years, opts) {
  DCS.game.state = s; DCS.runtime.bind(s);
  const y0 = s.year; let y = s.year, g = 0;
  while (s.year < y0 + years && !s.finished && g++ < 9000) {
    step(s);
    if (opts && opts.sync) {
      const cur = DCS.runtime.get().cursor;
      MD.sync(s);
      ok(DCS.runtime.get().cursor === cur, 'N2: sync consume rng');
      if (opts.answer) {
        const iv = (s.inbox || []).find(m => m.category === 'press' && !m.resolved);
        if (iv) MD.answer(s, iv, opts.answer(iv));
      }
    }
    if (s.year !== y) {
      if (opts && opts.onYear) opts.onYear(s);
      y = s.year;
    }
  }
  return s;
}
const press = s => (s.inbox || []).filter(m => m.category === 'press');

/* N1 + N2 + N4 (tope y una abierta) en carreras completas */
let totalNews = 0, totalIv = 0, totalTour = 0;
const kindsSeen = {};
[['MED-1', 'weu', 'mid'], ['MED-2', 'cn', 'carry'], ['MED-3', 'sea', 'pos5'], ['MED-4', 'na', 'offlane']].forEach(([seed, region, role]) => {
  const s = newCareer(seed, region, role);
  play(s, 8, {
    sync: true,
    onYear: x => {
      const bad = MD.audit(x);
      ok(!bad.length, 'N1 ' + seed + '@' + x.year + ': ' + bad.join('; '));
      const open = press(x).filter(m => !m.resolved && !m.deleted);
      ok(open.length <= 1, 'N4: más de una entrevista abierta');
      const perYear = {};
      press(x).forEach(m => { perYear[m.meta.year] = (perYear[m.meta.year] || 0) + 1; });
      ok(Object.values(perYear).every(n => n <= MD.IV_PER_YEAR), 'N4: más entrevistas por año que el tope');
    }
  });
  const m = s.media;
  ok(m.feed.length > 0, 'N1 ' + seed + ': ninguna noticia en 8 temporadas');
  /* idempotente: otra pasada no añade nada ni cambia el estado */
  const snap = JSON.stringify(s);
  ok(MD.sync(s) === 0 && JSON.stringify(s) === snap, 'N2 ' + seed + ': sync no es idempotente');
  /* cobertura: cada torneo con desenlace contable de la temporada en curso tiene su noticia (las antiguas pueden haber salido del feed acotado) */
  ((s.season && s.season.tournaments) || []).forEach(r => { if (MD.tourKind(r)) ok(m.seen['tour:' + r.id], 'N1 ' + seed + ': resultado sin noticia ' + r.name); });
  /* variedad: dos noticias seguidas del mismo tipo nunca repiten titular */
  const byKind = {};
  m.feed.slice().reverse().forEach(n => { (byKind[n.kind] = byKind[n.kind] || []).push(n.v); kindsSeen[n.kind] = 1; });
  Object.keys(byKind).forEach(k => byKind[k].forEach((v, i) => ok(i === 0 || v !== byKind[k][i - 1], 'N1 ' + seed + ': titular repetido seguido en ' + k)));
  totalNews += Object.keys(m.seen).length;
  totalIv += press(s).length;
  totalTour += Object.keys(m.seen).filter(k => k.indexOf('tour:') === 0).length;
});
ok(totalIv > 0, 'N4: ninguna entrevista en 32 temporadas');
['title', 'elim', 'proDebut', 'signIn'].forEach(k => ok(kindsSeen[k] || k === 'title', 'N1: nunca sale una noticia de tipo ' + k));

/* N3 sin respuestas, la carrera se simula igual que sin prensa */
{
  const strip = s => { const c = clone(s); delete c.media; delete c.inbox; delete c.counters.inbox; return JSON.stringify({ h: c.history, p: c.player, y: c.year, w: c.world.teams.map(t => t.id + t.tier) }); };
  const a = play(newCareer('MED-EQ', 'weu', 'mid'), 5, { sync: true });
  const b = play(newCareer('MED-EQ', 'weu', 'mid'), 5, null);
  ok(strip(a) === strip(b), 'N3: la prensa sin respuestas cambia la simulación');
}

/* N4 efectos de las respuestas */
{
  const s = play(newCareer('MED-IV', 'weu', 'mid'), 3, { sync: true });
  const base = clone(s);
  const fact = { k: 'test:iv', kind: 'rivalry', year: s.year, v: 0, vars: { opp: 'Rival X', oppId: 'rx', n: 2 } };
  (s.inbox || []).forEach(m => { if (m.category === 'press' && !m.resolved) E.inbox.resolve(s, m.id, 'media.iv.expired', null); });
  s.media.iv = {};
  const tryTone = (tone, pressure) => {
    const x = clone(base);
    (x.inbox || []).forEach(m => { if (m.category === 'press' && !m.resolved) E.inbox.resolve(x, m.id, 'media.iv.expired', null); });
    x.media.iv = {}; x.media.pressure = pressure; x.media.rivals.rx = { name: 'Rival X', elims: 2, heat: 0 };
    x.media.seen = Object.assign({}, x.media.seen); delete x.media.seen[fact.k];
    E.media.sync(x);
    const mail = E.inbox.push(x, { dedupeKey: 'iv:' + fact.k + tone, category: 'press', meta: { kind: 'interview', topic: 'rivalry', fact: fact.k, year: x.year, rivalId: 'rx', rival: 'Rival X' }, actions: [0, 1, 2].map(i => ({ id: 'interview', value: i })) });
    const before = { rep: x.player.reputation, mor: x.player.morale, pop: x.media.popularity, pr: x.media.pressure, rec: MD.recognition(x) };
    ok(MD.answer(x, mail, tone), 'N4: la respuesta no devuelve texto');
    ok(E.inbox.get(x, mail.id).resolved, 'N4: la entrevista no queda resuelta');
    ok(MD.answer(x, E.inbox.get(x, mail.id), tone) === null, 'N4: se puede contestar dos veces');
    ok(MD.recognition(x) === before.rec, 'N5: una respuesta cambia el reconocimiento competitivo');
    return { x, before, mail: E.inbox.get(x, mail.id) };
  };
  const T = MD.TONES;
  [0, 1, 2].forEach(tone => {
    const { x, before } = tryTone(tone, 30);
    ok(Math.abs(x.player.reputation - Math.min(100, Math.max(0, before.rep + T[tone].rep))) < 1e-9, 'N4: reputación mal aplicada en tono ' + tone);
    ok(x.media.popularity === Math.max(0, Math.min(100, Math.round(before.pop + T[tone].pop))), 'N4: popularidad mal aplicada en tono ' + tone);
    ok(x.media.pressure === Math.max(0, Math.min(100, Math.round(before.pr + T[tone].pressure))), 'N4: presión mal aplicada en tono ' + tone);
  });
  ok(tryTone(2, 30).x.media.rivals.rx.heat === 1, 'N4: provocar al rival no aviva la rivalidad');
  /* presión alta: la moral se resiente */
  const cool = tryTone(1, 30), hot = tryTone(1, 80);
  ok(hot.x.player.morale < cool.x.player.morale || hot.x.player.morale === 0, 'N4: con presión alta la entrevista no desgasta la moral');
  ok(/Hot$/.test(hot.mail.resultKey), 'N4: el resultado no explica la presión');
  /* humilde sin rival: confianza con el mejor compañero */
  const x = clone(base);
  (x.inbox || []).forEach(m => { if (m.category === 'press' && !m.resolved) E.inbox.resolve(x, m.id, 'media.iv.expired', null); });
  const team = E.world.getTeam(x, x.player.teamId);
  if (team) {
    const mail = E.inbox.push(x, { dedupeKey: 'iv:mate', category: 'press', meta: { kind: 'interview', topic: 'title', year: x.year }, actions: [0, 1, 2].map(i => ({ id: 'interview', value: i })) });
    const best = team.roster.filter(m => !m.isPlayer).sort((a, b) => b.rating - a.rating || (a.id < b.id ? -1 : 1))[0];
    const tr0 = E.persona.trustOf(x, best);
    MD.answer(x, mail, 0);
    ok(E.persona.trustOf(x, best) === Math.min(5, tr0 + 1), 'N4: la respuesta humilde no mejora la confianza del compañero');
    ok(E.persona.remembers(x, best, 'press_praise'), 'N4: el compañero no recuerda la entrevista');
  }
  /* caducidad al cambiar de año */
  const y = clone(base);
  const open = E.inbox.push(y, { dedupeKey: 'iv:old', category: 'press', meta: { kind: 'interview', topic: 'title', year: y.year }, actions: [{ id: 'interview', value: 0 }] });
  y.year++;
  MD.sync(y);
  ok(E.inbox.get(y, open.id).resolved && E.inbox.get(y, open.id).resultKey === 'media.iv.expired', 'N4: la entrevista del año anterior no caduca');
}

/* N5 tres medidas distintas */
{
  const s = play(newCareer('MED-M', 'weu', 'mid'), 4, { sync: true });
  const v = MD.view(s);
  ['recognition', 'popularity', 'reputation', 'pressure'].forEach(k => ok(typeof v[k] === 'number' && v[k] >= 0 && v[k] <= 100, 'N5: ' + k + ' fuera de 0-100'));
  const rec = v.recognition, pop = s.media.popularity;
  s.player.reputation = Math.min(100, s.player.reputation + 20);
  ok(MD.view(s).recognition === rec && s.media.popularity === pop, 'N5: la reputación arrastra a las otras medidas');
  s.media.popularity = 99;
  ok(MD.view(s).recognition === rec, 'N5: la popularidad cambia el reconocimiento');
}

/* N6 audit detecta repeticiones y contradicciones */
{
  const s = play(newCareer('MED-A', 'weu', 'mid'), 4, { sync: true });
  const tourNews = s.media.feed.find(n => n.k.indexOf('tour:') === 0);
  ok(tourNews, 'N6: sin noticias de torneo para manipular');
  const x = clone(s);
  x.media.feed.find(n => n.k === tourNews.k).kind = tourNews.kind === 'title' ? 'groups' : 'title';
  ok(MD.audit(x).some(b => /contradice/.test(b)), 'N6: audit no detecta un titular que contradice el resultado');
  const y = clone(s);
  y.media.feed.push(clone(y.media.feed[0]));
  ok(MD.audit(y).some(b => /repetida/.test(b)), 'N6: audit no detecta una noticia repetida');
}

/* N7 i18n de todas las variantes y pantalla de prensa */
{
  const kinds = ['title', 'bigTitle', 'final', 'groups', 'elim', 'proDebut', 'debut', 'signIn', 'signOut', 'retire', 'recRating', 'recTitles', 'rivalry', 'contro'];
  const vars = { team: 'A', event: 'B', opp: 'C', place: 3, nick: 'D', rating: 80, n: 3, topic: 'E' };
  const s = play(newCareer('MED-UI', 'weu', 'mid'), 3, { sync: true });
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    kinds.forEach(k => [0, 1, 2].forEach(v => {
      const txt = DCS.t('media.news.' + k + '.v' + v, vars, '');
      ok(txt && txt.indexOf('{{') < 0 && txt.indexOf('media.') < 0, 'N7 ' + lang + ': titular ' + k + '.v' + v + ' sin traducir');
    }));
    ['title', 'bigTitle', 'final', 'elim', 'rivalry', 'contro', 'proDebut'].forEach(k => ok(DCS.t('media.iv.q.' + k, vars, '').indexOf('{{') < 0 && DCS.t('media.iv.q.' + k, vars, ''), 'N7 ' + lang + ': pregunta ' + k));
    ['out0', 'out0mate', 'out1', 'out2', 'out2mate', 'out2rival', 'out2rivalHot', 'expired', 'a0', 'a1', 'a2'].forEach(k => ok(DCS.t('media.iv.' + k, { rep: '+1', pop: '+2', pressure: '+3', who: 'X' }, ''), 'N7 ' + lang + ': ' + k));
    ['internal_conflict', 'persona_clash', 'contract_dispute', 'bench_threat', 'roster_tension', 'coach_fired', 'results_crisis', 'bad_loss_fallout'].forEach(k => ok(DCS.t('media.topic.' + k, null, ''), 'N7 ' + lang + ': polémica ' + k));
    ok(DCS.t('inbox.cat.press', null, '') && DCS.t('persona.mem.press_praise', null, ''), 'N7 ' + lang + ': categoría o memoria sin traducir');
    DCS.game.state = s;
    const html = DCS.ui.screens.inbox(s, 'press');
    ['media.', 'undefined', 'NaN', '{{'].forEach(bad => ok(html.indexOf(bad) < 0, 'N7 ' + lang + ': la pantalla de prensa muestra «' + bad + '»'));
    ok(html.indexOf(DCS.t('media.recognition')) >= 0 && html.indexOf(DCS.t('media.popularity')) >= 0 && html.indexOf(DCS.t('media.reputation')) >= 0, 'N7 ' + lang + ': faltan las medidas en la pantalla');
    ok(s.media.feed.length === 0 || html.indexOf(DCS.t('media.feed')) >= 0, 'N7 ' + lang + ': faltan las noticias en la pantalla');
  });
  DCS.i18n.setLang('es', { render: false });
}

/* N8 guardado, partida antigua y acción por DCS.game */
{
  const s = play(newCareer('MED-S', 'weu', 'mid'), 3, { sync: true });
  DCS.game.state = s; DCS.runtime.bind(s);
  DCS.store.setSilent(false);   /* silent no escribe en localStorage */
  DCS.game.persist();
  const back = DCS.store.load();
  ok(JSON.stringify(back.media) === JSON.stringify(s.media), 'N8: el guardado no conserva la prensa');
  const old = clone(s); delete old.media;
  old.inbox = (old.inbox || []).filter(m => m.category !== 'press');
  MD.sync(old);
  ok(old.media && !MD.audit(old).length, 'N8: una partida antigua sin prensa no se migra');
  /* contestar por la acción de bandeja: atómico y guardado */
  const fresh = clone(s);
  (fresh.inbox || []).forEach(m => { if (m.category === 'press' && !m.resolved) E.inbox.resolve(fresh, m.id, 'media.iv.expired', null); });
  const mail = E.inbox.push(fresh, { dedupeKey: 'iv:game', category: 'press', meta: { kind: 'interview', topic: 'title', year: fresh.year }, actions: [0, 1, 2].map(i => ({ id: 'interview', value: i, confirm: true })) });
  DCS.game.state = fresh; DCS.runtime.bind(fresh);
  const pop0 = fresh.media.popularity;
  const r = DCS.game.mailAction(mail.id, 2);
  ok(r && r.ok && r.msg, 'N8: la acción de entrevista falla');
  ok(DCS.game.state.media.popularity >= pop0 && E.inbox.get(DCS.game.state, mail.id).resolved, 'N8: la acción no aplica la respuesta');
  ok(DCS.store.load().media.log[0].tone === 2, 'N8: la respuesta no queda guardada');
  ok(DCS.game.mediaView() && DCS.game.mediaView().feed.every(n => n.text), 'N8: DCS.game.mediaView sin datos');
}

console.log('OK: media — ' + totalNews + ' hechos registrados en 32 temporadas (' + totalTour + ' de torneos), ' + totalIv + ' entrevistas; sin repeticiones ni contradicciones, idempotente y sin rng, simulación idéntica sin respuestas, efectos por tono (reputación/popularidad/presión/moral/confianza/rivalidad), caducidad, tres medidas distintas, ES/EN y guardado.');
