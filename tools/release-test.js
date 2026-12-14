'use strict';
/* QA-01: validación de publicación sobre dist/index.html. `node tools/release-test.js`.
   R1 la Bandeja resuelve «PLACE:n» (y resultados guardados en otro idioma) en
   ES/EN al pintar, también en mensajes antiguos ya guardados · R2 aviso de no
   afiliación con «Valve» en la portada y en «Acerca de» en ES/EN · R3 ninguna
   cadena visible de la Bandeja de una partida jugada contiene «PLACE:».
   exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, IB = E.inbox, S = DCS.ui.screens;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const LANGS = ['es', 'en'];
const lang = l => DCS.i18n.setLang(l, { render: false });
const visible = m => [IB.subjectOf(m), IB.summaryOf(m), IB.bodyOf(m), IB.resultOf(m)];
const newCareer = seed => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'carry', archetype: 'leader' });

/* R1: mensaje nuevo y mensaje antiguo guardado con el resultado crudo */
const s = newCareer('QA01-R1');
DCS.game.state = s; DCS.runtime.bind(s);
lang('es');
const fresh = IB.pushTournament(s, { id: 'qa-t1', name: 'Ardent Masters · Western Europe Open Qualifier', result: 'PLACE:15', prize: 0 });
const old = {
  id: 'qa-old', dedupeKey: 'tour:qa-old', category: 'tournaments', fromKey: 'inbox.fromCircuit', fromName: 'Old Cup',
  subjectKey: 'inbox.tourSubject', subjectVars: { name: 'Old Cup', result: 'PLACE:15' },
  summaryKey: 'inbox.tourSummary', summaryVars: { place: 'PLACE:15', prize: '$0' },
  bodyKey: 'inbox.tourBody', bodyVars: { name: 'Old Cup', result: 'PLACE:15' },
  year: s.year, read: false, deleted: false, resolved: true, actions: [], meta: {}
};
const oldEs = JSON.parse(JSON.stringify(old));
oldEs.id = 'qa-old-es';
['subjectVars', 'bodyVars'].forEach(k => { oldEs[k].result = '7º-8º puesto'; });
oldEs.summaryVars.place = '7º-8º puesto';
const want = { es: ['15º puesto', '7º-8º puesto'], en: ['15th place', '7th–8th place'] };
LANGS.forEach(l => {
  lang(l);
  [fresh, old].forEach(m => {
    visible(m).forEach(txt => ok(txt.indexOf('PLACE') < 0, 'R1 ' + l + ': «' + txt + '»'));
    ok(IB.subjectOf(m).indexOf(want[l][0]) >= 0, 'R1 ' + l + ' asunto sin puesto: «' + IB.subjectOf(m) + '»');
    ok(IB.summaryOf(m).indexOf(want[l][0]) >= 0, 'R1 ' + l + ' resumen sin puesto: «' + IB.summaryOf(m) + '»');
  });
  ok(IB.summaryOf(oldEs).indexOf(want[l][1]) >= 0, 'R1 ' + l + ' resultado guardado en otro idioma: «' + IB.summaryOf(oldEs) + '»');
  ok(DCS.i18n.result('PLACE:15') === want[l][0], 'R1 ' + l + ' i18n.result(PLACE:15) = ' + DCS.i18n.result('PLACE:15'));
});

/* R2: aviso de no afiliación */
LANGS.forEach(l => {
  lang(l);
  const disc = DCS.t('about.disclaimer');
  ok(disc && disc !== 'about.disclaimer' && /Valve/.test(disc), 'R2 ' + l + ': falta el texto del aviso');
  ok(S.home().indexOf(disc) >= 0, 'R2 ' + l + ': la portada no muestra el aviso');
  ok(S.about().indexOf(disc) >= 0, 'R2 ' + l + ': «Acerca de» no muestra el aviso');
});
lang('es');
ok(DCS.t('about.disclaimer') !== (lang('en'), DCS.t('about.disclaimer')), 'R2: el aviso EN es igual al ES');

/* R3: partida jugada (dos temporadas); ninguna cadena visible de la Bandeja con «PLACE:» */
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
let tours = 0, scanned = 0;
['QA01-R3a', 'QA01-R3b'].forEach(seed => {
  const p = newCareer(seed);
  DCS.game.state = p; DCS.runtime.bind(p);
  const y0 = p.year; let g = 0;
  while (p.year < y0 + 2 && !p.finished && g++ < 9000) step(p);
  LANGS.forEach(l => {
    lang(l);
    (p.inbox || []).forEach(m => {
      if (m.category === 'tournaments') tours++;
      visible(m).forEach(txt => { scanned++; ok(String(txt).indexOf('PLACE:') < 0, 'R3 ' + seed + ' ' + l + ': «' + txt + '»'); });
    });
  });
});
ok(tours > 0, 'R3: la partida jugada no dejó mensajes de torneo');
lang('es');

console.log('OK: release-test — PLACE:n resuelto en Bandeja ES/EN (nuevo y antiguo), aviso de no afiliación en portada y Acerca de ES/EN, ' + tours + ' mensajes de torneo y ' + scanned + ' cadenas de Bandeja sin «PLACE:»');
