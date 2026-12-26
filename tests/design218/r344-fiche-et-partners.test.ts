/**
 * 344 — Suite du 341. Exécution : npx tsx tests/design218/r344-fiche-et-partners.test.ts
 * A) Les anciens champs témoignages de settings/site (testimonialsTitle, testimonial1..4*) ne sont plus
 *    sérialisés vers le navigateur (HTML de l'accueil, ni état client).
 * C) /partners n'écrit plus « Spordateur » (FR/EN/DE) : la marque est « SporDate ».
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { champsTextePublics344, estChampTemoignage344 } from '../../src/lib/site/champsPublics344';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}${d !== undefined ? ' ' + JSON.stringify(d) : ''}`); } };
const lire = (r: string) => readFileSync(join(__dirname, '..', '..', r), 'utf8');

// A — le filtre, sur une fiche qui ressemble à celle de production
const fiche: Record<string, unknown> = {
  heroTitle1: "Rencontre quelqu'un", partnerSubtitle: 'Rejoins le réseau SporDate.', primaryColor: '#123456',
  testimonialsTitle: 'Ils bougent deja ensemble.',
  testimonial1Name: 'Amina K.', testimonial1City: 'Geneve', testimonial1Text: 'x', testimonial1Sport: 'Afroboost',
  testimonial2Name: 'Karim D.', testimonial3Name: 'Lea M.', testimonial4Name: 'David N.', testimonial4Sport: 'Bachata',
  brand: { icon16Url: 'u' }, version: 3,
};
const pub = champsTextePublics344(fiche);
v('A1 aucun champ testimonial* ne passe le filtre', Object.keys(pub).every((k) => !/^testimonial/i.test(k)), Object.keys(pub));
v('A2 aucune trace des noms ni du titre inventés dans ce qui est envoyé', !/Amina|Karim|Lea M|David N|bougent/.test(JSON.stringify(pub)));
v('A3 les vrais textes passent toujours (héros, partenaires, couleur)', pub.heroTitle1 === "Rencontre quelqu'un" && pub.partnerSubtitle === 'Rejoins le réseau SporDate.' && pub.primaryColor === '#123456');
v('A4 les champs non texte restent écartés (brand, version)', !('brand' in pub) && !('version' in pub));
v('A5 fiche absente ou vide : objet vide, sans erreur', JSON.stringify(champsTextePublics344(undefined)) === '{}' && JSON.stringify(champsTextePublics344(null)) === '{}');
v('A6 la détection couvre titre et 4 avis, et rien d’autre', ['testimonialsTitle', 'testimonial1Name', 'testimonial4Sport', 'TestimonialX'].every(estChampTemoignage344) && !['partnerSubtitle', 'swissTitle', 'heroTitle1'].some(estChampTemoignage344));

// A — branchement : le serveur (HTML) et le client (temps réel) passent par le filtre
const S = lire('src/lib/site/server.ts');
v('A7 serveur : getServerSiteConfig filtre via champsTextePublics344', /return champsTextePublics344\(data\)/.test(S) && !/if \(typeof v === 'string'\) out\[k\] = v/.test(S));
v('A8 serveur : nouvelle clé de cache (l’ancien cache avec témoignages n’est pas réutilisé)', /\['site-config-strings-344'\]/.test(S) && !/\['site-config-strings'\]/.test(S));
const L = lire('src/components/landing/LandingPageClient.tsx');
v('A9 client : l’onSnapshot filtre aussi via champsTextePublics344', /const flat = champsTextePublics344\(raw\);/.test(L) && /setSite\(prev => \(\{ \.\.\.prev, \.\.\.flat \}\)\)/.test(L));
v('A10 l’accueil ne lit plus aucun champ testimonial*', !/site\.testimonial/.test(L) && !/testimonial\d/.test(L));
v('A11 la page racine passe bien par getServerSiteConfig (pas de lecture brute de la fiche)', /const initialSite = await getServerSiteConfig\(\);/.test(lire('src/app/page.tsx')) && !/collection\('settings'\)/.test(lire('src/app/page.tsx')));

// C — /partners : « SporDate », plus « Spordateur »
const P = lire('src/app/partners/page.tsx');
const LG = lire('src/context/LanguageContext.tsx');
const cles = [...new Set([...P.matchAll(/t\('(\w+)'/g)].map((m) => m[1]))];
const valeurs = (cle: string) => [...LG.matchAll(new RegExp(`\\n\\s*${cle}: ("(?:[^"\\\\]|\\\\.)*")`, 'g'))].map((m) => m[1]);
const avecSpordateur = cles.flatMap((c) => valeurs(c).filter((x) => /spordateur/i.test(x)).map((x) => `${c}=${x}`));
v('C1 aucun texte affiché par /partners ne contient « Spordateur » (FR/EN/DE)', avecSpordateur.length === 0, avecSpordateur);
v('C2 chaque texte de /partners existe en FR, EN et DE', cles.every((c) => valeurs(c).length >= 3), cles.filter((c) => valeurs(c).length < 3));
v('C3 marque « SporDate » en FR/EN/DE', valeurs('partners_brand').length === 3 && valeurs('partners_brand').every((x) => x === '"SporDate"'));
v('C4 « La solution SporDate », « Rejoindre SporDate », « SporDate t’envoie… »', valeurs('partners_solution_title')[0] === '"La solution SporDate"' && valeurs('partners_form_title')[0] === '"Rejoindre SporDate"' && valeurs('partners_form_submit')[0] === '"Rejoindre SporDate"' && /^"SporDate t'envoie/.test(valeurs('partners_hero_subtitle')[0]));
v('C5 EN et DE : « Join SporDate », « SporDate beitreten », « Die SporDate-Lösung »', valeurs('partners_form_title')[1] === '"Join SporDate"' && valeurs('partners_form_title')[2] === '"SporDate beitreten"' && valeurs('partners_solution_title')[2] === '"Die SporDate-Lösung"');
v('C6 en-tête : plus de majuscules forcées (« SPORDATEUR »)', /<span className="text-base sm:text-lg font-semibold truncate">\{t\('partners_brand'\)\}<\/span>/.test(P) && !/uppercase truncate">\{t\('partners_brand'\)\}/.test(P));
v('C7 aucun « Spordateur » écrit en dur dans la page (hors nom technique du composant logo)', !/Spordateur/.test(P.replace(/SpordateurLogo/g, '')));
v('C8 noms techniques gardés (composant SpordateurLogo)', /import \{ SpordateurLogo \} from '@\/components\/SpordateurLogo'/.test(P));

console.log(`${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
