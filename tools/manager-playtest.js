'use strict';
/* MGR-05: playtest informativo del bucle de temporada del manager (fuera
   de qa.sh). `node tools/manager-playtest.js [semillas] [temporadas=8]`.
   Estrategias: passive (nada), plan (plan táctico fijo) e investor (ficha al
   mejor agente libre asequible + sustituye + plan), en weu/sea, un T3
   ficticio y un T2. Imprime una tabla por estrategia. exit 1 SOLO si se
   viola un invariante o hay una excepción. */
global.localStorage = { setItem() {}, getItem() { return null; }, removeItem() {} };
require('./load-dist.js')();
DCS.store.setSilent(true);
const S = DCS.store, M = DCS.engine.manager, D = DCS.data;
const ROLES = D.ROLE_LIST.slice().sort().join();
const seeds = Math.max(1, Number(process.argv[2]) || 2), seasons = Math.max(1, Number(process.argv[3]) || 8);
const who = { nick: 'pt', name: 'Playtest' };
const PLAN = { aggression: 'early', scaling: 'secure', mapControl: 'press' };

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
function check(s, label) {
  ok(new Set(s.world.teams.map(t => t.id)).size === s.world.teams.length, label + ': ids de equipo repetidos');
  const ids = {};
  s.world.teams.forEach(t => {
    ok(t.roster.length === 5 && t.roster.map(m => m.role).sort().join() === ROLES, label + ': plantilla inválida en ' + t.id);
    t.roster.concat(t.bench || []).forEach(m => { ok(!ids[m.id], label + ': NPC repetido ' + m.id); ids[m.id] = 1; });
  });
  (s.world.freeAgents || []).forEach(m => { ok(!ids[m.id], label + ': agente libre con club ' + m.id); ids[m.id] = 1; });
  ok(M.validLineup(M.teamOf(s)), label + ': alineación inválida');
  ok(M.financeOk(s.mgrCareer.finance), label + ': caja incoherente');
  ok(S.validateManager(s) === null, label + ': validateManager ' + S.validateManager(s));
}
function make(seed, choice) {
  const d = S.newManagerState({ seed, year: 2026 });
  let c = choice;
  if (choice.tier) c = { teamId: M.listOrgs(d.world, choice.region).filter(t => t.tier === choice.tier)[0].id };
  const r = M.takeControl(d, c, who);
  ok(r.ok, seed + ': takeControl ' + JSON.stringify(r));
  return d;
}
function invest(s) {
  const team = M.teamOf(s);
  const best = M.marketFor(s, null, 999).filter(x => !x.reason)[0];
  if (best && M.signFreeAgent(s, best.id).ok) {
    const cur = team.roster.find(m => m.role === best.role);
    if (cur && best.rating > cur.rating) M.substitute(s, best.id);
  }
}
const STRATS = {
  passive: () => {},
  plan: s => { if (!s.mgrCareer.matchPlan) M.setMatchPlan(s, PLAN); },
  investor: s => { invest(s); if (!s.mgrCareer.matchPlan) M.setMatchPlan(s, PLAN); }
};
const ORGS = [
  { k: 'weu-T1', c: { region: 'weu', tier: 1 } },
  { k: 'sea-T2', c: { region: 'sea', tier: 2 } },
  { k: 'weu-T2', c: { region: 'weu', tier: 2 } },
  { k: 'sea-T3f', c: { fictional: { name: 'Playtest Garage', region: 'sea' } } }
];

const rows = {};
let roundTrips = 0;
Object.keys(STRATS).forEach(st => {
  rows[st] = [];
  ORGS.forEach(o => {
    for (let k = 0; k < seeds; k++) {
      const seed = 'PT-' + k;
      let s = make(seed, o.c);
      const tier0 = M.teamOf(s).tier;
      const a = { rank: [], titles: 0, w: 0, l: 0, pw: 0, pn: 0, prizes: 0, salaries: 0, minBal: Infinity, neg: 0, obj: 0, objN: 0, ms: 0 };
      for (let y = 0; y < seasons; y++) {
        const t0 = Date.now();
        STRATS[st](s);
        ok(M.startSeason(s).ok, seed + ' startSeason');
        let guard = 0, r;
        while ((r = M.playNext(s)).ok) {
          if (r.result.pWin != null) { a.pw += r.result.pWin; a.pn++; }
          if (y === 1 && guard === 1) {   /* export/import a mitad de calendario */
            const re = S.reviveManager(S.exportManagerJson ? S.exportManagerJson(s) : JSON.stringify(s));
            ok(re.state && JSON.stringify(re.state.mgrCareer.season) === JSON.stringify(s.mgrCareer.season), seed + ': export/import a mitad');
            s = re.state; roundTrips++;
          }
          ok(++guard < 40, seed + ': calendario sin fin');
        }
        ok(r.reason === 'done', seed + ': playNext se detiene por ' + r.reason);
        const c = M.closeSeason(s);
        ok(c.ok, seed + ': closeSeason ' + JSON.stringify(c));
        check(s, st + '/' + o.k + '/' + seed + '@' + s.year);
        const sm = c.summary;
        a.rank.push(sm.rankEnd); a.titles += sm.record.titles; a.w += sm.record.w; a.l += sm.record.l; a.prizes += sm.record.prizes;
        a.minBal = Math.min(a.minBal, sm.balanceEnd); if (sm.balanceEnd < 0) a.neg++;
        sm.objectives.forEach(x => { a.objN++; if (x.met) a.obj++; });
        a.ms += Date.now() - t0;
      }
      a.salaries = -s.mgrCareer.finance.tx.filter(x => x.k === 'salary').reduce((n, x) => n + x.amount, 0);
      rows[st].push({ org: o.k, seed, rankAvg: Math.round(a.rank.reduce((x, y) => x + y, 0) / a.rank.length), rankEnd: a.rank[a.rank.length - 1],
        titles: a.titles, series: a.w + '-' + a.l, pWin: a.pn ? (a.pw / a.pn).toFixed(3) : '-', prizes: a.prizes, salaries: a.salaries,
        cash: s.mgrCareer.finance.balance, minCash: a.minBal, negSeasons: a.neg, tier: tier0 + '→' + M.teamOf(s).tier,
        objPct: Math.round(100 * a.obj / a.objN) + '%', msPerSeason: Math.round(a.ms / seasons) });
    }
  });
});
Object.keys(rows).forEach(st => { console.log('\n== ' + st + ' (' + seasons + ' temporadas)'); console.table(rows[st]); });
console.log('OK: manager-playtest — ' + Object.keys(rows).length + ' estrategias × ' + ORGS.length + ' orgs × ' + seeds + ' semillas × ' + seasons + ' temporadas, invariantes OK, ' + roundTrips + ' export/import a mitad');
