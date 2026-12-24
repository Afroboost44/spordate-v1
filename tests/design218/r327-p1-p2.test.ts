/**
 * 327 (P1 + P2) — Exécution : npx tsx tests/design218/r327-p1-p2.test.ts
 * P1 : un changement de contrôleur ne recharge que si l'ancien était le SW du site ; en mode intégré, même adresse
 *      qu'Afroboost (aucune réinstallation). P2 : sous le voile du pont, la garde attend ; échec ou 8 s -> /login.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const src = (...p: string[]) => readFileSync(join(__dirname, '..', '..', 'src', ...p), 'utf8');

// Faux document : attribut du voile + MutationObserver minimal.
function fauxDoc(voile: boolean) {
  const obs: Array<() => void> = []; let attr = voile;
  (globalThis as any).MutationObserver = class { cb: () => void; constructor(cb: () => void) { this.cb = cb; } observe() { obs.push(this.cb); } disconnect() { const i = obs.indexOf(this.cb); if (i >= 0) obs.splice(i, 1); } };
  const doc = { documentElement: { hasAttribute: () => attr, removeAttribute: () => { attr = false; obs.slice().forEach((f) => f()); } } } as unknown as Document;
  return { doc, lever: () => (doc.documentElement as any).removeAttribute('data-pont-afroboost') };
}

(async () => {
  const P1 = await import('../../src/lib/pwa/controleurDuSite');
  // ── P1 : les 3 cas, SporDate seul (spordateur) ──
  v('P1-1 aucun ancien contrôleur (1re installation) : pas de rechargement', P1.rechargerApresChangement('', P1.swDuSite(false)) === false);
  v('P1-2 ancien contrôleur = SW d\'Afroboost, mode intégré : pas de rechargement',
    P1.rechargerApresChangement('https://afroboost.com/sw.js', P1.swDuSite(true)) === false
    && P1.rechargerApresChangement('https://afroboost.com/sw.js?v=abc', P1.swDuSite(true)) === false);
  v('P1-3 ancien contrôleur = SW du site (vraie mise à jour, SporDate seul) : rechargement',
    P1.rechargerApresChangement('https://spordateur.com/sw.js?v=ancien', P1.swDuSite(false)) === true);
  v('P1-3b un SW étranger sur spordateur : pas de rechargement', P1.rechargerApresChangement('https://spordateur.com/autre-sw.js', P1.swDuSite(false)) === false);
  v('P1-4 mode intégré : EXACTEMENT l\'adresse d\'Afroboost (aucune réinstallation) ; seul : adresse avec la version',
    P1.adresseSw(true, 'b1') === '/sw.js' && P1.adresseSw(false, 'b1') === '/sw.js?v=b1' && P1.adresseSw(false, '') === '/sw.js');
  const pwa = src('components', 'PWARegister.tsx');
  v('P1-5 la page est branchée sur ces règles (adresse + décision de rechargement)',
    /const swUrl = adresseSw\(EN_MODE_INTEGRE, buildId\);/.test(pwa)
    && /if \(!rechargerApresChangement\(avant, swDuSite\(EN_MODE_INTEGRE\)\)\) \{/.test(pwa)
    && /\.register\(swUrl, EN_MODE_INTEGRE \? \{ updateViaCache: 'none' \} : undefined\)/.test(pwa)
    && !/isFirstInstall/.test(pwa));

  // ── P2 : garde d'accès ──
  const G = await import('../../src/components/auth/AuthGuard');
  v('P2-1 pas de voile + pas connecté : garde normale -> /login', G.decisionGarde({ loading: false, isLoggedIn: false, attentePont: false }) === 'login');
  v('P2-2 voile posé + pas encore connecté : on ATTEND (aucun contenu rendu)', G.decisionGarde({ loading: false, isLoggedIn: false, attentePont: true }) === 'attendre');
  v('P2-3 connecté : contenu (avec ou sans voile)', G.decisionGarde({ loading: false, isLoggedIn: true, attentePont: true }) === 'contenu'
    && G.decisionGarde({ loading: false, isLoggedIn: true, attentePont: false }) === 'contenu');
  v('P2-3b chargement de Firebase : attendre (comme avant)', G.decisionGarde({ loading: true, isLoggedIn: false, attentePont: false }) === 'attendre');
  // voile + échec de l'échange (voile levé) -> l'attente finit -> /login
  { const { doc, lever } = fauxDoc(true); let fini = 0; G.surFinDuVoile(doc, () => { fini++; }, 5000); const avant = fini; lever();
    const etat = { loading: false, isLoggedIn: false, attentePont: fini === 0 };
    v('P2-4 voile + ÉCHEC (voile levé) : l\'attente s\'arrête aussitôt -> /login', avant === 0 && fini === 1 && G.decisionGarde(etat) === 'login'); }
  // voile qui ne se lève jamais -> au bout du délai -> /login
  { const { doc } = fauxDoc(true); let fini = 0; G.surFinDuVoile(doc, () => { fini++; }, 60); await new Promise((r) => setTimeout(r, 120));
    v('P2-5 voile sans fin : au bout du délai -> /login (8 s en vrai)', fini === 1 && G.ATTENTE_PONT_MS === 8000); }
  { const { doc } = fauxDoc(false); let fini = 0; G.surFinDuVoile(doc, () => { fini++; }, 5000); v('P2-6 pas de voile : aucune attente', fini === 1); }
  const garde = src('components', 'auth', 'AuthGuard.tsx');
  v('P2-7 la garde ne rend la page protégée QUE connecté (attendre ne donne aucun accès)',
    /if \(loading \|\| !isLoggedIn\) \{\n\s*return <SquelettePage218 \/>;/.test(garde)
    && /if \(decisionGarde\(\{ loading, isLoggedIn, attentePont \}\) === 'login'\) \{\n\s*router\.replace\('\/login'\);/.test(garde));
  const pont = src('components', 'BridgeAutoLogin.tsx');
  const iSign = pont.indexOf('await signInWithCustomToken(auth, token);'); const iIci = pont.indexOf("if (ici()) { if (!arreterLevee) leverQuandPret(); return; }", iSign);
  const iRepl = pont.indexOf('window.location.replace(cible);', iIci);
  v('P2-8 voile + SUCCÈS déjà sur /discovery : pas de rechargement (le voile se lève quand la page est prête)', iSign > 0 && iIci > iSign && iRepl > iIci);
  v('P2-9 échec de l\'échange : le voile est levé (donc la garde renvoie vers /login)', /catch \{\n\s*\/\* silencieux : le login normal de Spordate prend le relais \*\/\n\s*leverLeVoile\(\);/.test(pont));
  console.log(`\n${ok} PASS · ${ko} FAIL`);
  process.exit(ko ? 1 : 0);
})();
