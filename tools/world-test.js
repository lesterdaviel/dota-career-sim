'use strict';
/* CORE-04: invariantes del mundo autónomo sobre dist/index.html.
   `node tools/world-test.js`. Identidades únicas (equipos, NPC, nicks),
   plantillas con los cinco roles una vez y el jugador en una sola,
   títulos sin duplicar, historial anual sin huecos, mundo sin protagonista
   30 temporadas determinista por semilla, cambio de rol + renovación,
   carreras completas y guardar/cargar a mitad de temporada = continuar
   sin cortar. exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, W = E.world, D = DCS.data;
const ROLES = D.ROLE_LIST.slice().sort().join();

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const newCareer = (seed, region, role) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: region || 'weu', role: role || 'mid', archetype: 'mechanical' });

function check(s, label) {
  ok(new Set(s.world.teams.map(t => t.id)).size === s.world.teams.length, label + ': ids de equipo repetidos');
  const npc = {}, nicks = {};
  let seen = 0;
  s.world.teams.forEach(t => {
    ok(t.roster.length === 5 && t.roster.map(m => m.role).sort().join() === ROLES, label + ': plantilla inválida en ' + t.id + ' (' + t.roster.map(m => m.role).join() + ')');
    t.roster.forEach(m => {
      if (m.isPlayer) { seen++; ok(s.player && s.player.teamId === t.id, label + ': jugador fantasma en ' + t.id); return; }
      ok(!npc[m.id], label + ': NPC ' + m.id + ' en dos plantillas');
      ok(!nicks[m.nick], label + ': nick repetido ' + m.nick);
      npc[m.id] = nicks[m.nick] = 1;
      ok(m.rating >= 0 && m.rating <= 100 && m.age >= 15 && m.age <= 45, label + ': NPC fuera de rango ' + m.id);
    });
    ok(!!t.hasPlayer === t.roster.some(m => m.isPlayer), label + ': hasPlayer incoherente en ' + t.id);
    const tk = ((t.rk && t.rk.titles) || []).map(x => x.n + '|' + x.y + '|' + x.prestige);
    ok(new Set(tk).size === tk.length, label + ': título duplicado en ' + t.id);
  });
  ok(seen === (s.player && s.player.teamId ? 1 : 0), label + ': el jugador aparece en ' + seen + ' plantillas');
  if (Array.isArray(s.history)) ok(new Set(s.history.map(h => h.year)).size === s.history.length, label + ': año repetido en el historial');
}

function step(a) {
  if (a.pending) {
    const t = a.pending.type;
    if (t === 'event') E.season.resolvePendingEvent(a, 0);
    else if (t === 'wealth') E.finance.resolveSpecial(a, false);
    else if (t === 'tournament') { E.season.playLive(a, true); a.pending = null; if (a.season.liveTour && a.season.liveTour.done) E.season.continueCompetition(a); }
    else { a.pending = null; a.career.lastRetirementPrompt = a.year; }
    return;
  }
  const o = E.season.advance(a);
  if (o && o.blocked && o.reason === 'offers' && a.offers.length) { E.market.acceptOffer(a, a.offers.slice().sort((x, y) => y.salary - x.salary)[0]); a.offers = []; }
}
function drive(a, n, label) {
  DCS.game.state = a; DCS.runtime.bind(a);
  let y = a.year;
  for (let i = 0; i < n && !a.finished; i++) { step(a); if (label && a.year !== y) { check(a, label + '@' + a.year); y = a.year; } }
}

/* 1. mundo sin protagonista, 30 temporadas, determinista por semilla */
function worldRun(seed, years) {
  const s = newCareer(seed); s.player = null; s.season = null;
  DCS.runtime.bind(s);
  const y0 = s.year;
  for (let k = 0; k < years; k++) {
    W.evolveWorld(s, new DCS.rng.Rng(seed + '|world', s.year), []);
    s.year++;
    check(s, seed + '@' + s.year);
  }
  const reborn = new Set((s.world.dissolutions || []).map(d => d.replacedBy));
  s.world.teams.forEach(t => { if (!reborn.has(t.id)) for (let y = y0; y <= s.year; y++) ok(typeof t.tierHistory[y] === 'number', seed + ': tierHistory sin ' + y + ' en ' + t.id); });
  return s;
}
let dissolutions = 0, titles = 0;
['WORLD-A', 'WORLD-B'].forEach(seed => {
  const a = worldRun(seed, 30), b = worldRun(seed, 30);
  ok(JSON.stringify(a.world) === JSON.stringify(b.world), seed + ': misma semilla, mundo distinto');
  dissolutions += (a.world.dissolutions || []).length;
  titles += a.world.teams.reduce((n, t) => n + ((t.rk && t.rk.titles) || []).length, 0);
});
ok(titles > 0 && dissolutions > 0, 'el mundo no evoluciona (títulos ' + titles + ', disoluciones ' + dissolutions + ')');

/* 2. cambio de rol dentro del equipo y renovación con otro rol */
{
  const s = newCareer('ROLE-1');
  DCS.runtime.bind(s); DCS.game.state = s;
  let team = s.world.teams.find(t => t.tier === 3 && t.region === 'weu');
  W.joinTeam(s, team, { years: 2, salary: 1, signedYear: s.year });
  check(s, 'fichaje');
  s.player.role = 'carry'; W.swapPlayerRole(team, 'carry');
  check(s, 'cambio de rol');
  ok(team.roster.find(m => m.isPlayer).role === 'carry', 'el jugador no cambió de rol en la plantilla');
  s.player.role = 'pos5';
  W.joinTeam(s, team, { years: 2, salary: 1, signedYear: s.year });
  check(s, 'renovación con otro rol');
  W.leaveTeam(s, 'test');
  check(s, 'salida');
}

/* 2b. CORE-04b: guardados anteriores a CORE-04 se reparan al cargar */
{
  const s = newCareer('REPAIR-1');
  DCS.runtime.bind(s);
  const team = s.world.teams.find(t => t.tier === 3 && t.region === 'weu');
  W.joinTeam(s, team, { years: 2, salary: 1, signedYear: s.year });
  const healthy = JSON.stringify(s.world);
  W.repairRosters(s);
  ok(JSON.stringify(s.world) === healthy, 'la reparación cambia una plantilla sana');
  const other = s.world.teams.find(t => t !== team && t.region === 'weu');
  const me = team.roster.find(m => m.isPlayer);
  /* forma del fallo viejo: renovación con otro rol (dos entradas), rol
     repetido entre NPC y un jugador fantasma en otro equipo */
  team.roster[team.roster.findIndex(m => !m.isPlayer)] = Object.assign({}, me, { role: 'pos5' });
  other.roster[0] = Object.assign({}, me);
  other.roster[1].role = other.roster[2].role;
  s.player.role = 'pos5';
  DCS.store.setSilent(false); DCS.store.save(s); DCS.store.setSilent(true);
  const c = DCS.store.load();
  ok(c, 'no carga el guardado dañado');
  check(c, 'guardado dañado reparado');
  ok(c.world.teams.find(t => t.id === team.id).roster.find(m => m.isPlayer).role === 'pos5', 'el jugador no conserva su rol tras reparar');
  ok(c.player.teamId === team.id && c.player.money === s.player.money, 'la reparación toca el progreso del jugador');
  const again = JSON.parse(JSON.stringify(c)); DCS.store.migrate(again);
  ok(JSON.stringify(again.world) === JSON.stringify(c.world), 'la reparación no es idempotente');
}

/* 2c. ninguna liga regional repite nombre (títulos del ranking distinguibles) */
{
  const labels = Object.values(D.TOURNAMENT_TEMPLATES).filter(t => t && t.regional).map(t => t.label);
  ok(new Set(labels).size === labels.length, 'nombres de plantilla regional repetidos: ' + labels.join(' / '));
}

/* 3. carreras completas con semillas */
const regs = ['weu', 'eeu', 'cn', 'sea', 'na', 'sa'];
for (let i = 0; i < 6; i++) {
  const a = newCareer('WT-' + i, regs[i], D.ROLE_LIST[i % 5]);
  drive(a, 4000, a.seed);
  ok(a.finished, a.seed + ': la carrera no termina');
}

/* 4. guardar y cargar a mitad de temporada = seguir sin cortar */
const strip = o => JSON.stringify(o, (k, v) => (k === 'createdAt' || k === 'savedAt' ? undefined : v));
for (let i = 0; i < 3; i++) {
  const a = newCareer('WSAVE-' + i, regs[i]);
  drive(a, 70 + i * 41); /* CORE-05: con 61 WSAVE-2 ya se retiraba en el paso 185 */
  ok(!a.finished && a.season, a.seed + ': el corte no cae en mitad de temporada');
  DCS.store.setSilent(false); ok(DCS.store.save(a), a.seed + ': no guarda'); DCS.store.setSilent(true);
  const ref = JSON.parse(JSON.stringify(a)); DCS.store.migrate(ref);
  const c = DCS.store.load();
  ok(c, a.seed + ': no carga');
  ok(strip(ref) === strip(c), a.seed + ': la carga no reproduce el estado guardado');
  drive(ref, 900); drive(c, 900);
  ok(strip(ref) === strip(c), a.seed + ': tras cargar, la partida diverge');
}

console.log('OK: world — 2 mundos sin protagonista × 30 temporadas deterministas (' + dissolutions + ' disoluciones, ' + titles + ' títulos), identidades y plantillas únicas, cambio de rol y renovación, guardados dañados reparados al cargar, ligas sin nombre repetido, 6 carreras y 3 guardar/cargar a mitad de temporada idénticos.');
