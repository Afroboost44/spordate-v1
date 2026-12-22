/**
 * 241 — Le bouton retour de Rencontre ramène « là d'où l'on vient ».
 * Exécution : npx tsx tests/bridge/retour-origine.test.ts — fonctions pures + faux navigateur, aucun réseau.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { origineDepuisReferent, adresseRetourSure, memoriserOrigine, lireAdresseRetour, CLE_RETOUR_ORIGINE, pileApres, cibleRetour, adresseMonProfil, profilDansEspaceActif } from '../../src/lib/bridge/retourOrigine';

let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const O = 'https://afroboost.com';
const B = '/rencontre';

// A — choix du référent
v('A1 espace membre retenu (chemin + requête + ancre)', origineDepuisReferent(`${O}/espace/AFR-X?onglet=1#a`, O, B) === '/espace/AFR-X?onglet=1#a');
v('A2 accueil du site retenu', origineDepuisReferent(`${O}/`, O, B) === '/');
v('A3 autre site refusé (aucune redirection ouverte)', origineDepuisReferent('https://exemple.invalid/espace', O, B) === null);
v('A4 page de Rencontre refusée (on garde l\'origine d\'avant)', origineDepuisReferent(`${O}/rencontre/discovery`, O, B) === null && origineDepuisReferent(`${O}/rencontre`, O, B) === null);
v('A5 /rencontrex n\'est pas Rencontre', origineDepuisReferent(`${O}/rencontrex`, O, B) === '/rencontrex');
v('A6 passage /api refusé', origineDepuisReferent(`${O}/api/spordate/enter?next=%2Fdiscovery`, O, B) === null);
v('A7 référent vide ou illisible', origineDepuisReferent('', O, B) === null && origineDepuisReferent('pas une url', O, B) === null);

// B — relecture sûre
v('B1 chemin local accepté', adresseRetourSure('/espace/AFR-X') === '/espace/AFR-X');
v('B2 « //hote » refusé', adresseRetourSure('//exemple.invalid/x') === '/');
v('B3 « /\\hote » refusé', adresseRetourSure('/\\exemple.invalid') === '/');
v('B4 adresse absolue refusée', adresseRetourSure('https://exemple.invalid/') === '/');
v('B5 rien de stocké -> accueil (comportement d\'avant)', adresseRetourSure(null) === '/');

// C — parcours complet avec un faux navigateur
const stock = new Map<string, string>();
const g = globalThis as any;
g.window = { location: { origin: O }, sessionStorage: { getItem: (k: string) => stock.get(k) ?? null, setItem: (k: string, x: string) => { stock.set(k, x); } } };
g.document = { referrer: `${O}/espace/AFR-MEMBRE` };
v('C0 aucun souvenir -> « / »', lireAdresseRetour() === '/');
memoriserOrigine(B);
v('C1 arrivée depuis l\'espace -> retour vers l\'espace', lireAdresseRetour() === '/espace/AFR-MEMBRE', stock.get(CLE_RETOUR_ORIGINE));
g.document.referrer = `${O}/rencontre/profile`;
memoriserOrigine(B);
v('C2 rechargement dans Rencontre -> l\'origine est conservée', lireAdresseRetour() === '/espace/AFR-MEMBRE');
g.document.referrer = 'https://exemple.invalid/';
memoriserOrigine(B);
v('C3 arrivée depuis un autre site -> l\'origine n\'est pas écrasée', lireAdresseRetour() === '/espace/AFR-MEMBRE');
stock.set(CLE_RETOUR_ORIGINE, '//piege.invalid');
v('C4 valeur trafiquée dans le stockage -> « / »', lireAdresseRetour() === '/');

// D — branchement dans l'en-tête (lecture de la source)
const h = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'layout', 'header.tsx'), 'utf8');
const r = h.slice(h.indexOf('function RetourAfroboost('), h.indexOf('export default function Header()'));
v('D1 le retour lit l\'adresse retenue', /memoriserOrigine\(/.test(r) && /setAdresse\(lireAdresseRetour\(\)\)/.test(r) && /href=\{adresse\}/.test(r));
v('D2 icône SVG au trait, plus de flèche en caractère', /<Icone218 nom="retour" \/>/.test(r) && !/&larr;|←/.test(r));
v('D3 toujours réservé au mode intégré', /if \(!EN_MODE_INTEGRE( \|\| flecheDeLaPage)?\) return null;/.test(r));
const pont = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'BridgeAutoLogin.tsx'), 'utf8');
const effet = pont.slice(pont.indexOf('useEffect(() => {'));
v('D4 l\'origine est retenue dès la page du pont, AVANT de nettoyer l\'URL et de rediriger', /if \(EN_MODE_INTEGRE\) \{ memoriserOrigine\(/.test(effet) && effet.indexOf('memoriserOrigine(') < effet.indexOf('replaceState') && effet.indexOf('memoriserOrigine(') < effet.indexOf('location.replace'));

// E — 252 : retour dans les sous-pages (pile des pages de Rencontre)
v('E1 première page -> retour vers Afroboost', cibleRetour(pileApres([], '/discovery')) === 'origine');
v('E2 sous-page -> retour à la page précédente de Rencontre', cibleRetour(pileApres(['/discovery'], '/chat')) === 'historique');
v('E3 retour arrière détecté : on dépile', JSON.stringify(pileApres(['/discovery', '/chat'], '/discovery')) === '["/discovery"]');
v('E4 même page (re-rendu) : pile inchangée', JSON.stringify(pileApres(['/discovery'], '/discovery')) === '["/discovery"]');
v('E5 pile illisible -> repart de zéro', JSON.stringify(pileApres(null as unknown as string[], '/x')) === '["/x"]');
v('E6 pile bornée à 30', pileApres(Array.from({ length: 40 }, (_, i) => '/p' + i), '/fin').length === 30);
v('E7 en-tête : clic -> historique seulement si une page de Rencontre précède', /cibleRetour\(lirePile\(\)\) === 'historique' && window\.history\.length > 1/.test(r) && /router\.back\(\)/.test(r) && /noterPassage\(chemin\)/.test(r));
v('E8 page du pont : la pile repart de zéro', /viderPile\(\)/.test(effet));

// F — 252 : « Mon profil » vit dans l'espace membre (drapeau)
v('F1 depuis un espace membre -> son « Mon profil »', adresseMonProfil('/espace/AFR-FICTIF245?x=1#y') === '/espace/AFR-FICTIF245#mon-profil');
v('F2 origine inconnue ou autre page -> pas de départ (la page de Rencontre reste)', adresseMonProfil('/') === null && adresseMonProfil('/live') === null && adresseMonProfil('/espace/') === null && adresseMonProfil('/espace/a b') === null);
v('F3 renvoi : ALLUMÉ par défaut (décision du coach), « 0 » l\'éteint, intégré seulement', profilDansEspaceActif(true, undefined) && profilDansEspaceActif(true, '1') && !profilDansEspaceActif(true, '0') && !profilDansEspaceActif(false, undefined));
const pp = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'profile', 'page.tsx'), 'utf8');
v('F4 /profile (MON profil) part vers l\'espace AVANT tout affichage', /const departVersEspace = useRedirectionProfilEspace\(!infosRencontre\);/.test(pp) && pp.indexOf('if (departVersEspace) return <DepartVersEspace />;') < pp.indexOf('if (!isLoaded) {'));
v('F5 aucune sauvegarde au démontage avant chargement (pas d\'écrasement par des champs vides)', /if \(!chargeRef\.current\) return;\s*void saveSilentRef\.current\(\);/.test(pp));
let autres = '';
try { autres = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'profile', '[uid]', 'page.tsx'), 'utf8'); } catch { autres = ''; }
v('F6 le profil des AUTRES (/profile/[uid]) n\'est pas redirigé', autres.length > 0 && !/RedirectionProfilEspace/.test(autres));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
