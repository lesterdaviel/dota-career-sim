/* FIX-01 · integridad de guardado: carga válida, migración fallida,
   guardado corrupto con recuperación, cupo lleno y exportar/importar. */
'use strict';
const assert = require('assert');
const DCS = require('./load-dist')();
const S = DCS.store, G = DCS.game, LS = global.localStorage;
const KEY = S.KEY, BAK = S.BACKUP_KEY, BAD = S.CORRUPT_KEY;
const toasts = [];
DCS.ui = DCS.ui || {};
DCS.ui.app = Object.assign(DCS.ui.app || {}, { toast: m => toasts.push(m) });

function play(n) {
  for (let i = 0; i < n && !G.state.finished; i++) {
    const s = G.state;
    if (s.offers && s.offers.length) { G.acceptOffer(s.offers[0].id); continue; }
    if (s.pending) {
      const p = s.pending.type;
      if (p === 'tournament') { if (!s.season.liveTour.done) G.simTournament(); else G.continueCalendar(); }
      else if (p === 'event') G.resolveEvent(0);
      else if (p === 'wealth') G.resolveWealth(false);
      else if (p === 'retirement') G.answerRetirement(false);
      else s.pending = null;
      continue;
    }
    G.advance();
  }
}
const opts = { seed: 'SAVE-1', name: 'Test', nick: 'saver', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' };

/* 1. partida válida: guarda, carga y conserva la carrera; hay copia de seguridad al cambiar de año */
G.start(opts);
play(60);
G.persist();
assert(G.state.year > new Date().getFullYear(), 'la carrera debe haber pasado de año');
const snap = JSON.stringify(G.state);
const loaded = S.load();
assert(loaded && loaded.seed === 'SAVE-1' && loaded.year === G.state.year, 'carga válida');
assert.strictEqual(S.loadIssue(), null);
assert(LS.getItem(BAK) && S.backupInfo(), 'copia de seguridad recuperable');

/* 2. exportar e importar conserva el estado */
const exported = G.exportSave();
assert.strictEqual(JSON.parse(exported).seed, 'SAVE-1');
const imp = G.importSave(exported);
assert(imp.ok, 'importa la exportación');
/* import = carga normal del mismo guardado (migrate ya rellena campos al cargar) */
const norm = s => JSON.stringify(Object.assign({}, s, { savedAt: 0 }));
assert.strictEqual(norm(G.state), norm(S.revive(exported).state), 'import = carga normal');
const orig = JSON.parse(snap);
for (const k of ['seed', 'cursor', 'year', 'finished']) assert.deepStrictEqual(G.state[k], orig[k], k);
for (const k of ['history', 'season']) assert.deepStrictEqual(G.state[k], orig[k], k + ' intacto');
for (const k of ['nick', 'age', 'role', 'attrs', 'teamId', 'contract', 'mmr', 'reputation'])
  assert.deepStrictEqual(G.state.player[k], orig.player[k], 'player.' + k);
assert.deepStrictEqual(G.state.career.acc, orig.career.acc, 'estadísticas de carrera');
/* y es estable: exportar lo importado da lo mismo */
assert.strictEqual(norm(JSON.parse(G.exportSave())), norm(G.state), 'export(import) estable');
assert(!G.importSave('{"hola":1}').ok && !G.importSave('no json').ok, 'import inválido rechazado');
assert.strictEqual(G.importSave('no json').error, 'corrupt');
assert.strictEqual(LS.getItem(KEY) && JSON.parse(LS.getItem(KEY)).seed, 'SAVE-1', 'import fallido no toca la partida');
const newer = JSON.parse(exported); newer.version = S.VERSION + 1;
assert.strictEqual(G.importSave(JSON.stringify(newer)).error, 'newer');

/* 3. migración que lanza: no rompe el arranque ni borra nada */
const good = LS.getItem(KEY);
const realInit = DCS.engine.finance.init;
DCS.engine.finance.init = () => { throw new Error('boom'); };
const origWarn = console.warn; console.warn = () => {};
assert.doesNotThrow(() => assert.strictEqual(S.load(), null));
assert.strictEqual(S.loadIssue().code, 'migrate');
assert.doesNotThrow(() => assert.strictEqual(S.peek(), null));
assert.strictEqual(LS.getItem(KEY), good, 'el guardado sigue intacto');
DCS.engine.finance.init = realInit; console.warn = origWarn;
assert(S.load(), 'arreglado el motor, la misma partida vuelve a cargar');

/* 4. guardado corrupto: recuperación desde la copia, el dañado se aparta */
LS.setItem(KEY, good.slice(0, 5000));
assert.strictEqual(S.load(), null);
assert.deepStrictEqual(S.loadIssue(), { code: 'corrupt', hasBackup: true });
assert(S.hasSave(), 'la portada sabe que hay un guardado');
G.state = null;
assert.strictEqual(G.exportSave(), good.slice(0, 5000), 'exporta el dañado tal cual');
const rs = G.restoreBackup();
assert(rs.ok && G.state && G.state.seed === 'SAVE-1', 'restaura la copia');
assert.strictEqual(LS.getItem(BAD), good.slice(0, 5000), 'dañado apartado en .corrupt');
assert(S.load(), 'tras restaurar, carga');

/* 5. empezar de cero con un guardado dañado nunca lo borra sin apartarlo */
LS.removeItem(BAD);
LS.setItem(KEY, '{roto');
G.reset();
assert.strictEqual(LS.getItem(BAD), '{roto');
assert.strictEqual(LS.getItem(KEY), null);

/* 6. cupo lleno: aviso comprensible, la partida anterior no se pierde */
G.start(opts); play(5); G.persist();
const before = LS.getItem(KEY);
const realSet = LS.setItem;
LS.setItem = function () { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; };
toasts.length = 0;
play(3);
assert.strictEqual(S.lastError(), 'quota');
assert.strictEqual(toasts.length, 1, 'un solo aviso por fallo, no uno por acción');
assert(/lleno|full/i.test(toasts[0]), 'aviso comprensible: ' + toasts[0]);
assert.strictEqual(LS.getItem(KEY), before, 'el último guardado bueno sigue ahí');
LS.setItem = realSet;
G.persist();
assert.strictEqual(S.lastError(), null, 'se recupera al haber espacio');

console.log('OK: guardado — carga válida, migración fallida sin bloqueo, corrupto recuperable, .corrupt apartado, cupo con aviso, export/import conserva la carrera.');
