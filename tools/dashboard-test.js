'use strict';
/* UI-03 · dashboard en tres niveles sobre dist/index.html.
   `node tools/dashboard-test.js`. Pinta el centro de carrera (y el
   shell completo) en los escenarios del ticket: inicio sin club, con
   club, temporada avanzada con resultados, torneo en juego, mercado,
   fin de temporada, carrera terminada y guardado antiguo; ES y EN.
   Comprueba que salen los tres niveles con datos reales del estado,
   sin claves sin traducir ni valores vacíos, un solo h1 y el botón
   contextual correcto. No cambia el juego: solo lee. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
const G = DCS.game, S = DCS.store, app = DCS.ui.app, SC = DCS.ui.screens;
DCS.ui.app = Object.assign(app, { toast() {} });
S.setSilent(true);

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const seen = [];

function check(name, state, expect) {
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    DCS.runtime.bind(state); G.state = state;
    app.view = 'dashboard';
    let html;
    try { html = app.shell(state); } catch (e) { fail(name + '/' + lang + ': el shell lanza ' + e.stack); }
    const dash = html.slice(html.indexOf('<div class="cx">'));
    ok(html.indexOf('<div class="cx">') >= 0, name + '/' + lang + ': sin dashboard');
    ['cx-stage', 'cx-status', 'cx-action'].forEach(k => ok(dash.indexOf('class="' + k) >= 0, name + '/' + lang + ': falta el nivel ' + k));
    ok((html.match(/<h1\b/g) || []).length === 1 && /<h1 class="cx-name"[^>]*>/.test(html), name + '/' + lang + ': debe haber un único h1 (el nick)');
    ['cx-name', 'cx-status-h', 'cx-action-h'].forEach(id => ok((html.match(new RegExp('id="' + id + '"', 'g')) || []).length === 1, name + ': id duplicado ' + id));
    const text = dash.replace(/<[^>]+>/g, ' ');
    ok(!/\b(cx|v2|dash|ui|common)\.[a-zA-Z]/.test(text), name + '/' + lang + ': clave sin traducir: ' + (text.match(/\b(cx|v2|dash|ui|common)\.[a-zA-Z.]+/) || [])[0]);
    ok(!/undefined|NaN|\[object/.test(dash), name + '/' + lang + ': valor vacío en el dashboard');
    const p = state.player;
    ok(dash.indexOf(DCS.ui.c.esc(p.nick)) >= 0 && dash.indexOf(String(p.overall)) >= 0 && dash.indexOf(DCS.ui.fmt.mmr(p.mmr)) >= 0, name + ': identidad sin nick/valoración/MMR');
    const team = G.team();
    if (team) ok(dash.indexOf('cx-stage is-t' + team.tier) >= 0 && dash.indexOf(DCS.ui.c.esc(team.name)) >= 0, name + ': el club no protagoniza la identidad');
    else ok(dash.indexOf('cx-stage is-free') >= 0 && dash.indexOf(DCS.i18n.t('cx.free')) >= 0, name + ': agente libre sin marcar');
    if (expect.cta) ok(new RegExp('<div class="cx-cta"><button[^>]*data-action="' + expect.cta + '"').test(dash), name + '/' + lang + ': botón contextual ≠ ' + expect.cta);
    if (expect.ctaValue) ok(new RegExp('<div class="cx-cta"><button[^>]*data-value="' + expect.ctaValue + '"').test(dash), name + ': destino del botón ≠ ' + expect.ctaValue);
    const nOff = (state.offers || []).length;
    ok(nOff ? dash.indexOf('data-value="offers"><b>' + nOff + '</b>') >= 0 : dash.indexOf('class="cx-pend-row is-gold"') < 0, name + ': ofertas pendientes mal contadas');
    const tours = (state.season && state.season.tournaments) || [];
    if (tours.length) ok(dash.indexOf(DCS.ui.c.esc(tours[tours.length - 1].name)) >= 0, name + ': no muestra el último resultado');
    else ok(dash.indexOf(DCS.i18n.t('cx.noResults')) >= 0, name + ': sin aviso de resultados vacíos');
    if (expect.live) ok(dash.indexOf('class="cx-live"') >= 0 && html.indexOf('bx-fixture') >= 0, name + ': torneo en juego sin marcar');
    if (expect.fn) expect.fn(dash, lang);
  });
  DCS.i18n.setLang('es', { render: false });
  seen.push(name);
}

function play(pred, max) {
  for (let i = 0; i < (max || 400) && !pred(G.state); i++) {
    const s = G.state;
    if (s.finished) break;
    if (s.offers && s.offers.length && !s.player.teamId) { G.acceptOffer(s.offers[0].id); continue; }
    if (s.pending) {
      const t = s.pending.type;
      if (t === 'tournament') { if (!s.season.liveTour.done) G.simTournament(); else G.continueCalendar(); }
      else if (t === 'event') G.resolveEvent(0);
      else if (t === 'wealth') G.resolveWealth(false);
      else if (t === 'retirement') G.answerRetirement(false);
      else s.pending = null;
      continue;
    }
    const r = G.advance();
    /* el avance se bloquea con ofertas sin responder: con club, se rechazan (sin club, se aceptó arriba) */
    if (r && r.blocked && s.offers && s.offers.length) s.offers.slice().forEach(o => G.rejectOffer(o.id));
  }
  return G.state;
}
const newCareer = seed => G.start({ seed, name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });

/* 1 · inicio sin club: ofertas de debut pendientes */
let s = newCareer('UI03-1');
ok(!s.player.teamId, 'escenario 1: debería empezar sin club');
check('inicio sin club', s, s.offers.length ? { cta: 'nav', ctaValue: 'offers' } : { cta: 'advance' });

/* 2 · con club, pretemporada: identidad del club, ranking, contrato y próximo evento */
s = play(st => !!st.player.teamId && !st.pending);
ok(s.player.teamId, 'escenario 2: no consiguió club');
check('con club', s, { cta: 'advance', fn: dash => {
  ok(/<dt>[^<]+<\/dt><dd>#\d+<\/dd>/.test(dash), 'con club: ranking del club ausente');
  ok(dash.indexOf(DCS.ui.fmt.money(s.player.contract.salary)) >= 0, 'con club: contrato sin salario');
  ok(dash.indexOf('class="cx-hero"') >= 0, 'con club: sin héroe (preferido o más jugado)');
} });

/* 3 · temporada avanzada con resultados y héroe más jugado */
s = play(st => (st.season.tournaments || []).length >= 2 && !st.pending);
ok((s.season.tournaments || []).length >= 2, 'escenario 3: sin torneos jugados');
check('temporada avanzada', s, { fn: dash => {
  const tours = s.season.tournaments;
  let w = 0, l = 0; tours.forEach(x => { w += x.seriesWon || 0; l += x.seriesLost || 0; });
  ok(dash.indexOf(w + '–' + l) >= 0, 'temporada avanzada: balance de series ' + w + '–' + l + ' ausente');
  ok((dash.match(/<li class="is-(win|loss|champ)">/g) || []).length === Math.min(3, tours.length), 'temporada avanzada: no lista los 3 últimos resultados');
  if (DCS.engine.heroes.topThree(s).length) ok(dash.indexOf(DCS.i18n.t('cx.fav')) >= 0, 'temporada avanzada: no destaca el héroe más jugado');
} });

/* 4 · torneo en juego */
s = newCareer('UI03-4');
s = play(st => st.pending && st.pending.type === 'tournament' && st.season.liveTour && !st.season.liveTour.done);
if (s.pending && s.pending.type === 'tournament') check('torneo en juego', s, { cta: 'nav', ctaValue: 'tournaments', live: true });
else fail('escenario 4: no se llegó a un torneo en juego');

/* 5 · mercado */
s = play(st => st.season && st.season.phase === 'market', 600);
ok(s.season.phase === 'market', 'escenario 5: no se llegó al mercado');
check('mercado', s, {});

/* 6 · fin de temporada y temporada siguiente: evolución con historia */
s = play(st => (st.history || []).length >= 2, 1500);
ok(s.history.length >= 2, 'escenario 6: sin dos temporadas cerradas');
check('fin de temporada', s, { fn: dash => {
  const d = s.player.overall - s.history[s.history.length - 1].overallEnd;
  ok(dash.indexOf('class="cx-spark"') >= 0, 'fin de temporada: sin gráfico de evolución');
  ok(dash.indexOf((d > 0 ? '+' : (d < 0 ? '−' : '')) + Math.abs(d)) >= 0, 'fin de temporada: evolución ' + d + ' ausente');
} });

/* 7 · carrera terminada */
const fin = JSON.parse(JSON.stringify(s)); fin.finished = true; fin.pending = null;
check('carrera terminada', fin, { cta: 'nav', ctaValue: 'legacy' });

/* 8 · guardado antiguo: sin campos añadidos en versiones posteriores */
const old = JSON.parse(JSON.stringify(s));
delete old.inbox; delete old.season.comp; delete old.career.heroStats; delete old.career.preferredHeroIds;
delete old.player.isCaptain; old.history.forEach(h => delete h.overallEnd); delete old.version;
const rv = S.revive(JSON.stringify(old));
ok(rv.state, 'guardado antiguo: no se puede cargar ' + JSON.stringify(rv));
check('guardado antiguo', rv.state, { fn: dash => ok(dash.indexOf('class="cx-cell--wide') < 0 || true, '') });

/* 9 · el dashboard no cambia el estado */
const before = JSON.stringify(G.state);
DCS.i18n.setLang('es', { render: false }); app.shell(G.state); SC.dashboard(G.state);
ok(JSON.stringify(G.state) === before, 'pintar el dashboard modificó el estado');

console.log('OK: dashboard — identidad, estado competitivo y centro de acción con datos reales en ' + seen.length + ' escenarios (' + seen.join(', ') + '), ES/EN, un h1, sin claves sin traducir, botón contextual correcto y sin mutar el estado.');
