'use strict';
/* MGR-01: prototipo de modo Manager sobre dist/index.html.
   `node tools/manager-test.js`. M1 borrador determinista sin tocar la
   carrera de jugador; M2 organizaciones con región, tier, plantilla,
   presupuesto y objetivos; M3 control de una organización existente con
   identidad y carrera aparte del mundo; M4 organización ficticia pequeña
   sin romper el mundo; M5 ambos modos se crean y recargan sin
   interferencia (ranuras separadas); M6 atribuciones; M7 pantallas ES/EN
   y flujo de acciones. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
const S = DCS.store, G = DCS.game, M = DCS.engine.manager, D = DCS.data;
DCS.ui = DCS.ui || {};
const toasts = [];
DCS.ui.app = Object.assign(DCS.ui.app || {}, { toast: m => toasts.push(m) });

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const who = { nick: 'boss', name: 'Ana Gestora' };
const out = [];

/* M1 · borrador determinista, sin guardar y sin el rng de la partida */
{
  const a = S.newManagerState({ seed: 'MGR-1', year: 2026 }), b = S.newManagerState({ seed: 'MGR-1', year: 2026 });
  ok(JSON.stringify(a.world) === JSON.stringify(b.world), 'el mundo del borrador no es determinista');
  ok(a.mode === 'manager' && !a.manager && !a.mgrCareer && !a.player, 'borrador con datos de carrera');
  ok(!(S.MGR_KEY in mem) && !(S.KEY in mem), 'el borrador escribió en el almacenamiento');
}

/* M2 · consultar organizaciones */
{
  G.manager.newDraft('MGR-2');
  let n = 0;
  D.REGION_LIST.forEach(r => {
    const list = G.manager.orgs(r);
    ok(list.length > 0 && list.every(o => o.region === r), 'región sin organizaciones: ' + r);
    ok(list.every((o, i) => !i || list[i - 1].tier <= o.tier), r + ': lista sin ordenar por tier');
    list.forEach(o => {
      const p = G.manager.preview(o.id);
      ok(p && p.region === r && [1, 2, 3].indexOf(p.tier) >= 0, 'vista previa sin región/tier ' + o.id);
      ok(p.roster.length === 5 && p.roster.every(m => m.nick && D.ROLES[m.role] && m.rating > 0), 'plantilla incompleta ' + o.id);
      ok(p.budget.total > 0 && p.budget.payroll > 0 && p.budget.room === p.budget.total - p.budget.payroll, 'presupuesto incoherente ' + o.id);
      ok(p.objectives.length === 2 && /^phrase\.expect/.test(p.objectives[0]), 'objetivos ausentes ' + o.id);
      n++;
    });
  });
  ok(n === G.manager.draft.world.teams.length, 'no se listan todas las organizaciones válidas ' + n);
  ok(G.manager.preview('no-existe') === null, 'vista previa de una organización inexistente');
  const t1 = G.manager.orgs('weu').find(o => o.tier === 1), t3 = G.manager.orgs('weu').filter(o => o.tier === 3).pop();
  ok(G.manager.preview(t1.id).budget.total > G.manager.preview(t3.id).budget.total, 'un T1 no tiene más presupuesto que un T3');
  out.push(n + ' organizaciones en ' + D.REGION_LIST.length + ' regiones');
}

/* M3 · tomar el control de una organización existente */
let mgrJson;
{
  G.manager.newDraft('MGR-3');
  const before = JSON.stringify(G.manager.draft.world);
  const pick = G.manager.orgs('cn')[0];
  ok(!G.manager.start({ teamId: pick.id }, { nick: '  ' }).ok, 'acepta un manager sin nick');
  ok(!G.manager.start({ teamId: 'no-existe' }, who).ok, 'acepta una organización inexistente');
  ok(JSON.stringify(G.manager.draft.world) === before, 'un intento fallido modificó el borrador');
  const r = G.manager.start({ teamId: pick.id }, who);
  ok(r.ok && r.saved, 'no toma el control ' + JSON.stringify(r));
  const ms = G.manager.state;
  ok(ms.mgrCareer.teamId === pick.id && M.teamOf(ms).id === pick.id && M.controllable(M.teamOf(ms)), 'la organización no queda bajo control');
  ok(ms.manager.nick === 'boss' && ms.manager.name === 'Ana Gestora' && !ms.player, 'identidad del manager');
  /* identidad y carrera fuera del mundo compartido: el mundo queda igual */
  ok(JSON.stringify(ms.world) === before, 'tomar el control modificó el mundo compartido');
  ok(!/boss|Ana Gestora/.test(JSON.stringify(ms.world)), 'la identidad del manager se coló en el mundo');
  ok(ms.mgrCareer.budget === M.budgetOf(M.teamOf(ms)).total && ms.mgrCareer.log.length === 1, 'estado de carrera incompleto');
  ok(M.takeControl(ms, { teamId: pick.id }, who).reason === 'state', 'se puede tomar el control dos veces');
  mgrJson = mem[S.MGR_KEY];
  ok(mgrJson && !(S.KEY in mem), 'el guardado de manager no está en su ranura');
}

/* M4 · organización ficticia pequeña */
{
  G.manager.newDraft('MGR-4');
  const w0 = G.manager.draft.world;
  const tiers = w => JSON.stringify(D.REGION_LIST.map(r => [1, 2, 3].map(t => w.teams.filter(x => x.region === r && x.tier === t).length)));
  const shape0 = tiers(w0), n0 = w0.teams.length;
  const taken = w0.teams.find(t => t.region === 'sa').name;
  ok(G.manager.start({ fictional: { name: taken, region: 'sa' } }, who).reason === 'name', 'acepta un nombre ya usado');
  ok(G.manager.start({ fictional: { name: 'X', region: 'mars' } }, who).reason === 'region', 'acepta una región inexistente');
  const r = G.manager.start({ fictional: { name: 'Garage Five', region: 'sa' } }, who);
  ok(r.ok, 'no crea la organización ficticia ' + JSON.stringify(r));
  const w = G.manager.state.world, t = M.teamOf(G.manager.state);
  ok(t.name === 'Garage Five' && t.fictional && t.tier === 3 && t.region === 'sa', 'ficticia mal creada');
  ok(t.reputation <= 15 && t.resources <= 20 && M.controllable(t), 'la ficticia no es pequeña');
  ok(t.roster.every(m => m.contract && m.contract.salary > 0), 'ficticia sin contratos');
  ok(w.teams.length === n0 && tiers(w) === shape0, 'la ficticia rompe los cupos del mundo');
  ok(new Set(w.teams.map(x => x.id)).size === w.teams.length, 'ids de equipo duplicados');
  ok(DCS.engine.world.rankingTable(G.manager.state, 'sa').some(x => x.id === t.id), 'la ficticia no está en la clasificación');
  const auto = (G.manager.newDraft('MGR-4b'), G.manager.start({ fictional: { name: '', region: 'sea' } }, who));
  ok(auto.ok && M.teamOf(G.manager.state).name.length > 0, 'sin nombre no genera uno');
  /* región sin plaza de Tier 3: no se funda (no se quita un T1/T2) */
  G.manager.newDraft('MGR-4c');
  const noSlot = D.REGION_LIST.filter(r => !G.manager.canFound(r));
  noSlot.forEach(r => ok(G.manager.start({ fictional: { name: 'Z', region: r } }, who).reason === 'slot', r + ': funda sin plaza de Tier 3'));
  ok(noSlot.length < D.REGION_LIST.length, 'ninguna región admite organizaciones nuevas');
  out.push('sin plaza T3: ' + (noSlot.join('/') || 'ninguna'));
  out.push('ficticia «Garage Five» T3 SA rep ' + t.reputation + ' rec ' + t.resources);
}

/* M5 · ambos modos sin interferencia */
{
  Object.keys(mem).forEach(k => delete mem[k]);
  /* jugador primero */
  const ps = G.start({ seed: 'MGR-P', name: 'P', nick: 'playa', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  const playerJson = mem[S.KEY];
  ok(playerJson && !(S.MGR_KEY in mem), 'la carrera de jugador no se guardó en su ranura');
  const cursor = DCS.runtime.get().cursor;
  /* manager después */
  G.manager.newDraft('MGR-5');
  const pick = G.manager.orgs('eeu')[1];
  ok(G.manager.start({ teamId: pick.id }, who).ok, 'no crea la carrera de manager');
  ok(mem[S.KEY] === playerJson, 'crear la carrera de manager cambió la de jugador');
  ok(DCS.runtime.get().cursor === cursor && DCS.runtime.state === ps, 'el modo manager consumió el rng de la partida');
  /* guardar la de jugador no toca la de manager, y al revés */
  const mj = mem[S.MGR_KEY];
  G.persist();
  ok(mem[S.MGR_KEY] === mj, 'guardar la de jugador tocó la de manager');
  S.save(G.manager.state);
  ok(JSON.parse(mem[S.KEY]).player.nick === 'playa', 'save() de un estado manager escribió en la ranura de jugador');
  /* recargar ambos */
  const p2 = S.load(), m2 = S.loadManager();
  ok(p2 && p2.player.nick === 'playa' && !p2.mode, 'no recarga la carrera de jugador');
  ok(m2 && m2.mgrCareer.teamId === pick.id && m2.manager.nick === 'boss', 'no recarga la carrera de manager');
  ok(JSON.stringify(m2.world) === JSON.stringify(G.manager.state.world), 'la recarga cambia el mundo del manager');
  ok(G.manager.resume().mgrCareer.teamId === pick.id && G.resume().player.nick === 'playa', 'resume de algún modo falla');
  /* nueva carrera de jugador: la de manager sigue */
  S.clear();
  G.start({ seed: 'MGR-P2', name: 'Q', nick: 'otra', nationality: 'España', region: 'na', role: 'carry', archetype: 'mechanical' });
  ok(S.peekManager() && S.peekManager().team === pick.name, 'una carrera de jugador nueva borró la de manager');
  /* nueva carrera de manager: la de jugador sigue */
  const pj = mem[S.KEY];
  G.manager.newDraft('MGR-5b');
  ok(G.manager.start({ fictional: { name: 'Nueva Org', region: 'weu' } }, who).ok, 'no reemplaza la carrera de manager');
  ok(mem[S.KEY] === pj && S.peekManager().team === 'Nueva Org', 'reemplazar la de manager tocó la de jugador');
  /* la ranura de jugador rechaza un guardado de manager (importar/restaurar) */
  const imp = S.importJson(mem[S.MGR_KEY]);
  ok(!imp.ok && mem[S.KEY] === pj, 'importar un manager pisó la carrera de jugador');
  ok(S.revive(mem[S.MGR_KEY]).error === 'invalid', 'revive acepta un manager en la ranura de jugador');
  /* guardado de manager dañado: no carga ni toca la otra ranura */
  const good = mem[S.MGR_KEY];
  const bad = JSON.parse(good); bad.mgrCareer.teamId = 'fantasma'; mem[S.MGR_KEY] = JSON.stringify(bad);
  ok(S.loadManager() === null && S.peekManager() === null, 'carga un manager sin organización válida');
  mem[S.MGR_KEY] = '{roto';
  ok(S.loadManager() === null && S.load().player.nick === 'otra', 'manager corrupto afecta a la carrera de jugador');
  mem[S.MGR_KEY] = good;
  /* migración compatible: guardados antiguos sin mode siguen siendo de jugador */
  const legacy = JSON.parse(pj); delete legacy.mode;
  ok(S.revive(JSON.stringify(legacy)).state, 'un guardado de jugador sin discriminador ya no carga');
  out.push('ranuras ' + S.KEY + ' / ' + S.MGR_KEY + ' independientes');
}

/* M6 · atribuciones */
{
  ['tacticalOrders', 'laneFocusOrders', 'roster', 'budget'].forEach(k => ok(M.can(k), 'el manager no puede ' + k));
  ['execution', 'academy', 'facilities', 'staff'].forEach(k => ok(!M.can(k), 'el manager puede ' + k));
  /* las órdenes del manager se aplican siempre (TAC-01, mode manager) */
  const DEC = DCS.engine.decisions;
  const open = { maps: [], oppLevel: 60 };
  const r = DEC.resolveMods(open, Object.assign({}, { roshan: 'contest', lane: 'press', focus: 'obj' }), 'balanced', new DCS.rng.Rng('MGR-6', 0), { role: 'mid', authority: 0, mode: 'manager', attrs: {} });
  ok(!r.events.some(e => /proposalIgnored/.test(e.k)) && r.events.some(e => /roshan(Win|Lose)/.test(e.k)) && r.events.some(e => /lane/.test(e.k)), 'las órdenes del manager no se aplican');
}

/* M7 · pantallas ES/EN y flujo de acciones */
{
  const app = DCS.ui.app, SC = DCS.ui.screens;
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const home = SC.home();
    ok(home.indexOf('data-action="mgr-new"') >= 0 && home.indexOf('data-action="mgr-continue"') >= 0 && home.indexOf('Nueva Org') >= 0, lang + ': portada sin modo Manager');
    ok(home.indexOf('data-action="new-career"') >= 0 || home.indexOf('data-action="continue"') >= 0, lang + ': portada sin Player Career');
    G.manager.newDraft('MGR-7');
    const pick = G.manager.orgs('weu')[0];
    const html = SC.mgrCreate({ region: 'weu', teamId: pick.id, nick: '', name: '', orgName: '' });
    ok(html.indexOf(pick.name) >= 0 && html.indexOf('data-action="mgr-confirm"') >= 0 && html.indexOf('data-value="__new"') >= 0, lang + ': creación sin organizaciones');
    ok(/T[123]/.test(html) && html.indexOf(DCS.i18n.t('mgr.budgetTotal')) >= 0 && html.indexOf(DCS.i18n.t('mgr.objectives')) >= 0, lang + ': creación sin tier/presupuesto/objetivos');
    ok(!/mgr\.|phrase\.expect/.test(html.replace(/data-action="mgr-[a-z]+"/g, '')), lang + ': textos de manager sin traducir');
    const fict = SC.mgrCreate({ region: 'weu', teamId: '__new', nick: '', name: '', orgName: '' });
    ok(fict.indexOf('id="m-org"') >= 0, lang + ': sin formulario de organización ficticia');
  });
  DCS.i18n.setLang('es', { render: false });
  /* flujo por acciones, con los campos del formulario simulados */
  const fields = { 'm-nick': 'dt', 'm-name': '', 'm-org': '' };
  const realGet = document.getElementById;
  document.getElementById = id => (id in fields ? { value: fields[id] } : realGet(id));
  app.root = { innerHTML: '', setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
  global.scrollTo = window.scrollTo = () => {};
  const pj = mem[S.KEY];
  app.handle('mgr-new');
  ok(app.view === 'mgr-create' && app.root.innerHTML.indexOf('mgr-create') >= 0, 'mgr-new no abre la creación');
  app.handle('mgr-region', 'sea');
  const target = G.manager.orgs('sea')[0];
  app.handle('mgr-pick', target.id);
  ok(app.root.innerHTML.indexOf(target.name) >= 0 && app.mgrDraft.nick === 'dt', 'elegir organización no la muestra o pierde el nick');
  app.handle('mgr-confirm');
  ok(app.view === 'mgr-hub' && app.root.innerHTML.indexOf(target.name) >= 0 && app.root.innerHTML.indexOf('dt') >= 0, 'confirmar no lleva a la sede');
  ok(S.peekManager().team === target.name && mem[S.KEY] === pj, 'el flujo de UI no guarda bien la carrera de manager');
  app.handle('mgr-home');
  G.manager.state = null;
  app.handle('mgr-continue');
  ok(app.view === 'mgr-hub' && G.manager.state.mgrCareer.teamId === target.id, 'continuar como manager no recarga');
  fields['m-nick'] = '';
  app.handle('mgr-new'); app.handle('mgr-pick', G.manager.orgs('weu')[0].id); app.handle('mgr-confirm');
  ok(app.view === 'mgr-create' && toasts.length && S.peekManager().team === target.name, 'sin nick no debe crear ni pisar el guardado');
  document.getElementById = realGet;
}

/* M8 · copia de seguridad, exportar e importar la carrera de manager */
{
  Object.keys(mem).forEach(k => delete mem[k]);
  G.start({ seed: 'MGR-8P', name: 'P', nick: 'jug', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  const pj = mem[S.KEY];
  G.manager.newDraft('MGR-8a');
  const a = G.manager.orgs('weu')[0];
  ok(G.manager.start({ teamId: a.id }, { nick: 'uno' }).ok && G.manager.backupInfo() === null, 'copia sin carrera anterior');
  const exported = G.manager.exportSave();
  ok(S.reviveManager(exported).state.mgrCareer.teamId === a.id, 'la exportación no es la carrera');
  /* una nueva carrera aparta la anterior como copia */
  G.manager.newDraft('MGR-8b');
  const b = G.manager.orgs('eeu')[0];
  ok(G.manager.start({ teamId: b.id }, { nick: 'dos' }).ok, 'segunda carrera');
  const bk = G.manager.backupInfo();
  ok(bk && bk.nick === 'uno' && bk.team === a.name, 'la carrera reemplazada no queda como copia ' + JSON.stringify(bk));
  /* restaurar: vuelve la anterior y la actual pasa a ser la copia */
  ok(G.manager.restoreBackup().ok && G.manager.state.manager.nick === 'uno' && S.peekManager().nick === 'uno', 'no restaura la copia');
  ok(G.manager.backupInfo().nick === 'dos', 'restaurar pierde la carrera actual');
  /* importar: válido entra, el resto no toca nada */
  ok(G.manager.importSave(exported).ok && S.peekManager().team === a.name, 'no importa una exportación válida');
  const before = mem[S.MGR_KEY];
  ['{roto', '', pj, JSON.stringify({ mode: 'manager', world: { teams: [] } })].forEach((j, i) => {
    const r = G.manager.importSave(j);
    ok(!r.ok && r.error && mem[S.MGR_KEY] === before, 'importación inválida ' + i + ' aceptada o pisó el guardado');
  });
  ok(G.manager.importSave(pj).error === 'invalid', 'acepta una carrera de jugador como manager');
  const newer = JSON.parse(exported); newer.version = 999;
  ok(G.manager.importSave(JSON.stringify(newer)).error === 'newer', 'acepta un guardado de una versión futura');
  ok(mem[S.KEY] === pj, 'copias e importaciones de manager tocaron la carrera de jugador');
  /* portada: exportar, importar y recuperar copia */
  DCS.i18n.setLang('es', { render: false });
  const home = DCS.ui.screens.home();
  ok(/data-action="mgr-export"/.test(home) && /data-action="mgr-import"/.test(home) && /id="dcs-import-mgr"/.test(home) && /data-action="mgr-restore"/.test(home), 'portada sin herramientas de guardado de manager');
  ok(!/mgr\.(export|import|restore)/.test(home), 'herramientas sin traducir');
  out.push('copia, restaurar y exportar/importar de manager');
}

console.log('OK: manager — borrador determinista, organizaciones con región, tier, plantilla, presupuesto y objetivos; control de una existente o de una ficticia pequeña sin romper el mundo; ' +
  'identidad y carrera fuera del mundo compartido; jugador y manager se crean y recargan sin interferencia; atribuciones; pantallas ES/EN y flujo: ' + out.join('; '));
