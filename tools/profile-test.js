'use strict';
/* UI-04 · perfil profesional sobre dist/index.html.
   `node tools/profile-test.js`. Pinta S.profile en sus cuatro pestañas
   (attrs=resumen, evo=historial, stats, trophies) para: carrera nueva (datos
   vacíos), carrera avanzada (5 temporadas simuladas) y la avanzada con un
   título inyectado en una COPIA del estado (solo para pintar; nada se guarda).
   ES y EN: un h1 (el nick), radar con los 8 atributos de D.ATTRS dentro de
   0–100, sin claves sin traducir ni undefined/NaN, estados vacíos donde toca,
   ids de pestaña antiguos válidos y el selector de foco del hero pool
   (acción hero-focus existente) refleja el cambio. No toca el motor. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
const G = DCS.game, S = DCS.ui.screens, D = DCS.data;
DCS.ui.app = Object.assign(DCS.ui.app, { toast() {} });
DCS.store.setSilent(true);

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const TABS = ['attrs', 'evo', 'stats', 'trophies'];
let renders = 0;

function render(name, state, tab, lang) {
  DCS.i18n.setLang(lang, { render: false });
  DCS.runtime.bind(state); G.state = state;
  let html;
  try { html = S.profile(state, tab); } catch (e) { fail(name + '/' + tab + '/' + lang + ': lanza ' + e.stack); }
  renders++;
  const text = html.replace(/<[^>]+>/g, ' ');
  ok((html.match(/<h1\b/g) || []).length === 1 && html.indexOf('id="pf-name"') >= 0, name + '/' + tab + '/' + lang + ': debe haber un único h1 (pf-name)');
  ok(!/\b(pf|cx|ui|heroPool|profile|heroes|trophy|common)\.[a-zA-Z]/.test(text), name + '/' + tab + '/' + lang + ': clave sin traducir: ' + (text.match(/\b(pf|cx|ui|heroPool|profile|heroes|trophy|common)\.[a-zA-Z.]+/) || [])[0]);
  ok(!/undefined|NaN|\[object/.test(html), name + '/' + tab + '/' + lang + ': valor vacío');
  if (lang === 'en') ok(!/Sin equipo|Agente libre|Atributos|Temporadas/.test(text), name + '/' + tab + ': texto en español con EN activo');
  ok(html.indexOf(DCS.ui.c.esc(state.player.nick)) >= 0 && html.indexOf(DCS.ui.fmt.mmr(state.player.mmr)) >= 0, name + ': cabecera sin nick/MMR');
  ['attrs', 'evo', 'stats', 'trophies'].forEach(id => ok(html.indexOf('data-action="tab-profile" data-value="' + id + '"') >= 0, name + ': falta la pestaña ' + id));
  return html;
}

function radarCheck(name, html, p) {
  const m = html.match(/<polygon class="pf-shape" points="([^"]+)"/);
  ok(m, name + ': sin radar');
  const pts = m[1].trim().split(' ').map(s => s.split(',').map(Number));
  ok(pts.length === D.ATTRS.length && D.ATTRS.length === 8, name + ': el radar debe tener los 8 atributos');
  pts.forEach((xy, i) => {
    const r = Math.hypot(xy[0] - 150, xy[1] - 150), want = 104 * p.attrs[D.ATTRS[i].key] / 100;
    ok(Math.abs(r - want) < 0.6, name + ': radio de ' + D.ATTRS[i].key + ' ' + r.toFixed(1) + ' ≠ ' + want.toFixed(1) + ' (normalización valor/100)');
  });
}

function simulate(seed, untilYear) {
  const s0 = G.start({ seed, name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  DCS.runtime.bind(s0); G.state = s0;
  for (let n = 0; n < 6000 && G.state.year < untilYear && !G.state.finished; n++) {
    const s = G.state, lt = s.season && s.season.liveTour;
    if (s.offers && s.offers.length && !s.pending) { try { G.acceptOffer(s.offers[0].id); continue; } catch (e) { /* sigue */ } }
    if (lt && !lt.done && (!s.pending || s.pending.type === 'tournament')) { G.simTournament(); continue; }
    if (lt && lt.done) { G.continueCalendar(); continue; }
    if (s.pending) {
      const p = s.pending.type;
      if (p === 'event') { if (DCS.engine.season.findUnresolvedEvent(s)) G.resolveEvent(0); else G.clearPending('event'); }
      else if (p === 'retirement') G.answerRetirement(false);
      else if (p === 'wealth') G.resolveWealth(false);
      else if (p === 'preseasonSpecial') G.resolvePreseasonChoice(0);
      else G.clearPending(p);
      continue;
    }
    G.advance();
  }
  return G.state;
}

/* 1 · carrera nueva: sin temporadas, sin mapas, sin trofeos */
const fresh = G.start({ seed: 'UI04-NEW', name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
['es', 'en'].forEach(lang => {
  const sum = render('nueva', fresh, 'attrs', lang);
  radarCheck('nueva/' + lang, sum, fresh.player);
  ok(/pf-stat-v">0</.test(sum), 'nueva: totales a cero');
  ok(render('nueva', fresh, 'evo', lang).indexOf('class="empty"') >= 0, 'nueva/' + lang + ': historial sin estado vacío');
  ok(render('nueva', fresh, 'stats', lang).indexOf('class="empty"') >= 0, 'nueva/' + lang + ': estadísticas sin estado vacío');
  ok(render('nueva', fresh, 'trophies', lang).indexOf('class="empty"') >= 0, 'nueva/' + lang + ': trofeos sin estado vacío');
  /* ids desconocidos o antiguos caen al resumen */
  ok(render('nueva', fresh, 'bogus', lang).indexOf('pf-radar') >= 0, 'nueva: pestaña desconocida no cae al resumen');
});

/* 2 · carrera avanzada */
const adv = simulate('UI04-ADV', 2031);
ok(adv.history.length >= 4 && adv.career.maps > 0, 'avanzada: la simulación no produjo temporadas con mapas (' + adv.history.length + ', ' + adv.career.maps + ')');
['es', 'en'].forEach(lang => {
  const sum = render('avanzada', adv, 'attrs', lang);
  radarCheck('avanzada/' + lang, sum, adv.player);
  ok(sum.indexOf('class="pf-feat"') >= 0, 'avanzada: sin héroe protagonista');
  ok(sum.indexOf('class="pf-pool"') >= 0, 'avanzada: sin hero pool');
  ok(sum.indexOf(String(adv.career.wins) + '–' + String(adv.career.losses)) >= 0, 'avanzada: mapas G–P no coinciden con career');
  ok(sum.indexOf(DCS.ui.fmt.mmr(adv.player.peakMmr)) >= 0, 'avanzada: falta el MMR máximo');
  const evo = render('avanzada', adv, 'evo', lang);
  ok((evo.match(/<tr /g) || []).length === adv.history.length, 'avanzada/' + lang + ': la tabla de temporadas no tiene una fila por temporada');
  ok(render('avanzada', adv, 'stats', lang).indexOf('hero-top') >= 0, 'avanzada: estadísticas sin héroes');
});

/* 3 · trofeos: título inyectado en una copia (solo pintar) */
const withTitle = JSON.parse(JSON.stringify(adv));
const lastH = withTitle.history[withTitle.history.length - 1];
lastH.tournaments = (lastH.tournaments || []).concat([{ placement: 1, name: 'UI04 Test Cup', key: 'ui04', level: 'regional', year: lastH.year }]);
['es', 'en'].forEach(lang => {
  const tr = render('trofeos', withTitle, 'trophies', lang);
  ok(tr.indexOf('UI04 Test Cup') >= 0 && tr.indexOf('class="pf-trophies"') >= 0, 'trofeos/' + lang + ': no lista el título');
  ok(tr.indexOf('data-value="trophies"') >= 0, 'trofeos: sin enlace a la sala de trofeos');
});

/* 4 · cambio de foco del hero pool (acción hero-focus existente) */
const st = G.start({ seed: 'UI04-FOC', name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
DCS.runtime.bind(st); G.state = st;
if (DCS.engine.progression.planWindow(st)) {
  const target = (st.player.heroFocus || 'balanced') === 'specialist' ? 'generalist' : 'specialist';
  ok(G.setHeroFocus(target), 'foco: setHeroFocus rechazado con la ventana abierta');
  const h = render('foco', st, 'attrs', 'es');
  ok(h.indexOf('data-action="hero-focus" data-value="' + target + '"\n') < 0 && new RegExp('data-value="' + target + '" aria-pressed="true"').test(h), 'foco: el selector no refleja el cambio a ' + target);
} else {
  const h = render('foco', st, 'attrs', 'es');
  ok(h.indexOf('data-action="hero-focus"') < 0, 'foco: botones visibles con la ventana cerrada');
}

console.log('OK: profile — ' + renders + ' pintados ES/EN (nueva, avanzada ' + adv.history.length + ' temporadas, trofeos, foco): radar de 8 atributos normalizado valor/100, cabecera, héroes, totales, historial, estados vacíos, sin claves sin traducir.');
