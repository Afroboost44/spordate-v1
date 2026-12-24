/**
 * 318 — Depuis l'espace Afroboost : l'écran SporDate TOUT DE SUITE, plus aucun squelette gris, jusqu'à la page prête.
 * Exécution : npx tsx tests/design218/r318-pont-spordate.test.ts — lecture des sources + fonction de levée du voile.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const src = (f: string) => readFileSync(join(__dirname, '..', '..', 'src', f), 'utf8');

const racine = src('app/layout.tsx');
const ecran = src('components/EcranSporDate.tsx');
const pwa = src('components/PWARegister.tsx');
const pont = src('components/BridgeAutoLogin.tsx');

// Un seul écran SporDate
v('1 l\'écran SporDate existe une fois (logo, « SporDate », « Rencontres sportives en Suisse »)',
  /<SpordateurLogo className="h-24 w-24 text-accent" \/>/.test(ecran) && /SporDate\n/.test(ecran) && /Rencontres sportives en Suisse/.test(ecran));
v('2 PWARegister utilise ce même écran (plus de copie)', /<EcranSporDate fondu/.test(pwa) && !/Rencontres sportives en Suisse/.test(pwa));
v('3 le fondu de sortie de l\'application installée est gardé', /splashFade 0\.3s ease 0\.5s forwards/.test(ecran) && /fondu \?/.test(ecran));
v('4 le halo bat doucement et s\'arrête si on réduit les animations', /sd318-battement/.test(ecran) && /prefers-reduced-motion: reduce\) \{ \.sd318-halo \{ animation: none/.test(ecran));
v('5 aucune couleur imposée : accent du thème', /var\(--accent-color\)/.test(ecran) && /--accent-color-rgb/.test(ecran));

// Le voile du pont
v('6 le voile du pont n\'est plus un squelette dessiné (plus de dégradés gris)', !/radial-gradient\(circle 22px/.test(racine) && !/html\[data-pont-afroboost\]::before/.test(racine));
v('7 le voile affiche l\'écran SporDate rendu par le serveur', /<EcranSporDate className="pont-voile" testid="pont-voile" \/>/.test(racine));
v('8 l\'écran du voile est caché hors pont', /\.pont-voile \{ display: none !important; \}/.test(racine));
v('9 pendant le pont : tout est masqué sauf l\'écran SporDate', /html\[data-pont-afroboost\] body \* \{ visibility: hidden !important; \}/.test(racine)
  && /html\[data-pont-afroboost\] \.pont-voile, html\[data-pont-afroboost\] \.pont-voile \* \{ visibility: visible !important; \}/.test(racine));
v('10 garde-fou : le voile disparaît et ne bloque plus les doigts au bout de 8 s', /pont-abandon \{ to \{ opacity: 0; visibility: hidden; pointer-events: none; \} \}/.test(racine));
v('11 le script inline s\'allume avec t= OU la marque de suite, et efface la marque', /sd318-pont-suite/.test(racine) && /removeItem\('sd318-pont-suite'\)/.test(racine) && /\[\?&\]\(t\|pont327\)=/.test(racine));   // 327 : aussi la page préparée sans jeton
v('12 visite normale (ni t= ni marque) : aucun voile', /if\(!suite && !\/\[\?&\]\(t\|pont327\)=\/\.test\(window\.location\.search\)\) return;/.test(racine));

// La suite sur la page d'arrivée
v('13 la marque est posée juste avant chaque départ du pont', (pont.match(/poserSuiteDuVoile\(\);[^\n]*\n\s*window\.location\.replace/g) || []).length === 2);
v('14 page d\'arrivée : on attend qu\'il n\'y ait plus de squelette', /data-pont-afroboost'\) === 'suite'\) return leverQuandPret\(\)/.test(pont) && /\.d218-squelette, \.d218-squelette-page/.test(pont));
v('15 échec du pont : le voile se lève aussitôt (repli inchangé)', (pont.match(/leverLeVoile\(\); return;/g) || []).length >= 4);

// Fonction de levée (document simulé)
(async () => {
  const { leverQuandPret } = await import('../../src/components/BridgeAutoLogin');
  const faux = (etats: boolean[]) => {
    let n = 0; let leve = false;
    const doc = {
      querySelector: () => (etats[Math.min(n++, etats.length - 1)] ? {} : null),
      documentElement: { removeAttribute: () => { leve = true; } },
    } as unknown as Document;
    return { doc, leve: () => leve, lus: () => n };
  };
  const a = faux([true, true, true, false, false]);
  leverQuandPret(a.doc, 5000);
  await new Promise((r) => setTimeout(r, 350));
  v('16 squelette encore là : le voile reste', !a.leve());
  await new Promise((r) => setTimeout(r, 250));
  v('17 plus de squelette (deux relevés de suite) : le voile se lève', a.leve());
  const b = faux([true]);
  leverQuandPret(b.doc, 300);
  await new Promise((r) => setTimeout(r, 500));
  v('18 squelette qui ne part jamais : levée forcée au délai maximal', b.leve());
  console.log(`\n${ok} PASS, ${ko} FAIL`);
  process.exit(ko ? 1 : 0);
})();
