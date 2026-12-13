'use strict';
/* UI-02 · game client shell sobre dist/index.html.
   `node tools/shell-test.js`. Para cada vista (NAV_IDS + trophies) en ES/EN:
   el shell pinta sin lanzar, un grupo activo con aria-current (ninguno en la
   bandeja), subpestaña activa si el grupo tiene ≥2 vistas, todas las vistas
   alcanzables desde data-action="nav", bandeja en la barra inferior (normal y
   con pending), menú principal, sin claves sin traducir ni undefined/NaN, un
   solo h1; y S.mgrHub usa la misma topbar con data-mode="manager". exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
const G = DCS.game, app = DCS.ui.app;
DCS.ui.app = Object.assign(app, { toast() {} });
DCS.store.setSilent(true);

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }

const VIEWS = ['dashboard', 'profile', 'team', 'season', 'tournaments', 'ranking', 'finances', 'offers', 'inbox', 'career', 'legacy', 'trophies'];
const MULTI = { profile: 1, trophies: 1, season: 1, tournaments: 1, ranking: 1, career: 1, finances: 1, legacy: 1 };
const navValues = html => { const out = [], re = /data-action="nav" data-value="([^"]+)"/g; let m; while ((m = re.exec(html))) out.push(m[1]); return out; };
const section = (html, cls) => { const i = html.indexOf('<nav class="nav ' + cls + '"'); return i < 0 ? '' : html.slice(i, html.indexOf('</nav>', i)); };
const advance = html => html.slice(html.indexOf('<div class="advance">'));

const s = G.start({ seed: 'UI02-1', name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
DCS.runtime.bind(s); G.state = s;
let n = 0;
['es', 'en'].forEach(lang => {
  DCS.i18n.setLang(lang, { render: false });
  const reach = {};
  VIEWS.forEach(v => {
    app.view = v;
    let html;
    try { html = app.shell(s); } catch (e) { fail(lang + '/' + v + ': el shell lanza ' + e.stack); }
    ok(/<div class="app" data-mode="player"><header class="topbar">/.test(html), lang + '/' + v + ': sin topbar de modo jugador');
    const groups = section(html, 'nav-groups');
    ok(groups && /aria-label="[^"]+"/.test(groups), lang + '/' + v + ': sin <nav> de grupos con aria-label');
    ok((groups.match(/<button /g) || []).length === 6, lang + '/' + v + ': no hay 6 grupos');
    const act = (groups.match(/aria-current="page"/g) || []).length;
    ok(act === (v === 'inbox' ? 0 : 1), lang + '/' + v + ': grupos activos = ' + act);
    const sub = section(html, 'nav-sub');
    if (MULTI[v]) ok(new RegExp('data-value="' + v + '" class="active" aria-current="page"').test(sub), lang + '/' + v + ': no es subpestaña activa');
    else ok(!sub, lang + '/' + v + ': subpestañas en un grupo de una vista');
    const adv = advance(html);
    ok(/<button class="adv-inbox[^"]*" data-action="nav" data-value="inbox"/.test(adv), lang + '/' + v + ': sin bandeja en la barra inferior');
    if (v === 'inbox') ok(/adv-inbox active" data-action="nav" data-value="inbox" aria-current="page"/.test(adv), lang + ': bandeja no marcada activa');
    ok(html.indexOf('data-action="go-home"') >= 0, lang + '/' + v + ': sin menú principal');
    ok((html.match(/<h1\b/g) || []).length === 1, lang + '/' + v + ': no hay un único h1');
    const text = html.replace(/<[^>]+>/g, ' ');
    ok(!/\b(nav|ui|navGroup)\.[a-zA-Z]/.test(text), lang + '/' + v + ': clave sin traducir: ' + (text.match(/\b(nav|ui|navGroup)\.[a-zA-Z.]+/) || [])[0]);
    const chrome = html.slice(0, html.indexOf('<main')) + adv;
    ok(!/undefined|NaN/.test(chrome), lang + '/' + v + ': undefined/NaN en el shell');
    navValues(html.slice(0, html.indexOf('<main')) + adv).forEach(x => (reach[x] = 1));
    n++;
  });
  VIEWS.forEach(v => ok(reach[v], lang + ': vista inalcanzable desde la navegación: ' + v));
  /* bandeja también con decisión pendiente */
  const pend = JSON.parse(JSON.stringify(s)); pend.pending = { type: 'event' };
  app.view = 'dashboard';
  ok(/data-value="inbox"/.test(app.advanceBar(pend)), lang + ': sin bandeja con state.pending');
  const fin = JSON.parse(JSON.stringify(s)); fin.finished = true;
  ok(/data-value="inbox"/.test(app.advanceBar(fin)), lang + ': sin bandeja con la carrera terminada');
});
DCS.i18n.setLang('es', { render: false });

/* modo manager: misma cabecera */
let mgr = 'sin manager';
if (G.manager && G.manager.newDraft) {
  G.manager.newDraft('UI02-M');
  const r = G.manager.start({ teamId: G.manager.orgs('weu')[0].id }, { nick: 'boss', name: 'Ana Gestora' });
  ok(r.ok, 'no se pudo crear la carrera de manager');
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const html = DCS.ui.screens.mgrHub();
    ok(/<div class="app" data-mode="manager"><header class="topbar">/.test(html), lang + ': mgrHub sin la topbar compartida');
    ok(html.indexOf('class="hud"') < 0 && html.indexOf('nav-groups') < 0, lang + ': mgrHub con HUD o navegación de jugador');
    ok(html.indexOf('data-action="mgr-home"') >= 0 && html.indexOf('lang-switch') >= 0, lang + ': mgrHub sin volver o sin idioma');
    ok(html.indexOf(DCS.i18n.t('ui.modeManager')) >= 0, lang + ': sin chip de modo manager');
  });
  DCS.i18n.setLang('es', { render: false });
  mgr = 'mgrHub con la misma topbar (data-mode=manager)';
}

console.log('OK: shell — ' + n + ' pantallas ES/EN con 6 grupos, subpestañas, todas las vistas alcanzables, bandeja en la barra inferior (normal/pending/fin), menú principal, un h1, sin claves sin traducir; ' + mgr + '.');
