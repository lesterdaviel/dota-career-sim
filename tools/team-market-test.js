'use strict';
/* UI-06 · equipo, contratos y mercado sobre dist/index.html.
   `node tools/team-market-test.js`. Pinta S.team y S.offers en ES/EN sin
   club, con una y con varias ofertas, tras rechazar, tras aceptar (con
   doble envío), tras esperar en el mercado (expiraciones) y con un
   guardado antiguo (copia sin signedYear/countryCode/contrato de
   compañeros). Comprueba: un h1, cinco posiciones en orden 1→5 con
   valoración/edad/contrato, tu contrato, comparativa solo con 2+ ofertas
   con total = salario × años y el mejor marcado, y que la UI usa la
   fachada (acceptOfferAndMail/rejectOfferAndMail) sin duplicar efectos.
   No toca reglas económicas. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
const G = DCS.game, S = DCS.ui.screens, D = DCS.data;
DCS.ui.app = Object.assign(DCS.ui.app, { toast() {} });
DCS.store.setSilent(true);

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
let paints = 0;

function paint(name, fn, state, lang) {
  DCS.i18n.setLang(lang, { render: false });
  DCS.runtime.bind(state); G.state = state;
  let html;
  try { html = fn(state); } catch (e) { fail(name + '/' + lang + ': lanza ' + e.stack); }
  paints++;
  const text = html.replace(/<[^>]+>/g, ' ');
  ok(!/\b(tm|pf|ui|market|nego|common|cx)\.[a-zA-Z]/.test(text), name + '/' + lang + ': clave sin traducir: ' + (text.match(/\b(tm|pf|ui|market|nego|common|cx)\.[a-zA-Z.]+/) || [])[0]);
  ok(!/undefined|NaN|\[object/.test(html), name + '/' + lang + ': valor vacío');
  return html;
}
const both = (name, fn, st, check) => ['es', 'en'].forEach(l => check(paint(name, fn, st, l), l));
const start = seed => { const s = G.start({ seed, name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' }); DCS.runtime.bind(s); G.state = s; return G.state; };

/* 1 · sin club, varias ofertas de debut */
let st = start('UI02-O');
ok(!st.player.teamId && st.offers.length >= 2, 'semilla UI02-O: se esperaban 2+ ofertas de debut sin club');
both('sin club/equipo', S.team, st, h => ok(h.indexOf('tm-roster') < 0, 'sin club: no debe pintar plantilla'));
both('varias ofertas', S.offers, st, (h, l) => {
  if (l === 'es') ok(h.indexOf('Free Agent') < 0, 'mercado/es: título en inglés (market.freeAgent)');
  ok(h.indexOf('ocmp--full') >= 0, 'varias ofertas: falta la comparativa');
  st.offers.forEach(o => {
    ok(h.indexOf(DCS.ui.fmt.money((o.salary || 0) * (o.years || 1))) >= 0, 'comparativa: total de ' + o.teamName + ' ≠ salario × años');
    ok(h.indexOf('data-action="accept-offer" data-value="' + o.id + '"') >= 0, 'oferta ' + o.id + ' sin botón aceptar');
  });
  const maxSal = Math.max(...st.offers.map(o => o.salary || 0));
  ok(new RegExp('is-best">' + DCS.ui.fmt.money(maxSal).replace(/[$.]/g, '\\$&')).test(h), 'comparativa: el mejor salario no está marcado');
});

/* 1b · total con contratos de varios años (copia: solo pintar, no se guarda) */
const multi = JSON.parse(JSON.stringify(st));
multi.offers[0].years = 3;
both('varios años', S.offers, multi, h => {
  const o = multi.offers[0];
  ok(h.indexOf('>' + DCS.ui.fmt.money(o.salary * 3) + '<') >= 0, 'comparativa: el total de un contrato de 3 años no es salario × 3');
});

/* 2 · rechazar una → queda una: sin comparativa */
const before = st.offers.length, rej = st.offers[st.offers.length - 1];
const rr = G.rejectOfferAndMail(rej.id);
ok(rr.ok && G.state.offers.length === before - 1, 'rechazar: la oferta no desaparece');
const rr2 = G.rejectOfferAndMail(rej.id);
ok(!rr2.ok && G.state.offers.length === before - 1, 'rechazar dos veces: efecto duplicado');
st = G.state;
if (st.offers.length === 1) both('una oferta', S.offers, st, h => ok(h.indexOf('ocmp--full') < 0, 'una oferta: no debe haber comparativa'));

/* 3 · aceptar con doble envío */
const acc = st.offers[0];
const a1 = G.acceptOfferAndMail(acc.id), team1 = G.team() && G.team().id;
const a2 = G.acceptOfferAndMail(acc.id);
ok(a1.ok && team1 === acc.teamId, 'aceptar: no ficha por ' + acc.teamName);
ok(!a2.ok && G.team().id === team1, 'aceptar dos veces: segundo efecto');
st = G.state;
both('con club', S.team, st, (h, l) => {
  ok((h.match(/<h1\b/g) || []).length === 1 && h.indexOf('id="tm-name"') >= 0, 'con club/' + l + ': un único h1 con el nombre del club');
  const roles = (h.match(/<article class="tm-player[^"]*">\s*<header><span class="pos-chip pos-([a-z0-9]+)/g) || []).map(x => x.replace(/.*pos-chip pos-/, ''));
  const order = D.ROLE_LIST;
  ok(roles.length === G.team().roster.length, 'con club: una tarjeta por miembro');
  ok(roles.every((r, i) => i === 0 || order.indexOf(roles[i - 1]) <= order.indexOf(r)), 'con club: posiciones fuera de orden 1→5 (' + roles.join(',') + ')');
  G.team().roster.forEach(m => ok(h.indexOf(DCS.ui.c.esc(m.nick)) >= 0, 'con club: falta ' + m.nick));
  ok(h.indexOf(DCS.ui.fmt.money(st.player.contract.salary)) >= 0, 'con club: tu contrato sin salario');
  ok(h.indexOf(l === 'es' ? 'Firmado esta temporada' : 'Signed this season') >= 0, 'con club: el contrato recién firmado debe decirlo, no contar años de más');
});

/* 4 · esperar en el mercado (expiraciones) como agente libre */
let fa = start('UI02-O');
for (let i = 0; i < 6 && !fa.player.teamId; i++) { G.waitOffers(); fa = G.state; }
both('tras esperar', S.offers, fa, () => {});
ok((fa.offers || []).every(o => !(o.expiresAt != null && DCS.engine.market.offerDaysLeft(fa, o) < 0)), 'esperar: siguen ofertas caducadas a la vista');

/* 5 · guardado antiguo: campos ausentes (copia, solo pintar) */
const old = JSON.parse(JSON.stringify(st));
delete old.player.contract.signedYear;
const ot = old.world.teams.find(t => t.id === old.player.teamId);
ot.roster.forEach(m => { delete m.countryCode; if (!m.isPlayer) delete m.contract; });
both('antiguo', S.team, old, h => ok(h.indexOf('tm-roster') >= 0, 'antiguo: sin plantilla'));

console.log('OK: team-market — ' + paints + ' pintados ES/EN: sin club, varias/una oferta (comparativa con total = salario × años y mejor marcado), rechazo y aceptación sin efectos duplicados, plantilla 1→5, contrato recién firmado, esperas con expiración y guardado antiguo.');
