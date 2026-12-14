/* FIX-07 · la UI solo escribe en el motor a través de DCS.game.
   A1/A2: escaneo estático de la zona UI (todo lo que hay tras el cierre
   de la fachada DCS.game). A3-A5: cada acción valida antes de mutar,
   es atómica y guarda exactamente una vez. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const load = require('./load-dist');
const DCS = load();
const G = DCS.game, E = DCS.engine;
DCS.ui = DCS.ui || {};
DCS.ui.app = Object.assign(DCS.ui.app || {}, { toast() {} });

/* ---------------- A1/A2: escaneo estático ---------------- */
const MARKER = '  DCS.game = game;';
const html = fs.readFileSync(load.DIST, 'utf8');
const at = html.indexOf(MARKER);
assert(at > 0, 'no se encuentra el cierre de la fachada DCS.game');
const ui = html.slice(at + MARKER.length);

/* Lecturas que la UI puede llamar directamente. Las marcadas «perezosa»
   inicializan un campo vacío de forma idempotente (lo mismo que hace la
   carga) y nunca guardan; no cambian el juego. Recuento congelado: si
   cambia, revisa la llamada nueva y actualiza aquí. */
const READS = {
  'persona.harmony': [1, 'lectura (convivencia de la plantilla, PERSONA-01)'],
  'decisions.laneAllowed': [1, 'lectura pura (TAC-01: opciones de línea según la posición)'],
  'inbox.list': [1, 'lectura (ensure perezosa de state.inbox)'],
  'inbox.unreadCount': [3, 'lectura (ensure perezosa; UI-03: pendientes del centro de acción)'],
  'inbox.get': [1, 'lectura (ensure perezosa)'],
  'inbox.isExpired': [2, 'lectura'],
  'inbox.resultOf': [1, 'texto'], 'inbox.subjectOf': [2, 'texto'], 'inbox.fromOf': [2, 'texto'],
  'inbox.bodyOf': [1, 'texto'], 'inbox.summaryOf': [1, 'texto'],
  'market.isOfferExpired': [1, 'lectura; llamada interna del módulo inbox, definido tras la fachada'],
  'market.profile': [2, 'lectura (rng local derivado de la semilla, no consume el de partida)'],
  'market.marketReach': [1, 'lectura'],
  'market.offerDaysLeft': [2, 'lectura (ensureFaMarket perezosa)'],
  'tournaments.displayStage': [4, 'texto'], 'tournaments.formatLabel': [2, 'texto'],
  'tournaments.calendarLabel': [2, 'texto (UI-03: próximo evento del calendario)'], 'tournaments.bracketPath': [1, 'lectura'],
  'tournaments.groupRecord': [2, 'lectura'], 'tournaments.cutOf': [1, 'lectura'],
  'tournaments.seriesConsequence': [1, 'texto'], 'tournaments.getMatchResultType': [1, 'lectura'],
  'finance.snapshot': [5, 'lectura (UI-07: patrimonio en el legado en curso); pull() concilia cash con career.earnings de forma idempotente, igual que la carga'],
  'progression.planWindow': [3, 'lectura (plan, foco del hero pool en entrenamiento y en el perfil UI-04)'], 'progression.planEffects': [1, 'lectura'],
  'stats.averages': [7, 'lectura'],
  'stats.blank': [1, 'crea un acumulador local nuevo'],
  'heroes.preferredHeroes': [3, 'lectura (ensurePreferred perezosa y determinista; UI-03: héroe del dashboard; UI-04: perfil)'],
  'heroes.portraitUrl': [6, 'texto (UI-04: protagonista y hero pool del perfil; UI-05: distribución de héroes)'], 'heroes.portraitFallback': [6, 'texto (ídem)'], 'heroes.topThree': [3, 'lectura (UI-03: héroe más jugado; UI-04: perfil)'], 'heroes.get': [10, 'lectura'],
  'heroes.poolList': [3, 'lectura (UI-04: perfil; HERO-01: ensurePool perezosa, idempotente, igual que la carga; DRAFT-01: opciones de héroe)'],
  'draft.draftAuthority': [2, 'lectura pura (DRAFT-01: capitán o propuesta; TAC-01: órdenes tácticas)'], 'heroes.poolProfile': [2, 'lectura (ídem; UI-04: perfil)'],
  'performance.axisAverages': [1, 'lectura pura (POS-01: nota y ejes en informes)'], 'performance.scoutProfile': [1, 'lectura pura (POS-01: scouting de posición)'],
  'heroes.metaFor': [1, 'lectura pura (parche derivado de semilla y año)'], 'heroes.scoutReport': [1, 'lectura (ensurePool perezosa)'],
  'player.perceivedPotential': [1, 'lectura'], 'player.scoutingOpinion': [1, 'texto'],
  'world.getTeam': [3, 'lectura'], 'world.rosterQuality': [1, 'lectura'], 'world.hasActiveTeam': [1, 'lectura'],
  'world.rankingTable': [1, 'lectura'], 'world.rankEntry': [1, 'lectura'], 'world.rankOf': [3, 'lectura pura (UI-03: ranking del club en el dashboard; UI-04: cabecera del perfil; UI-06: identidad del club)'],
  'contracts.yearsLeft': [1, 'lectura pura (UI-06: estado del contrato en plantilla y tu contrato)'],
  'decisions.rivalStyle': [2, 'lectura'],
  'trophies.list': [5, 'lectura (UI-04: pestaña de trofeos del perfil)'], 'trophies.slots': [4, 'lectura'],
  'trophies.newSinceLastVisit': [2, 'lectura (seenIds perezosa)'],
  'season.findUnresolvedEvent': [1, 'lectura'],
  'preseasonSpecial.bagOf': [1, 'lectura (career perezosa)']
};
/* Excepciones: escriben en el estado pero se permiten en render, sin guardar. */
const EXCEPTIONS = {
  'tournaments.syncGroupFlags': [1, 'derivación idempotente de groupLosses/eliminated desde el log de grupos (sanitizeLive hace lo mismo al cargar)'],
  'tournaments.peek': [3, 'llama a syncGroupFlags: misma derivación idempotente'],
  'stats.add': [1, 'acumula sobre el objeto local de stats.blank, no sobre el estado']
};
const MUTATING = /^(mark|remove|resolve|push|set|ensure|expire|accept|reject|negotiate|add|apply|join|leave|invest|withdraw|retire|advance|play|sync|record|merge|init|pull|close|begin|step|draw|offer|generate|create|start|wait|luxury|attach|migrate|sanitize|award|develop)/i;

function blockEnd(text, from) {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') depth++;
    else if (ch === '}' && --depth < 0) return i;
  }
  return text.length;
}

const calls = {};
const note = (k) => { calls[k] = (calls[k] || 0) + 1; };
let mm;
const direct = /DCS\.engine\.(\w+)\.(\w+)\s*\(/g;
while ((mm = direct.exec(ui))) note(mm[1] + '.' + mm[2]);
const aliasRe = /(?:var|,)\s*(\w+)\s*=\s*DCS\.engine\.(\w+)\s*[;,]/g;
while ((mm = aliasRe.exec(ui))) {
  const alias = mm[1], mod = mm[2];
  const scope = ui.slice(mm.index, blockEnd(ui, mm.index + mm[0].length));
  const re = new RegExp('(?:^|[^\\w.])' + alias + '\\.(\\w+)\\s*\\(', 'g');
  let c;
  while ((c = re.exec(scope))) note(mod + '.' + c[1]);
}

const bad = [];
for (const k of Object.keys(calls)) {
  const fn = k.split('.')[1];
  if (MUTATING.test(fn) && !EXCEPTIONS[k] && !READS[k]) bad.push('A1 escritura UI→motor fuera de DCS.game: ' + k + ' x' + calls[k]);
  else if (!READS[k] && !EXCEPTIONS[k]) bad.push('A2 llamada UI→motor sin justificar: ' + k + ' x' + calls[k]);
}
for (const [k, [n]] of Object.entries(Object.assign({}, READS, EXCEPTIONS))) {
  if ((calls[k] || 0) !== n) bad.push('A2 recuento cambiado: ' + k + ' esperado ' + n + ', hay ' + (calls[k] || 0));
}
/* A1b (FIX-07b): escrituras directas de estado en la UI, sin motor ni DCS.game */
const DIRECT_STATE = [/\.pending\s*=(?!=)/g, /winnerOverlaySeen\s*(=(?!=)|\.push\()/g];
DIRECT_STATE.forEach(re => {
  const hits = ui.match(re) || [];
  if (hits.length) bad.push('A1 escritura directa de estado en la UI: ' + re + ' x' + hits.length);
});
if (process.argv.includes('--dump')) console.log(JSON.stringify(calls, null, 1));
if (bad.length) { bad.forEach(b => console.log('FALLO ' + b)); process.exit(1); }

/* ---------------- A3-A5: acciones ---------------- */
let saves = 0;
const realSave = DCS.store.save;
DCS.store.save = function () { saves++; return realSave.apply(this, arguments); };

const opts = { seed: 'SAVE-1', name: 'Test', nick: 'ui', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' };
const J = () => JSON.stringify(G.state);

function fresh() {
  G.start(opts);
  const s = G.state;
  assert(s.offers && s.offers.length >= 2, 'el fixture necesita al menos dos ofertas');
  s.offers.forEach(o => E.inbox.pushOffer(s, o));
  G.persist();
  return s;
}
function offerMail(s, offerId) {
  return (s.inbox || []).find(m => m.meta && m.meta.offerId === offerId && !m.resolved);
}
/* exactamente n guardados y devuelve el resultado */
function once(label, fn, n = 1) {
  saves = 0;
  const r = fn();
  assert.strictEqual(saves, n, label + ': ' + saves + ' guardados, se esperaban ' + n);
  return r;
}
/* negativo: ok:false, sin guardar, estado idéntico */
function noop(label, fn) {
  const before = J();
  const r = once(label, fn, 0);
  assert(r && r.ok === false, label + ': debe devolver ok:false');
  assert.strictEqual(J(), before, label + ': no debe mutar el estado');
}

/* A3: correo — leer, alternar, borrar */
let s = fresh();
let m0 = offerMail(s, s.offers[0].id);
once('markMailRead', () => G.markMailRead(m0.id, true));
assert.strictEqual(E.inbox.get(G.state, m0.id).read, true);
once('toggle', () => G.markMailRead(m0.id));
assert.strictEqual(E.inbox.get(G.state, m0.id).read, false);
once('deleteMail', () => G.deleteMail(m0.id));
assert.strictEqual(E.inbox.get(G.state, m0.id).deleted, true);

/* A5: negativos */
noop('markMailRead inexistente', () => G.markMailRead('nope', true));
noop('deleteMail inexistente', () => G.deleteMail('nope'));
noop('mailAction inexistente', () => G.mailAction('nope', 0));
noop('acceptOfferAndMail inexistente', () => G.acceptOfferAndMail('nope'));
noop('rejectOfferAndMail inexistente', () => G.rejectOfferAndMail('nope'));

/* A3: aceptar desde Ofertas cierra todos los correos de ofertas */
s = fresh();
let off = s.offers[0];
let r = once('acceptOfferAndMail', () => G.acceptOfferAndMail(off.id));
assert(r.ok && G.state.player.teamId === off.teamId, 'firma con el equipo');
assert(!(G.state.inbox || []).some(m => m.category === 'offers' && !m.resolved), 'correos de oferta resueltos');
noop('acceptOfferAndMail ya firmada', () => G.acceptOfferAndMail(off.id));

/* A3: rechazar desde Ofertas */
s = fresh();
off = s.offers[0];
r = once('rejectOfferAndMail', () => G.rejectOfferAndMail(off.id));
assert(r.ok && !G.state.offers.some(o => o.id === off.id), 'oferta rechazada');
assert(!offerMail(G.state, off.id), 'su correo resuelto');

/* A3: aceptar y rechazar desde el correo */
s = fresh();
off = s.offers[1];
let mail = offerMail(s, off.id);
r = once('mailAction accept', () => G.mailAction(mail.id, 0));
assert(r.ok && r.center && G.state.player.teamId === off.teamId, 'firma desde el correo');
noop('mailAction ya resuelto', () => G.mailAction(mail.id, 0));
s = fresh();
off = s.offers[0];
mail = offerMail(s, off.id);
r = once('mailAction reject', () => G.mailAction(mail.id, 1));
assert(r.ok && E.inbox.get(G.state, mail.id).resolved, 'correo rechazado resuelto');
/* navegación: sin guardar */
mail = offerMail(G.state, G.state.offers[0].id);
r = once('mailAction view-offers', () => G.mailAction(mail.id, 2), 0);
assert(r.ok && r.nav, 'acción de navegación');

/* A5: correo caducado → se resuelve como caducado con un único guardado */
mail.meta.expiresDay = -1;
r = once('mailAction caducado', () => G.mailAction(mail.id, 0));
assert(r.ok && r.expired && E.inbox.get(G.state, mail.id).resultKey === 'inbox.expired', 'caducado');

/* A3: pretemporada (modal y correo) */
s = fresh();
s.pending = null;
E.preseasonSpecial.offer(s, DCS.runtime.get());
r = once('resolvePreseasonChoice', () => G.resolvePreseasonChoice('reject'));
assert(r && r.ok && G.state.pending === null, 'pretemporada resuelta y pendiente cerrado');
s = fresh();
s.pending = null;
E.preseasonSpecial.offer(s, DCS.runtime.get());
const psMail = E.inbox.pushPreseasonSpecial(s);
r = once('mailAction preseason', () => G.mailAction(psMail.id, 1));
assert(r.ok && E.inbox.get(G.state, psMail.id).resolved, 'correo de pretemporada resuelto');

/* A3: trofeos */
once('trophiesSeen', () => G.trophiesSeen(['t-1']));
once('championSeen', () => G.championSeen({ id: 't-2', name: 'The International', teamName: 'X' }));
assert(G.state.career.trophyRoomSeen.indexOf('t-2') >= 0, 'campeón marcado como visto');

/* A3: evento (modal y correo) */
function toEvent() {
  for (let i = 0; i < 200 && !G.state.finished; i++) {
    const st = G.state;
    if (st.pending && st.pending.type === 'event') return true;
    if (st.offers && st.offers.length && !st.player.teamId) { G.acceptOffer(st.offers[0].id); continue; }
    if (st.pending) {
      const p = st.pending.type;
      if (p === 'tournament') { if (!st.season.liveTour.done) G.simTournament(); else G.continueCalendar(); }
      else if (p === 'wealth') G.resolveWealth(false);
      else if (p === 'retirement') G.answerRetirement(false);
      else if (p === 'preseasonSpecial') G.resolvePreseasonChoice('reject');
      else st.pending = null;
      continue;
    }
    if (st.offers && st.offers.length) { G.declineOffers(); continue; }
    G.advance();
  }
  return false;
}
fresh();
assert(toEvent(), 'el fixture debe llegar a un evento pendiente');
const evSnap = J();
const evId = DCS.engine.season.findUnresolvedEvent(G.state).id;
const evMail = () => (G.state.inbox || []).find(m => m.meta && m.meta.eventId === evId);
assert(evMail(), 'el evento tiene correo');
r = once('resolveEventAndMail', () => G.resolveEventAndMail(0));
assert(r && r.event && evMail().resolved, 'evento y su correo resueltos');
G.state = JSON.parse(evSnap);
DCS.runtime.bind(G.state);
r = once('mailAction choose-event', () => G.mailAction(evMail().id, 0));
assert(r.ok && r.center && evMail().resolved && !DCS.engine.season.findUnresolvedEvent(G.state), 'evento resuelto desde el correo');

/* A4: fallo a mitad de acceptOfferAndMail → estado y rng intactos, 0 guardados */
s = fresh();
off = s.offers[0];
const before = J();
const cur = DCS.runtime.get().cursor;
const realResolve = E.inbox.resolve;
E.inbox.resolve = function () { throw new Error('fallo inyectado'); };
saves = 0;
assert.throws(() => G.acceptOfferAndMail(off.id), /fallo inyectado/);
E.inbox.resolve = realResolve;
assert.strictEqual(saves, 0, 'A4: no guarda');
assert.strictEqual(J(), before, 'A4: estado idéntico al previo');
assert.strictEqual(DCS.runtime.get().cursor, cur, 'A4: cursor del rng restaurado');
assert.strictEqual(DCS.runtime.state, G.state, 'A4: runtime ligado al estado restaurado');
r = once('acceptOfferAndMail tras rollback', () => G.acceptOfferAndMail(off.id));
assert(r.ok, 'tras el rollback la acción funciona');

/* FIX-07b: negociar, overlay de campeón, inversión en dos pasos y pending */
{
  let s7 = fresh();
  const oid = s7.offers[0].id;
  r = once('negotiateOffer', () => G.negotiateOffer(oid));
  assert(r.ok, 'negociar la primera vez');
  noop('negotiateOffer agotada', () => G.negotiateOffer(oid));
  noop('negotiateOffer inexistente', () => G.negotiateOffer('nope'));
  /* rollback: si el motor lanza, estado y rng vuelven atrás y no se guarda */
  const oid2 = G.state.offers.find(o => !o.negotiated).id;
  const realNeg = E.market.negotiateOffer;
  E.market.negotiateOffer = function (st, id) { st.offers[0].salary += 999999; throw new Error('fallo inyectado'); };
  const before7 = J();
  saves = 0;
  assert.throws(() => G.negotiateOffer(oid2));
  E.market.negotiateOffer = realNeg;
  assert.strictEqual(saves, 0, 'negotiateOffer con fallo no guarda');
  assert.strictEqual(J(), before7, 'negotiateOffer con fallo no deja estado parcial');

  assert.strictEqual(once('markWinnerOverlaySeen', () => G.markWinnerOverlaySeen('t-1')), true);
  assert.strictEqual(once('markWinnerOverlaySeen repetido', () => G.markWinnerOverlaySeen('t-1'), 0), false);

  noop('reviewInvestment inválida', () => G.reviewInvestment({ cat: 'funds', amount: 0 }));
  noop('confirmInvestment sin revisión', () => G.confirmInvestment());
  once('reviewInvestment', () => G.reviewInvestment({ cat: 'funds', amount: 10000 }));
  assert.strictEqual(G.state.pending.type, 'investReview');
  r = once('confirmInvestment', () => G.confirmInvestment());
  assert.strictEqual(G.state.pending, null, 'confirmar limpia la revisión');
  once('reviewInvestment 2', () => G.reviewInvestment({ cat: 'funds', amount: 10000 }));
  assert.strictEqual(once('cancelInvestment', () => G.cancelInvestment()), true);
  assert.strictEqual(once('clearPending vacío', () => G.clearPending('event'), 0), false);
}

const nCalls = Object.values(calls).reduce((a, b) => a + b, 0);
console.log('OK: ui-actions — ' + Object.keys(calls).length + ' funciones/' + nCalls + ' llamadas UI→motor justificadas, ' +
  Object.keys(EXCEPTIONS).length + ' excepciones; acciones atómicas con 1 guardado, rollback y negativos sin guardar');
