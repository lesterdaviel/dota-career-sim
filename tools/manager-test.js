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

/* M9 (MGR-02) · plantilla: fichar, sustituir, liberar e impedir operaciones inválidas, con el mercado y los contratos compartidos */
{
  Object.keys(mem).forEach(k => delete mem[k]);
  const K = DCS.engine.contracts, W = DCS.engine.world;
  G.manager.newDraft('MGR-9');
  const pick = G.manager.orgs('weu')[0];
  ok(G.manager.start({ teamId: pick.id }, who).ok, 'M9: sin carrera');
  const st = () => G.manager.state, team = () => M.teamOf(st());
  ok(st().world.freeAgents.length > 0 && st().world.faSeeded, 'M9: mercado inicial vacío');
  /* vista: cinco posiciones con contrato, héroes y rendimiento */
  const v0 = G.manager.roster();
  ok(v0.slots.length === 5 && v0.slots.map(x => x.role).join() === D.ROLE_LIST.join() && v0.slots.every(x => x.m), 'M9: no hay cinco posiciones');
  v0.slots.forEach(x => {
    ok(x.m.salary > 0 && x.m.years >= 0 && x.m.heroes.length === 3 && x.m.heroes.every(h => h.name && !/npc_dota/.test(h.name) && h.v >= 5 && h.v <= 95), 'M9: titular sin contrato o héroes ' + x.m.nick);
    ok(x.m.rating > 0 && x.m.strengths.length === 2, 'M9: titular sin rendimiento ' + x.m.nick);
  });
  /* A1 · fichar un agente libre */
  const fa = G.manager.market('mid').find(x => !x.reason);
  ok(fa, 'M9: ningún agente libre fichable');
  const pay0 = v0.budget.payroll, n0 = st().world.freeAgents.length, tr0 = st().world.transfers.length;
  const r1 = G.manager.sign(fa.id);
  ok(r1.ok && team().bench.length === 1 && team().bench[0].id === fa.id, 'A1: el fichaje no llega al banquillo');
  ok(!st().world.freeAgents.some(m => m.id === fa.id) && st().world.freeAgents.length === n0 - 1, 'A1: sigue en el mercado');
  const c = team().bench[0].contract;
  ok(c && c.salary === fa.ask && K.validate(c, team(), 0).length === 0 && c.signedYear === st().year, 'A1: contrato compartido inválido ' + JSON.stringify(c));
  const lastTr = st().world.transfers[st().world.transfers.length - 1];
  ok(st().world.transfers.length === tr0 + 1 && lastTr.reason === 'freeAgent' && lastTr.teamId === pick.id && lastTr.in === fa.id, 'A1: sin registro en world.transfers');
  ok(G.manager.roster().budget.payroll === pay0 + fa.ask, 'A1: la masa salarial no incluye el fichaje');
  ok(JSON.parse(mem[S.MGR_KEY]).world.teams.find(t => t.id === pick.id).bench[0].id === fa.id, 'A1: el fichaje no se guardó');
  /* A2 · sustituir un titular */
  const oldMid = team().roster.find(m => m.role === 'mid');
  const r2 = G.manager.substitute(fa.id);
  ok(r2.ok && team().roster.find(m => m.role === 'mid').id === fa.id && team().bench[0].id === oldMid.id, 'A2: la sustitución no intercambia titular y suplente');
  ok(M.validLineup(team()) && M.controllable(team()), 'A2: alineación inválida tras sustituir');
  /* liberar: solo suplentes; vuelve al mercado compartido sin contrato */
  ok(G.manager.release(fa.id).reason === 'starter', 'liberar a un titular');
  const r3 = G.manager.release(oldMid.id);
  ok(r3.ok && team().bench.length === 0 && st().world.freeAgents.some(m => m.id === oldMid.id && !m.contract && m.region === pick.region), 'la liberación no devuelve al jugador al mercado');
  ok(st().world.transfers[st().world.transfers.length - 1].reason === 'release', 'liberación sin registro');
  /* A3 · impedir contrataciones inválidas sin tocar nada */
  const frozen = () => JSON.stringify(st());
  const deny = (r, why, msg) => {
    const before = frozen(), saved = mem[S.MGR_KEY];
    const out = r();
    ok(!out.ok && out.reason === why, 'A3: ' + msg + ' → ' + JSON.stringify(out));
    ok(frozen() === before && mem[S.MGR_KEY] === saved, 'A3: ' + msg + ' modificó o guardó el estado');
  };
  deny(() => G.manager.sign(fa.id), 'gone', 'fichar a quien ya no está en el mercado');
  deny(() => G.manager.sign('no-existe'), 'gone', 'fichar a un jugador inexistente');
  /* duplicado: un titular de otro club colado en el pool de agentes libres */
  const rival = st().world.teams.find(t => t.id !== pick.id).roster[0];
  st().world.freeAgents.push(rival);
  deny(() => G.manager.sign(rival.id), 'dup', 'fichar a un jugador con club');
  st().world.freeAgents.pop();
  /* banquillo lleno */
  const two = G.manager.market().filter(x => !x.reason).slice(0, 3);
  ok(G.manager.sign(two[0].id).ok && G.manager.sign(two[1].id).ok, 'A3: no llena el banquillo');
  deny(() => G.manager.sign(two[2].id), 'bench', 'fichar con el banquillo lleno');
  /* presupuesto: un suplente con un salario enorme agota la masa salarial */
  ok(G.manager.release(two[1].id).ok, 'A3: liberar para hacer hueco');
  const keep = team().bench[0].contract.salary;
  team().bench[0].contract.salary = M.budgetOf(team()).total;
  deny(() => G.manager.sign(two[2].id), 'budget', 'fichar sin presupuesto');
  team().bench[0].contract.salary = keep;
  /* techo salarial y proyecto (reglas del mercado compartido): un T3 no paga a la estrella */
  G.manager.newDraft('MGR-9b');
  const small = G.manager.orgs('sa').filter(o => o.tier === 3).pop();
  ok(G.manager.start({ teamId: small.id }, who).ok, 'A3: sin carrera T3');
  const pricey = M.marketFor(st(), null, 999).find(x => x.reason === 'ask');
  ok(pricey, 'A3: ningún agente por encima del techo salarial de un T3');
  deny(() => G.manager.sign(pricey.id), 'ask', 'fichar por encima del techo salarial');
  ok(W.faEligibility(team(), Object.assign({}, st().world.freeAgents[0], { retiring: true })) === 'retiring', 'A3: acepta a quien se retira');
  /* sustitución inválida: suplente sin puesto en la alineación */
  const ok3 = G.manager.market().find(x => !x.reason);
  ok(G.manager.sign(ok3.id).ok, 'A3: no ficha en el T3');
  team().bench[0].role = 'coach';
  deny(() => G.manager.substitute(ok3.id), 'role', 'alinear a un suplente sin posición');
  team().bench[0].role = ok3.role;
  deny(() => G.manager.substitute('no-existe'), 'gone', 'sustituir con un suplente inexistente');
  /* A4 · persistir la plantilla */
  ok(G.manager.substitute(ok3.id).ok, 'A4: sustitución en el T3');
  const live = team();
  const loaded = M.teamOf(S.loadManager());
  ok(JSON.stringify(loaded.roster.map(m => m.id)) === JSON.stringify(live.roster.map(m => m.id)) &&
    JSON.stringify(loaded.bench.map(m => m.id)) === JSON.stringify(live.bench.map(m => m.id)), 'A4: la plantilla recargada no coincide');
  ok(JSON.stringify(S.loadManager().world.freeAgents.map(m => m.id)) === JSON.stringify(st().world.freeAgents.map(m => m.id)), 'A4: el mercado recargado no coincide');
  G.manager.state = null;
  ok(G.manager.resume() && M.teamOf(G.manager.state).roster.some(m => m.id === ok3.id), 'A4: continuar no recupera la plantilla');
  ok(S.loadManager().mgrCareer.log.some(e => e.k === 'mgr.log.sub'), 'A4: sin registro de operaciones');
  /* A5 · la IA sigue gestionando los demás equipos, no el del manager */
  const ms = G.manager.state, mine = M.teamOf(ms);
  const ids = JSON.stringify({ r: mine.roster.map(m => m.id), b: mine.bench.map(m => m.id) }), years0 = mine.roster.map(m => m.contract.years);
  const others = JSON.stringify(ms.world.teams.filter(t => t.id !== mine.id).map(t => t.roster.map(m => m.id + ':' + m.contract.years)));
  ms.year++;
  W.npcMarket(ms, new DCS.rng.Rng('MGR-9ai', 0));
  ok(JSON.stringify({ r: mine.roster.map(m => m.id), b: mine.bench.map(m => m.id) }) === ids, 'A5: la IA tocó la plantilla del manager');
  /* pasar la temporada sí corre para sus contratos (tiempo, no decisión de la IA) */
  ok(mine.roster.every((m, i) => years0[i] - m.contract.years <= 1), 'A5: contratos del manager alterados más allá del paso del año');
  ok(JSON.stringify(ms.world.teams.filter(t => t.id !== mine.id).map(t => t.roster.map(m => m.id + ':' + m.contract.years))) !== others, 'A5: la IA no gestionó a los demás equipos');
  ok(!ms.world.transfers.some(e => e.year === ms.year && e.teamId === mine.id), 'A5: movimientos de la IA en el club del manager');
  ok(M.controllable(mine), 'A5: alineación rota tras el mercado IA');
  ms.year--;
  out.push('fichar ' + fa.nick + ' (' + fa.ask + '), sustituir, liberar, 7 rechazos sin efecto, plantilla persistida, IA sin tocar el club');
}

/* M10 (MGR-02) · pantalla de plantilla ES/EN y flujo por acciones */
{
  const app = DCS.ui.app, SC = DCS.ui.screens;
  G.manager.newDraft('MGR-10');
  ok(G.manager.start({ teamId: G.manager.orgs('eeu')[0].id }, who).ok, 'M10: sin carrera');
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const html = SC.mgrHub();
    const v = G.manager.roster();
    ok(v.slots.every(x => html.indexOf(x.m.nick) >= 0) && v.slots.every(x => html.indexOf(x.m.heroes[0].name) >= 0), lang + ': la sede no muestra las cinco posiciones con héroes');
    ok(html.indexOf('data-action="mgr-sign"') >= 0 && html.indexOf('data-action="mgr-mrole"') >= 0 && html.indexOf(DCS.i18n.t('mgr.squad')) >= 0, lang + ': sin mercado o sin plantilla');
    ok(!/mgr\.|attrs\.|undefined|NaN/.test(html.replace(/data-action="mgr-[a-z]+"/g, '')), lang + ': textos sin traducir o valores vacíos');
  });
  DCS.i18n.setLang('es', { render: false });
  app.root = { innerHTML: '', setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
  global.scrollTo = window.scrollTo = () => {};
  app.view = 'mgr-hub';
  app.handle('mgr-mrole', 'pos5');
  const target = G.manager.market('pos5').find(x => !x.reason);
  ok(app.root.innerHTML.indexOf(target.nick) >= 0, 'M10: el filtro de posición no muestra el mercado');
  app.handle('mgr-sign', target.id);
  ok(app.root.innerHTML.indexOf('data-action="mgr-sub"') >= 0 && M.teamOf(G.manager.state).bench[0].id === target.id, 'M10: fichar desde la pantalla');
  app.handle('mgr-sub', target.id);
  ok(M.teamOf(G.manager.state).roster.some(m => m.id === target.id), 'M10: sustituir desde la pantalla');
  const n = toasts.length;
  app.handle('mgr-sign', target.id);
  ok(toasts.length === n + 1 && toasts[n] === DCS.i18n.t('mgr.why.gone'), 'M10: un fichaje inválido no avisa');
}

/* M11 (MGR-03) · finanzas de la organización: contratar, pagar un periodo, cobrar premio, recargar sin duplicar, rechazos con motivo */
{
  Object.keys(mem).forEach(k => delete mem[k]);
  const W = DCS.engine.world;
  /* economía personal en paralelo (Player Career): no debe moverse */
  G.start({ seed: 'MGR-11P', name: 'P', nick: 'jug', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  const wealth0 = JSON.stringify(G.state.wealth), pj = mem[S.KEY];
  G.manager.newDraft('MGR-11');
  const pick = G.manager.orgs('eeu')[0];
  ok(G.manager.start({ teamId: pick.id }, who).ok, 'M11: sin carrera');
  const st = () => G.manager.state, team = () => M.teamOf(st()), fin = () => st().mgrCareer.finance;
  ok(!st().wealth && fin() && M.financeOk(fin()), 'M11: caja ausente o mezclada con la economía personal');
  const v0 = G.manager.finance();
  ok(v0.balance === M.budgetOf(team()).total && v0.opening === v0.balance && v0.paid === 0 && v0.recent.length === 0, 'M11: caja inicial ' + JSON.stringify(v0));
  ok(v0.due === v0.periodCost * 4 && v0.payroll === M.budgetOf(team()).payroll && v0.future >= 0, 'M11: compromisos mal calculados');
  /* A1 · contratar: la oferta muestra coste y duración y coincide con el contrato firmado */
  const fa = G.manager.market('carry').find(x => !x.reason);
  ok(fa && fa.offer.salary === fa.ask && fa.offer.years >= 1 && fa.offer.total === fa.offer.salary * fa.offer.years, 'A1: oferta sin coste o duración');
  ok(G.manager.sign(fa.id).ok, 'A1: no ficha');
  const signed = team().bench.find(m => m.id === fa.id);
  ok(signed.contract.salary === fa.offer.salary && signed.contract.years === fa.offer.years, 'A1: el contrato firmado no es el ofertado');
  const v1 = G.manager.finance();
  ok(v1.balance === v0.balance && v1.due === v0.due + fa.offer.season && v1.payroll === v0.payroll + fa.offer.salary, 'A1: el fichaje no suma a los compromisos (o cobra de golpe)');
  /* A2 · pagar un periodo, una sola vez y en orden */
  const p1 = G.manager.pay();
  ok(p1.ok && p1.q === 1 && p1.amount === v1.periodCost, 'A2: no paga el periodo ' + JSON.stringify(p1));
  const v2 = G.manager.finance();
  ok(v2.balance === v1.balance - v1.periodCost && v2.paid === 1 && v2.due === v1.periodCost * 3 && v2.expenses === -v1.periodCost, 'A2: el pago no cuadra');
  ok(v2.recent[0].k === 'salary' && v2.recent[0].amount === -v1.periodCost, 'A2: pago sin movimiento');
  const frozen = () => JSON.stringify(st());
  const deny = (fn, why, msg) => { const b = frozen(), sv = mem[S.MGR_KEY]; const r = fn(); ok(!r.ok && r.reason === why, msg + ' → ' + JSON.stringify(r)); ok(frozen() === b && mem[S.MGR_KEY] === sv, msg + ' modificó o guardó'); };
  deny(() => M.payPeriod(st(), 1), 'paid', 'A2: pagar dos veces el mismo periodo');
  deny(() => M.payPeriod(st(), 3), 'order', 'A2: pagar un periodo saltándose otro');
  deny(() => M.payPeriod(st(), 9), 'season', 'A2: periodo fuera de la temporada');
  /* A3 · cobrar un premio con el reparto del torneo, una vez por edición */
  const tpl = Object.values(DCS.data.TOURNAMENT_TEMPLATES).find(x => DCS.data.eventPayout(st(), x, st().year, 1).teamPrize > 0);
  const other = st().world.teams.find(t => t.id !== pick.id);
  const placements = [{ teamId: pick.id, p: 1 }, { teamId: other.id, p: 2 }];
  const prize = DCS.data.eventPayout(st(), tpl, st().year, 1).teamPrize;
  ok(prize > 0, 'A3: plantilla sin premio');
  ok(W.awardRanking(st(), tpl, st().year, 1, placements, { name: 'Copa QA' }) > 0, 'A3: el reparto no se hizo');
  const v3 = G.manager.finance();
  ok(v3.balance === v2.balance + prize && v3.income === prize && v3.recent[0].k === 'prize' && v3.recent[0].label === 'Copa QA', 'A3: el premio no entra en la caja');
  ok(!team().econ && other.econ && other.econ.prize > 0, 'A3: el premio del manager acabó en la economía IA (o la IA dejó de cobrar)');
  ok(W.awardRanking(st(), tpl, st().year, 1, placements, { name: 'Copa QA' }) === 0 && G.manager.finance().balance === v3.balance, 'A3: premio cobrado dos veces');
  deny(() => M.collectPrize(st(), v3.recent[0].key, prize, 'otra vez'), 'paid', 'A3: cobrar la misma clave dos veces');
  /* el reparto se hizo directo sobre el motor: guardamos como lo haría la fachada */
  S.saveManager(st());
  /* A4 · recargar sin duplicaciones */
  const saved = JSON.parse(mem[S.MGR_KEY]).mgrCareer.finance;
  const re = S.loadManager();
  ok(re && M.financeOk(re.mgrCareer.finance) && re.mgrCareer.finance.balance === v3.balance && re.mgrCareer.finance.tx.length === saved.tx.length, 'A4: la caja recargada no coincide');
  ok(M.payPeriod(re, 1).reason === 'paid' && W.awardRanking(re, tpl, re.year, 1, placements, { name: 'Copa QA' }) === 0 && re.mgrCareer.finance.balance === v3.balance, 'A4: tras recargar se paga o cobra otra vez');
  G.manager.state = null;
  ok(G.manager.resume() && G.manager.pay().q === 2 && G.manager.finance().paid === 2, 'A4: tras continuar no sigue con el periodo siguiente');
  ok(S.loadManager().mgrCareer.finance.q === 2, 'A4: el segundo pago no se guardó');
  /* balances incoherentes: ni se guardan ni se cargan */
  const bad = JSON.parse(mem[S.MGR_KEY]); bad.mgrCareer.finance.balance += 1000;
  ok(S.reviveManager(JSON.stringify(bad)).error === 'invalid', 'balance manipulado aceptado');
  const dup = JSON.parse(mem[S.MGR_KEY]); dup.mgrCareer.finance.tx.push(dup.mgrCareer.finance.tx[0]); dup.mgrCareer.finance.balance += dup.mgrCareer.finance.tx[0].amount;
  ok(S.reviveManager(JSON.stringify(dup)).error === 'invalid', 'movimiento duplicado aceptado');
  const broken = JSON.parse(JSON.stringify(st())); broken.mgrCareer.finance.balance -= 1;
  const before = mem[S.MGR_KEY];
  ok(S.saveManager(broken) === false && mem[S.MGR_KEY] === before, 'se guardó una caja incoherente');
  /* A5 · oferta inviable: motivo visible y sin fichaje */
  const f = fin(), cut = f.balance - 1000;
  f.balance -= cut; f.opening -= cut;   /* caja casi vacía, coherente */
  ok(M.financeOk(f), 'A5: caja de prueba incoherente');
  const poor = G.manager.market().find(x => x.reason === 'funds');
  ok(poor, 'A5: ninguna oferta marcada como inviable por caja');
  deny(() => G.manager.sign(poor.id), 'funds', 'A5: fichar sin capacidad económica');
  deny(() => G.manager.pay(), 'funds', 'A5: pagar sin caja');
  DCS.i18n.setLang('es', { render: false });
  const html = DCS.ui.screens.mgrHub();
  ok(html.indexOf(DCS.i18n.t('mgr.why.funds')) >= 0 && html.indexOf(DCS.i18n.t('mgr.fin.title')) >= 0, 'A5: la pantalla no explica el rechazo');
  ok(/data-action="mgr-pay"[^>]*disabled|disabled[^>]*data-action="mgr-pay"/.test(html), 'A5: botón de pago activo sin caja');
  /* separación de economías */
  ok(JSON.stringify(G.state.wealth) === wealth0 && mem[S.KEY] === pj, 'la caja del club tocó la economía personal');
  out.push('finanzas: periodo ' + v1.periodCost + ', premio ' + prize + ' una vez, recarga sin duplicar, rechazo por caja');
}

/* M12 (MGR-03) · pantalla de finanzas ES/EN y pago desde la UI */
{
  const app = DCS.ui.app;
  G.manager.newDraft('MGR-12');
  ok(G.manager.start({ teamId: G.manager.orgs('sea')[0].id }, who).ok, 'M12: sin carrera');
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const html = DCS.ui.screens.mgrHub();
    ['mgr.fin.balance', 'mgr.fin.payroll', 'mgr.fin.future', 'mgr.fin.net'].forEach(k => ok(html.indexOf(DCS.i18n.t(k)) >= 0, lang + ': falta ' + k));
    ok(html.indexOf(DCS.i18n.t('mgr.offer', {}).split('{{')[0].slice(0, 6)) >= 0, lang + ': el mercado no muestra la oferta');
    ok(!/mgr\.|undefined|NaN/.test(html.replace(/data-action="mgr-[a-z]+"/g, '')), lang + ': textos sin traducir');
  });
  DCS.i18n.setLang('es', { render: false });
  app.view = 'mgr-hub';
  const b0 = G.manager.finance().balance;
  app.handle('mgr-pay');
  ok(G.manager.finance().paid === 1 && G.manager.finance().balance < b0 && S.loadManager().mgrCareer.finance.q === 1, 'M12: pagar desde la pantalla');
  ok(app.root.innerHTML.indexOf(DCS.i18n.t('mgr.fin.pay', { q: 2, max: 4, amount: '' }).split('·')[0].trim()) >= 0, 'M12: no ofrece el periodo siguiente');
}

/* M13 (MGR-04) · preparación de partido: plan táctico, contra-plan rival, picks/bans pedidos y serie rápida con traza */
{
  Object.keys(mem).forEach(k => delete mem[k]);
  const Dr = DCS.engine.draft, Dec = DCS.engine.decisions, W = DCS.engine.world, MT = DCS.engine.match, H = DCS.engine.heroes;
  G.start({ seed: 'MGR-13P', name: 'P', nick: 'jug', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  const pj = mem[S.KEY];
  G.manager.newDraft('MGR-13');
  ok(G.manager.start({ teamId: G.manager.orgs('weu')[0].id }, who).ok, 'M13: sin carrera');
  const st = () => G.manager.state, team = () => M.teamOf(st());
  const opps = st().world.teams.filter(t => t.id !== team().id), opp = opps[0];
  const cur0 = st().cursor, J = x => JSON.stringify(x);
  const both = k => ['es', 'en'].every(l => { DCS.i18n.setLang(l, { render: false }); const v = DCS.i18n.t(k); return v && v !== k; });
  /* A1 · estrategias distintas → resultado/traza distintos y explicados; la misma → idéntico */
  const pA = { aggression: 'early', scaling: 'gamble', mapControl: 'press' }, pB = { aggression: 'late', scaling: 'secure', mapControl: 'safe' };
  const rA = M.simulatePlannedSeries(st(), opp.id, pA, { tag: 'a1' }), rB = M.simulatePlannedSeries(st(), opp.id, pB, { tag: 'a1' });
  ok(rA.ok && rB.ok && J(rA) !== J(rB), 'A1: dos estrategias dan lo mismo');
  [rA, rB].forEach(r => ok(r.trace.events.length > 0 && r.trace.events.every(e => both(e.k)), 'A1: traza vacía o sin traducir ' + J(r.trace.events)));
  ok(J(M.simulatePlannedSeries(st(), opp.id, pA, { tag: 'a1' })) === J(rA), 'A1: misma estrategia, resultado distinto');
  /* A2 · tope DEC_CAP con plan extremo en 200 semillas; plan vacío = serie neutral con el mismo Rng */
  let maxDp = 0;
  for (let i = 0; i < 200; i++) {
    const s2 = JSON.parse(J(st())); s2.seed = 'A2-' + i;
    const r = M.simulatePlannedSeries(s2, opps[i % opps.length].id, { aggression: i % 2 ? 'early' : 'late', scaling: 'gamble', mapControl: 'press' }, { tag: 'x' + i, format: 'bo1' });
    ok(r.ok && r.trace.mods, 'A2: plan extremo sin mods');
    maxDp = Math.max(maxDp, Math.abs(r.trace.mods.dp));
    ok(Math.abs(r.trace.mods.dp) <= Dec.CAP && ['early', 'mid', 'late'].every(k => Math.abs(r.trace.mods.phase[k]) <= Dec.PHASE_CAP), 'A2: mods fuera de tope');
  }
  const r0 = M.simulatePlannedSeries(st(), opp.id, {}, { tag: 'a2' });
  ok(r0.ok && r0.trace.mods === null && r0.trace.events.length === 0 && r0.trace.rivalPlan === null, 'A2: plan vacío con mods o eventos');
  const x = { seed: st().seed, year: st().year }, lv = t => W.lineupStrength(t.roster.map(m => m.rating), t);
  const us = W.teamSide(x, team()), them = W.teamSide(x, opp);
  us.draft = Dr.drafterProfile(x, team()); them.draft = Dr.drafterProfile(x, opp);
  const base = MT.simulateTeamSeries(new DCS.rng.Rng(String(st().seed) + '|MGR04|a2', 0), { teamLevel: lv(team()), oppLevel: lv(opp), format: 'bo3', us, them, draftCtx: { seed: x.seed, year: x.year, full: true } });
  ok(base.won === r0.won && base.mapsWon === r0.mapsWon && base.mapsLost === r0.mapsLost &&
    base.maps.every((m, i) => m.win === r0.maps[i].win && Math.round(m.pWin * 1000) / 1000 === r0.maps[i].pWin && J(m.draft.us.picks.map(q => q.heroId)) === J(r0.maps[i].draft.us.picks.map(q => q.heroId))), 'A2: plan vacío distinto de la ruta sin plan');
  /* A3 · contra-plan determinista, según el perfil del rival y en respuesta al plan */
  const cps = opps.map(o => ({ o, e: M.counterPlan(st(), o, pA), l: M.counterPlan(st(), o, pB) }));
  ok(cps.every(c => J(c.e) === J(M.counterPlan(st(), c.o, pA))), 'A3: contra-plan no determinista');
  const hi = cps.find(c => c.e.read === 'counter'), lo = cps.find(c => c.e.read === 'identity');
  ok(hi && lo, 'A3: no hay rivales de lectura alta y baja');
  ok(hi.e.aggression !== hi.l.aggression && hi.e.aggression === 'balanced' && hi.l.aggression === 'early', 'A3: el rival que lee no responde al plan');
  ok(lo.e.aggression === lo.l.aggression && lo.e.aggression === Dec.rivalStyle(lo.o.id, st().year), 'A3: el rival que no lee cambia con el plan');
  ok(cps.every(c => (c.e.read === 'counter') === (c.e.strat >= c.e.bar)), 'A3: lectura incoherente con el perfil');
  /* A4 · plan ilegal: rechazo con motivo y sin mutar */
  const carry = H.poolForPosition('carry').map(h => h.id), mid = H.poolForPosition('mid').map(h => h.id).filter(id => carry.indexOf(id) < 0);
  const off = H.poolForPosition('pos5').map(h => h.id).find(id => carry.indexOf(id) < 0);
  const deny = (fn, why, msg) => { const b = J(st()); const r = fn(); ok(!r.ok && r.reason === why, msg + ' → ' + J(r)); ok(J(st()) === b, msg + ' mutó el estado'); };
  deny(() => M.setMatchPlan(st(), { picks: [{ pos: 'carry', heroId: carry[0] }, { pos: 'carry', heroId: carry[1] }] }), 'pos', 'A4: posición duplicada');
  deny(() => M.setMatchPlan(st(), { picks: [{ pos: 'carry', heroId: off }] }), 'pool', 'A4: héroe fuera del pool');
  deny(() => M.setMatchPlan(st(), { picks: [{ pos: 'carry', heroId: carry[0] }], bans: [carry[0]] }), 'banned', 'A4: pick baneado');
  deny(() => M.setMatchPlan(st(), { aggression: 'yolo' }), 'option', 'A4: opción inválida');
  deny(() => M.setMatchPlan(st(), { picks: new Array(6).fill({ pos: 'carry', heroId: carry[0] }) }), 'picks', 'A4: más de cinco picks');
  deny(() => M.setMatchPlan(st(), { bans: [carry[0], carry[0]] }), 'bans', 'A4: ban repetido');
  deny(() => M.setMatchPlan(st(), { oppId: 'no-existe' }), 'opp', 'A4: rival inexistente');
  deny(() => M.simulatePlannedSeries(st(), 'no-existe', pA, {}), 'opp', 'A4: serie contra rival inexistente');
  deny(() => M.simulatePlannedSeries(st(), team().id, pA, {}), 'opp', 'A4: serie contra uno mismo');
  ok(M.setMatchPlan({ world: st().world, mgrCareer: null }, pA).reason === 'gone' && M.simulatePlannedSeries({ world: st().world }, opp.id, pA).reason === 'gone', 'A4: sin carrera de manager');
  const legal = { aggression: 'early', scaling: 'auto', mapControl: 'rotate', picks: [{ pos: 'carry', heroId: carry[0] }, { pos: 'mid', heroId: mid[0] }], bans: [carry[1], mid[1]] };
  let nMaps = 0, held = 0;
  for (let i = 0; nMaps < 50; i++) {
    const r = M.simulatePlannedSeries(st(), opps[i % opps.length].id, legal, { tag: 'a4-' + i });
    ok(r.ok, 'A4: plan legal rechazado ' + J(r));
    r.maps.forEach(m => {
      const bans = m.draft.us.bans.concat(m.draft.them.bans);
      ok(Dr.validateComp(m.draft.us.picks, bans, m.draft.them.picks) === null && Dr.validateComp(m.draft.them.picks, bans, m.draft.us.picks) === null, 'A4: draft ilegal ' + J(m.draft));
      if (m.draft.us.picks.some(q => q.heroId === carry[0]) && bans.indexOf(mid[1]) >= 0) held++;
      nMaps++;
    });
  }
  ok(held > nMaps / 2, 'A4: los picks/bans pedidos casi nunca se respetan ' + held + '/' + nMaps);
  /* A5 · persistencia: el plan y la última preparación sobreviven a recargar; carrera vieja revive y simula; cursor intacto */
  ok(G.manager.setPlan(Object.assign({ oppId: opp.id }, legal)).ok, 'A5: no guarda el plan');
  const sim = G.manager.simulatePlanned(opp.id);
  ok(sim.ok && st().cursor === cur0, 'A5: la simulación movió el cursor o falló ' + J(sim));
  const re = S.loadManager();
  ok(re && J(re.mgrCareer.matchPlan) === J(st().mgrCareer.matchPlan) && J(re.mgrCareer.lastPrep) === J(st().mgrCareer.lastPrep) && re.mgrCareer.lastPrep.trace.events.length > 0, 'A5: plan o preparación no persisten');
  const old = JSON.parse(mem[S.MGR_KEY]); delete old.mgrCareer.matchPlan; delete old.mgrCareer.lastPrep;
  const ro = S.reviveManager(J(old)).state;
  ok(ro && ro.mgrCareer.matchPlan === null && ro.mgrCareer.lastPrep === null && M.simulatePlannedSeries(ro, opp.id, ro.mgrCareer.matchPlan, { tag: 'old' }).ok, 'A5: carrera vieja no revive o no simula');
  ok(M.prepReport(st(), opp.id).threats.length === 5 && M.prepReport(st(), team().id) === null, 'A5: informe del rival');
  /* UI ES/EN y acción */
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const html = DCS.ui.screens.mgrHub();
    ok(html.indexOf(DCS.i18n.t('mgr.plan.title')) >= 0 && html.indexOf('data-action="mgr-simplan"') >= 0 && /<select id="mp-agg"/.test(html), lang + ': sin tarjeta de preparación');
    ok(!/mgr\.|attrs\.|undefined|NaN/.test(html.replace(/data-action="mgr-[a-z]+"/g, '')), lang + ': preparación sin traducir');
  });
  DCS.i18n.setLang('es', { render: false });
  DCS.ui.app.view = 'mgr-hub';
  DCS.ui.app.handle('mgr-simplan');
  ok(DCS.ui.app.root.innerHTML.indexOf(DCS.i18n.t('mgr.plan.trace')) >= 0 && st().cursor === cur0, 'M13: simular desde la pantalla');
  ok(mem[S.KEY] === pj, 'M13: la preparación tocó la carrera de jugador');
  out.push('preparación: A/B distintos, |dp| máx ' + maxDp.toFixed(3) + ' ≤ ' + Dec.CAP + ', contra-plan ' + hi.o.id + '/' + lo.o.id + ', ' + nMaps + ' drafts legales (' + held + ' con lo pedido), cursor intacto');
}

/* M14 (MGR-05) · bucle de temporada: calendario planSeason, torneos con el club dentro del cuadro, cierre con evolveWorld */
{
  Object.keys(mem).forEach(k => delete mem[k]);
  const W = DCS.engine.world, T = DCS.engine.tournaments, J = x => JSON.stringify(x), clone = x => JSON.parse(J(x));
  const ROLES = D.ROLE_LIST.slice().sort().join();
  const make = (seed, c) => {
    const d = S.newManagerState({ seed, year: 2026 });
    if (c.tier) c = { teamId: M.listOrgs(d.world, c.region).filter(t => t.tier === c.tier)[0].id };
    ok(M.takeControl(d, c, who).ok, 'M14: sin carrera ' + seed);
    return d;
  };
  const playAll = s => { let r, n = 0; while ((r = M.playNext(s)).ok) ok(++n < 40, 'M14: calendario sin fin'); ok(r.reason === 'done', 'M14: se bloquea por ' + r.reason); return n; };
  const check = (s, label) => {
    ok(new Set(s.world.teams.map(t => t.id)).size === s.world.teams.length, label + ': ids de equipo repetidos');
    const ids = {};
    s.world.teams.forEach(t => {
      ok(t.roster.length === 5 && t.roster.map(m => m.role).sort().join() === ROLES, label + ': plantilla inválida ' + t.id);
      t.roster.concat(t.bench || []).forEach(m => { ok(!ids[m.id], label + ': NPC repetido ' + m.id); ids[m.id] = 1; });
    });
    (s.world.freeAgents || []).forEach(m => { ok(!ids[m.id], label + ': agente libre con club ' + m.id); ids[m.id] = 1; });
    ok(M.validLineup(M.teamOf(s)) && M.financeOk(s.mgrCareer.finance) && S.validateManager(s) === null, label + ': alineación, caja o carrera inválidas');
  };
  const CASES = [['M14-A', { region: 'weu', tier: 1 }], ['M14-B', { region: 'sea', tier: 2 }], ['M14-C', { fictional: { name: 'Garage QA', region: 'sa' } }]];
  const mainIds = tier => [].concat.apply([], D.CIRCUIT[tier].map(st => [].concat(st.id)));
  /* a) plan válido, idempotente y del CIRCUIT del tier (el mismo planSeason, sin duplicar) */
  CASES.forEach(([seed, c]) => {
    const s = make(seed, c), team = M.teamOf(s);
    ok(M.startSeason(s).ok, 'M14a: no arranca ' + seed);
    const plan = J(s.mgrCareer.season.plan);
    ok(M.startSeason(s).ok && J(s.mgrCareer.season.plan) === plan && s.mgrCareer.season.i === 0, 'M14a: startSeason no es idempotente');
    ok(T.validatePlan(s.mgrCareer.season.plan).ok, 'M14a: plan inválido ' + J(T.validatePlan(s.mgrCareer.season.plan).errors));
    ok(plan === J(T.planSeason(s, new DCS.rng.Rng(String(s.seed) + '|MGR05|plan', s.year), team)), 'M14a: el calendario no sale de planSeason');
    ok(s.mgrCareer.season.plan.filter(e => e.role === 'main').every(e => mainIds(team.tier).indexOf(e.tpl) >= 0), 'M14a: evento fuera del CIRCUIT del tier ' + team.tier);
    ok(c.fictional ? team.tier === 3 && team.fictional : true, 'M14a: la ficticia no es T3');
  });
  /* b) 5 temporadas × 3 semillas con invariantes, sin disolución, sin doble cobro ni re-puntuar */
  let played = 0;
  CASES.forEach(([seed, c]) => {
    const s = make(seed, c), id = s.mgrCareer.teamId;
    for (let y = 0; y < 5; y++) {
      const year = s.year;
      ok(M.startSeason(s).ok, 'M14b: startSeason');
      played += playAll(s);
      const res = s.mgrCareer.season.results.filter(r => !r.skipped);
      res.forEach(r => {
        const tpl = D.TOURNAMENT_TEMPLATES[r.tpl];
        ok(s.world.rkLedger[W.rankKey(tpl, year, year, tpl.regional ? M.teamOf(s).region : null)], 'M14b: evento sin ledger ' + r.tpl);
        ok(r.placement >= 1 && r.placement <= r.field, 'M14b: el club no está en el cuadro ' + r.tpl);
      });
      const pts0 = M.teamOf(s).rk.y[year] || 0, bal0 = s.mgrCareer.finance.balance;
      ok(M.playNext(s).reason === 'done' && M.closeSeason(clone(s)).ok, 'M14b: cierre');
      const r = M.closeSeason(s);
      ok(r.ok && s.year === year + 1 && s.mgrCareer.season === null && s.mgrCareer.seasons === y + 1, 'M14b: el año no avanza');
      ok((M.teamOf(s).rk.y[year] || 0) === pts0, 'M14b: rankSeasonClose re-puntuó al club del manager');
      ok(M.teamOf(s) && M.teamOf(s).id === id && !(s.world.dissolutions || []).some(d => d.id === id), 'M14b: el club se disolvió');
      const keys = s.mgrCareer.finance.tx.filter(x => x.y === year).map(x => x.key);
      ok(new Set(keys).size === keys.length && [1, 2, 3, 4].every(q => keys.indexOf('salary|' + year + '|' + q) >= 0), 'M14b: salarios sin liquidar o duplicados');
      ok(s.mgrCareer.finance.balance <= bal0, 'M14b: el cierre cobró algo');
      check(s, 'M14b ' + seed + '@' + s.year);
    }
    ok(s.mgrCareer.history.length === 5, 'M14b: historial incompleto');
  });
  /* c) consecuencias: sin plan, mismo cuadro que sin hook; fichaje+sustitución+plan cambian lvl, pWin, traza y caja */
  {
    const s = make('M14-C1', { region: 'weu', tier: 2 }), team = M.teamOf(s), tpl = D.TOURNAMENT_TEMPLATES.t2_league;
    const key = W.rankKey(tpl, s.year, s.year, team.region);
    const field = T.buildField(s, new DCS.rng.Rng('x', 0), tpl, team).teams.concat([team]), seeded = W.rankOrder(s, field, key);
    const recs = [], a = W.playBracket(s, tpl, seeded, key), b = W.playBracket(s, tpl, seeded, key, { mgr: { id: team.id, ctxFor: () => null, onSeries: x => recs.push(x) } });
    ok(J(a) === J(b) && J(a.final) === J(b.final) && recs.length > 0 && recs.every(x => x.trace === null && x.pWin > 0), 'M14c: sin plan el cuadro cambia con el hook');
    const ctl = make('M14-C2', { region: 'weu', tier: 2 }), inv = clone(ctl);
    const fa = M.marketFor(inv, null, 999).filter(x => !x.reason)[0];
    ok(fa && M.signFreeAgent(inv, fa.id).ok && M.substitute(inv, fa.id).ok, 'M14c: no ficha ni sustituye');
    ok(M.setMatchPlan(inv, { aggression: 'early', scaling: 'gamble', mapControl: 'press' }).ok, 'M14c: sin plan');
    [ctl, inv].forEach(x => { M.startSeason(x); playAll(x); });
    const agg = x => { const r = x.mgrCareer.season.results.filter(e => !e.skipped); return { lvl: r.map(e => e.lvl).join(), pw: r.map(e => e.pWin).join(), tr: r.filter(e => e.trace).length }; };
    const A = agg(ctl), B = agg(inv);
    ok(A.lvl !== B.lvl && A.pw !== B.pw && A.tr === 0 && B.tr > 0, 'M14c: el plan o el fichaje no cambian lvl/pWin/traza ' + J([A, B]));
    ok(ctl.mgrCareer.finance.balance !== inv.mgrCareer.finance.balance, 'M14c: la caja no cambia');
    ok(inv.mgrCareer.finance.tx.every(x => typeof x.key === 'string' && x.key && inv.mgrCareer.finance.keys[x.key]), 'M14c: movimiento sin clave');
    ok(inv.mgrCareer.season.results.filter(e => e.trace).every(e => e.trace.events.length > 0 && e.trace.mods), 'M14c: traza sin eventos o mods');
  }
  /* d) guardar/recargar en pretemporada, a mitad y tras cerrar = ejecución continua */
  {
    const base = make('M14-D', { region: 'sea', tier: 2 });
    const cont = clone(base);
    M.startSeason(cont); playAll(cont); const sc = M.closeSeason(cont).summary; M.startSeason(cont);
    S.saveManager(clone(base));
    let s = S.loadManager();
    M.startSeason(s); M.playNext(s); M.playNext(s);
    S.saveManager(s); s = S.loadManager();
    s = S.reviveManager(S.exportManagerJson(s)).state;
    ok(S.importManagerJson(S.exportManagerJson(s)).ok, 'M14d: importar a mitad');
    s = S.loadManager();
    playAll(s);
    const sr = M.closeSeason(s).summary;
    S.saveManager(s); s = S.loadManager();
    M.startSeason(s);
    ok(J(sr) === J(sc) && s.mgrCareer.finance.balance === cont.mgrCareer.finance.balance, 'M14d: recargar cambia el resumen o la caja');
    ok(J(s.mgrCareer.season.plan) === J(cont.mgrCareer.season.plan) && J(s.world.teams) === J(cont.world.teams), 'M14d: la temporada siguiente difiere');
    const old = clone(base); delete old.mgrCareer.season; delete old.mgrCareer.history; delete old.mgrCareer.matchPlan; delete old.mgrCareer.lastPrep;
    const ro = S.reviveManager(J(old)).state;
    ok(ro && ro.mgrCareer.season === null && Array.isArray(ro.mgrCareer.history) && J(S.reviveManager(J(ro)).state) === J(ro), 'M14d: guardado MGR-04 sin defaults');
    ok(M.startSeason(ro).ok && M.playNext(ro).ok, 'M14d: un guardado MGR-04 no arranca la temporada');
  }
  /* e) resumen con objetivos, ranking y tier; atrasos → caja negativa y nómina incumplida; el tier decide el plan siguiente */
  {
    const s = make('M14-E', { region: 'weu', tier: 2 });
    M.startSeason(s); playAll(s);
    const sm = M.closeSeason(s).summary;
    ok(sm.objectives.length === 2 && sm.objectives.every(o => typeof o.k === 'string' && typeof o.met === 'boolean') && sm.objectives[1].k === 'mgr.obj.payroll', 'M14e: objetivos ' + J(sm.objectives));
    ok(/^phrase\.expect/.test(sm.objectives[0].k) && sm.rankStart > 0 && sm.rankEnd > 0 && [1, 2, 3].indexOf(sm.tierTo) >= 0 && sm.tierFrom === 2, 'M14e: resumen incompleto ' + J(sm));
    ok(sm.net === sm.balanceEnd - sm.balanceStart && typeof sm.record.titles === 'number' && sm.rollover.lineup === true, 'M14e: balance o rollover');
    const p = clone(s), f = p.mgrCareer.finance, cut = f.balance - 1000;
    f.balance -= cut; f.opening -= cut;
    M.startSeason(p); playAll(p);
    ok(p.mgrCareer.season.arrears.length > 0, 'M14e: sin atrasos con la caja vacía');
    const sp = M.closeSeason(p).summary;
    ok(sp.balanceEnd < 0 && p.mgrCareer.finance.balance < 0 && !sp.objectives[1].met && M.financeOk(p.mgrCareer.finance) && S.validateManager(p) === null, 'M14e: atrasos sin caja negativa o con nómina cumplida ' + J(sp));
    const q = clone(s), t = M.teamOf(q), nt = t.tier === 3 ? 2 : 3;
    const x0 = clone(s); M.startSeason(x0);
    t.tier = nt; M.startSeason(q);
    ok(J(q.mgrCareer.season.plan) !== J(x0.mgrCareer.season.plan) && q.mgrCareer.season.plan.filter(e => e.role === 'main').every(e => mainIds(nt).indexOf(e.tpl) >= 0), 'M14e: el cambio de tier no cambia el plan');
  }
  /* inercia: sin mgrCareer, evolveWorld y rkPlayBracket dejan el mismo mundo (con o sin hook ajeno al cuadro) */
  {
    const a = S.newManagerState({ seed: 'M14-I', year: 2026 }), b = clone(a);
    delete b.mgrCareer;
    const tpl = D.TOURNAMENT_TEMPLATES.t2_league, field = a.world.teams.filter(t => t.region === 'weu').slice(0, tpl.field), key = 'inertia';
    const ra = W.playBracket(a, tpl, field, key), rb = W.playBracket(b, tpl, b.world.teams.filter(t => t.region === 'weu').slice(0, tpl.field), key, { mgr: { id: 'nadie', ctxFor: () => fail('hook'), onSeries: () => fail('hook') } });
    ok(J(ra) === J(rb), 'M14 inercia: el cuadro cambia');
    W.evolveWorld(a, new DCS.rng.Rng('M14-I|w', a.year), []); W.evolveWorld(b, new DCS.rng.Rng('M14-I|w', b.year), []);
    ok(J(a.world) === J(b.world), 'M14 inercia: evolveWorld cambia sin mgrCareer');
  }
  out.push('temporada: 3 calendarios de planSeason, 5×3 temporadas (' + played + ' eventos) sin bloqueos, cuadro sin plan = sin hook, guardar/recargar determinista, atrasos → caja negativa');
}

/* M15 (MGR-05) · tarjeta de temporada ES/EN en tres estados y flujo por acciones */
{
  Object.keys(mem).forEach(k => delete mem[k]);
  const app = DCS.ui.app;
  G.manager.newDraft('MGR-15');
  ok(G.manager.start({ teamId: G.manager.orgs('weu').filter(o => o.tier === 2)[0].id }, who).ok, 'M15: sin carrera');
  app.view = 'mgr-hub';
  const paint = (label, keys) => ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const html = DCS.ui.screens.mgrHub();
    keys.forEach(k => ok(html.indexOf(DCS.i18n.t(k, { year: '' }).split('{{')[0].trim().slice(0, 8)) >= 0, 'M15 ' + label + ' ' + lang + ': falta ' + k));
    ok(!/mgr\.|phrase\.|undefined|NaN/.test(html.replace(/data-action="mgr-[a-z-]+"/g, '')), 'M15 ' + label + ' ' + lang + ': textos sin traducir');
    ok(html.indexOf(DCS.i18n.t('mgr.hubSub')) >= 0 && !/tickets/.test(html), 'M15 ' + label + ' ' + lang + ': hubSub antiguo');
  });
  paint('sin temporada', ['mgr.season.title', 'mgr.season.none']);
  ok(/data-action="mgr-season-start"/.test(DCS.ui.screens.mgrHub()), 'M15: sin botón de iniciar');
  const n0 = toasts.length;
  app.handle('mgr-play-next');
  ok(toasts.length === n0 + 1 && toasts[n0] === DCS.i18n.t('mgr.season.why.season'), 'M15: jugar sin temporada no avisa');
  app.handle('mgr-season-start');
  ok(S.loadManager().mgrCareer.season && S.loadManager().mgrCareer.season.i === 0, 'M15: iniciar no guarda');
  app.handle('mgr-season-close');
  ok(toasts[toasts.length - 1] === DCS.i18n.t('mgr.season.why.open'), 'M15: cerrar con eventos pendientes no avisa');
  app.handle('mgr-play-next');
  paint('a mitad', ['mgr.season.calendar', 'mgr.season.play', 'mgr.season.st.played', 'mgr.season.cash']);
  let guard = 0;
  while (G.manager.seasonView().season.next) { app.handle('mgr-play-next'); ok(++guard < 40, 'M15: calendario sin fin'); }
  ok(/data-action="mgr-season-close"/.test(DCS.ui.screens.mgrHub()), 'M15: sin botón de cerrar');
  const y = G.manager.state.year;
  app.handle('mgr-season-close');
  ok(G.manager.state.year === y + 1 && S.loadManager().year === y + 1 && S.loadManager().mgrCareer.history.length === 1, 'M15: el cierre no se guarda');
  paint('tras el cierre', ['mgr.season.history', 'mgr.season.last', 'mgr.season.none']);
  const html = DCS.ui.screens.mgrHub();
  ok(html.indexOf(DCS.i18n.t('mgr.obj.payroll')) >= 0 && /data-action="mgr-season-start"/.test(html), 'M15: resumen sin objetivos o sin iniciar la siguiente');
  out.push('temporada en la UI: 3 estados ES/EN, ' + (guard + 2) + ' eventos por acciones, cierre guardado');
}

console.log('OK: manager — borrador determinista, organizaciones con región, tier, plantilla, presupuesto y objetivos; control de una existente o de una ficticia pequeña sin romper el mundo; ' +
  'identidad y carrera fuera del mundo compartido; jugador y manager se crean y recargan sin interferencia; atribuciones; pantallas ES/EN y flujo: ' + out.join('; '));
