/**
 * 330 (choix A) — Exécution : npx tsx tests/design218/r330-cadre.test.ts
 * Côté Rencontre : signal « prête » sans donnée et vers la même origine seulement ; navigations vers l'onglet une fois
 * affichée ; aucun SW depuis le cadre ; frame-ancestors 'self' ; écran SporDate tenu 20 s dans le cadre.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const src = (...p: string[]) => readFileSync(join(__dirname, '..', '..', ...p), 'utf8');

function fauxDoc(etat: { voile: boolean; squelette: boolean }) {
  return { documentElement: { hasAttribute: (n: string) => n === 'data-pont-afroboost' && etat.voile }, querySelector: () => (etat.squelette ? {} : null) } as unknown as Document;
}
function fauxWin(opts: { cadre: boolean; memeOrigine?: boolean; nav?: boolean }) {
  const messages: Array<{ data: unknown; cible: string }> = []; const assigns: string[] = [];
  const minuteurs: Array<() => void> = []; const ecoutes: Record<string, (e: any) => void> = {};
  const top: any = { location: { origin: opts.memeOrigine === false ? 'https://autre.example' : 'https://afroboost.com', pathname: '/espace/AFR-1', search: '',
    assign: (u: string) => assigns.push(u), replace: (u: string) => assigns.push('REMPLACE ' + u) }, history: { back: () => assigns.push('RETOUR') } };
  const cadre = { etat: 'preparation', getAttribute: () => cadre.etat };
  const win: any = {
    location: { origin: 'https://afroboost.com', href: 'https://afroboost.com/rencontre/discovery?pont327=1' },
    parent: { postMessage: (data: unknown, cible: string) => messages.push({ data, cible }) },
    setInterval: (f: () => void) => { minuteurs.push(f); return minuteurs.length; }, clearInterval: (i: number) => { minuteurs[i - 1] = () => {}; },
    navigation: opts.nav === false ? undefined : { addEventListener: (t: string, f: any) => { ecoutes[t] = f; }, removeEventListener: (t: string) => { delete ecoutes[t]; } },
  };
  win.self = win; win.top = opts.cadre ? top : win; win.frameElement = opts.cadre ? cadre : null;
  return { win: win as Window, messages, assigns, tic: () => minuteurs.slice().forEach((f) => f()), ecoutes, cadre };
}
const evt = (url: string, extra: Record<string, unknown> = {}) => { const e: any = { destination: { url }, navigationType: 'push', cancelable: true, empeche: false, ...extra }; e.preventDefault = () => { e.empeche = true; }; return e; };

(async () => {
  const C = await import('../../src/lib/cadre330/cadre330');
  // ── reconnaissance du cadre ──
  v('C1 hors cadre : pas dans le cadre', C.estDansCadre330(fauxWin({ cadre: false }).win) === false);
  v('C2 cadre du même site : dans le cadre', C.estDansCadre330(fauxWin({ cadre: true }).win) === true);
  v('C3 cadre d\'un autre site : PAS dans le cadre', C.estDansCadre330(fauxWin({ cadre: true, memeOrigine: false }).win) === false);
  // ── signal « prête » ──
  {
    const etat = { voile: true, squelette: false }; const f = fauxWin({ cadre: true }); const stop = C.demarrerCadre330(f.win, fauxDoc(etat));
    f.tic(); f.tic(); f.tic();
    v('C4 voile posé : aucun signal', f.messages.length === 0);
    etat.voile = false; etat.squelette = true; f.tic(); f.tic();
    v('C5 squelette visible : aucun signal', f.messages.length === 0);
    etat.squelette = false; f.tic();
    v('C6 un seul relevé calme : pas encore', f.messages.length === 0);
    f.tic(); f.tic(); f.tic();
    v('C7 deux relevés calmes : UN signal, vers la même origine, sans donnée', f.messages.length === 1 && f.messages[0].cible === 'https://afroboost.com'
      && JSON.stringify(f.messages[0].data) === JSON.stringify({ type: 'sd330-prete' }));
    // ── navigations une fois affichée ──
    f.cadre.etat = 'visible';
    const e1 = evt('https://afroboost.com/rencontre/chat'); f.ecoutes.navigate(e1);
    v('C8 lien vers une autre page : part au niveau de l\'onglet', e1.empeche && f.assigns[0] === 'https://afroboost.com/rencontre/chat');
    const e2 = evt('https://afroboost.com/rencontre/discovery?x=1', { navigationType: 'replace' }); f.ecoutes.navigate(e2);
    v('C9 même page (Next réécrit l\'adresse) : laissée', !e2.empeche && f.assigns.length === 1);
    const e3 = evt('https://checkout.stripe.com/c/pay/x', { navigationType: 'push' }); f.ecoutes.navigate(e3);
    v('C10 paiement (autre site) : part au niveau de l\'onglet (jamais dans le cadre)', e3.empeche && f.assigns[1] === 'https://checkout.stripe.com/c/pay/x');
    const e4 = evt('https://afroboost.com/rencontre/profile', { navigationType: 'traverse' }); f.ecoutes.navigate(e4);
    const e5 = evt('https://afroboost.com/rencontre/profile', { cancelable: false }); f.ecoutes.navigate(e5);
    const e6 = evt('https://afroboost.com/rencontre/profile', { formData: {} }); f.ecoutes.navigate(e6);
    v('C11 retour/avance, non annulable, formulaire : laissés', !e4.empeche && !e5.empeche && !e6.empeche && f.assigns.length === 2);
    const e7 = evt('https://afroboost.com/rencontre/login', { navigationType: 'replace' }); f.ecoutes.navigate(e7);
    v('C11b cadre affiché, « remplacer » : remplacement au niveau de l\'onglet (pas d\'entrée en plus)', e7.empeche && f.assigns[2] === 'REMPLACE https://afroboost.com/rencontre/login');
    const e8 = evt('https://afroboost.com/espace/AFR-1'); f.ecoutes.navigate(e8);
    v('C11c bouton retour vers l\'espace d\'origine : simple retour d\'historique (le cadre se ferme)', e8.empeche && f.assigns[3] === 'RETOUR');
    // 366 — « Compléter mon profil » dans l'application Android : la page profil renvoie vers « Mon profil » de l'espace
    // (/espace/<code>#mon-profil, 252). Ce n'est PAS un retour : l'onglet y va (remplacement), l'ancre est gardée.
    const e9 = evt('https://afroboost.com/espace/AFR-1#mon-profil', { navigationType: 'replace' }); f.ecoutes.navigate(e9);
    v('C11d 366 espace + ancre « Mon profil » (remplacer) : l\'onglet y va, ancre gardée, jamais un retour d\'historique', e9.empeche
      && f.assigns[4] === 'REMPLACE https://afroboost.com/espace/AFR-1#mon-profil' && f.assigns.filter((x) => x === 'RETOUR').length === 1);
    const e10 = evt('https://afroboost.com/espace/AFR-1#mon-profil'); f.ecoutes.navigate(e10);
    v('C11e 366 espace + ancre (lien) : l\'onglet y va aussi', e10.empeche && f.assigns[5] === 'https://afroboost.com/espace/AFR-1#mon-profil');
    // 366 (revue) — le bouton retour de Rencontre garde l'ancre de la page de l'espace : retour d'historique quand même.
    const e11 = evt('https://afroboost.com/espace/AFR-1'); f.ecoutes.navigate(e11);
    v('C11f 366 retour (même ancre que l\'origine, ici aucune) : retour d\'historique', e11.empeche && f.assigns[6] === 'RETOUR');
    stop();
    v('C12 arrêt : l\'écoute des navigations est retirée', !f.ecoutes.navigate);
  }
  {
    const etat = { voile: false, squelette: false }; const f = fauxWin({ cadre: true }); C.demarrerCadre330(f.win, fauxDoc(etat));
    const e = evt('https://afroboost.com/rencontre/chat'); f.ecoutes.navigate(e);
    v('C13 avant « prête » (cadre caché) : une autre page part AUSSI vers l\'onglet, en ajout (l\'espace reste dans l\'historique)', e.empeche && f.assigns[0] === 'https://afroboost.com/rencontre/chat');
    const r = evt('https://afroboost.com/rencontre/activer', { navigationType: 'replace' }); f.ecoutes.navigate(r);
    v('C13b cadre caché, « remplacer » : ajout (jamais remplacer l\'espace)', r.empeche && f.assigns[1] === 'https://afroboost.com/rencontre/activer');
  }
  {
    const f = fauxWin({ cadre: false }); C.demarrerCadre330(f.win, fauxDoc({ voile: false, squelette: false })); f.tic(); f.tic(); f.tic();
    v('C14 hors cadre : rien (aucun signal, aucune écoute)', f.messages.length === 0 && !f.ecoutes.navigate);
    const g = fauxWin({ cadre: true, memeOrigine: false }); C.demarrerCadre330(g.win, fauxDoc({ voile: false, squelette: false })); g.tic(); g.tic(); g.tic();
    v('C15 cadre d\'un autre site : aucun signal', g.messages.length === 0);
  }
  // ── sources ──
  const conf = src('next.config.ts');
  v('S1 frame-ancestors \'self\' + X-Frame-Options SAMEORIGIN sur toutes les pages', /source: '\/:path\*'[\s\S]{0,120}frame-ancestors 'self'[\s\S]{0,120}SAMEORIGIN/.test(conf));
  const pwa = src('src', 'components', 'PWARegister.tsx');
  v('S2 aucun service worker enregistré depuis le cadre', /'serviceWorker' in navigator && !estDansCadre330\(\)/.test(pwa));
  const lay = src('src', 'app', 'layout.tsx');
  v('S3 layout : marque du cadre posée par le script inline, voile tenu 20 s dans le cadre, Cadre330 monté',
    lay.includes("setAttribute('data-cadre-330','')") && lay.includes('html[data-cadre-330][data-pont-afroboost] .pont-voile { animation-delay: 20s; }') && lay.includes('<Cadre330 />'));
  const pont = src('src', 'components', 'BridgeAutoLogin.tsx');
  v('S4 garde-fou du voile : 20 s dans le cadre, 8 s sinon', pont.includes("hasAttribute('data-cadre-330') ? 20000 : 8000"));
  const mod = src('src', 'lib', 'cadre330', 'cadre330.ts');
  v('S5 le signal ne porte AUCUNE donnée et ne part que vers la même origine', mod.includes('postMessage({ type: TYPE_PRETE_330 }, win.location.origin)') && !/postMessage\([^)]*'\*'/.test(mod));
  {
    // 366 (revue) — page de l'espace AVEC ancre (ex. /espace/AFR-1#compte) : le bouton retour y renvoie avec cette ancre.
    const u = (x: string) => new URL(x); const O = 'https://afroboost.com/espace/AFR-1';
    v('C13 366 retour avec l\'ancre de l\'origine retenue : RETOUR', C.estRetourEspace330(u(O + '#compte'), O, '#compte') && C.estRetourEspace330(u(O), O, ''));
    v('C14 366 « Mon profil » (#mon-profil) : DESTINATION, jamais un retour (même si l\'origine avait cette ancre)',
      !C.estRetourEspace330(u(O + '#mon-profil'), O, '') && !C.estRetourEspace330(u(O + '#mon-profil'), O, '#compte') && !C.estRetourEspace330(u(O + '#mon-profil'), O, '#mon-profil'));
    v('C15 366 autre ancre, autre page, autre requête : pas un retour', !C.estRetourEspace330(u(O + '#autre'), O, '#compte') && !C.estRetourEspace330(u(O + '#compte'), O, '')
      && !C.estRetourEspace330(u('https://afroboost.com/espace/AFR-2#compte'), O, '#compte') && !C.estRetourEspace330(u(O + '?x=1'), O, '') && !C.estRetourEspace330(u(O), '', ''));
    // Intégration : la page de l'espace a une ancre ; le bouton retour (avec elle) revient en arrière, « Mon profil » y va.
    const g = fauxWin({ cadre: true }); (g.win as any).top.location.hash = '#compte';
    const stop2 = C.demarrerCadre330(g.win, fauxDoc({ voile: false, squelette: false })); g.cadre.etat = 'visible';
    const r1 = evt(O + '#compte'); g.ecoutes.navigate(r1);
    const r2 = evt(O + '#mon-profil', { navigationType: 'replace' }); g.ecoutes.navigate(r2);
    v('C16 366 bouton Retour (ancre de l\'origine) -> retour d\'historique ; « Compléter mon profil » -> Mon profil de l\'espace',
      r1.empeche && g.assigns[0] === 'RETOUR' && r2.empeche && g.assigns[1] === 'REMPLACE ' + O + '#mon-profil');
    stop2();
  }
  const ret = src('src', 'lib', 'bridge', 'retourOrigine.ts');
  v('S6 retour : dans le cadre, l\'origine est la page qui contient le cadre (pas de Referer)', ret.includes('referent = window.parent.location.href'));
  console.log(`\n${ok} PASS / ${ko} FAIL`);
  process.exit(ko ? 1 : 0);
})();
