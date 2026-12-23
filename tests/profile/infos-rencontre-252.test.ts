/**
 * 252 — « Infos Rencontre » (décision du coach, 22/12) : photos et accroches dans « Mon profil » de
 * l'espace membre ; infos sensibles et tout le reste SEULEMENT dans Rencontre, sur ce petit écran.
 * Aucune page en double, aucune fonction perdue, rien d'écrasé.
 * Exécution : npx tsx tests/profile/infos-rencontre-252.test.ts — lecture des sources + fonctions pures.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { defaultTranslations } from '../../src/context/LanguageContext';
import { profilDansEspaceActif } from '../../src/lib/bridge/retourOrigine';

let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const SRC = join(__dirname, '..', '..', 'src');
const lire = (p: string) => readFileSync(join(SRC, p), 'utf8');

// A — l'écran existe, c'est le MÊME écran (pas une copie)
v('A1 la route /profile/infos existe', existsSync(join(SRC, 'app/profile/infos/page.tsx')));
const infos = lire('app/profile/infos/page.tsx');
v('A2 elle réutilise l\'écran profil de Rencontre (aucune page en double)', /export \{ default \} from '\.\.\/page';/.test(infos) && infos.split('\n').filter((l) => /^\s*(import|export)/.test(l)).length === 1);
const pp = lire('app/profile/page.tsx');
v('A3 le mode « Infos Rencontre » se reconnaît à l\'adresse', /const infosRencontre = \/\\\/profile\\\/infos\\\/\?\$\/\.test\(usePathname\(\) \|\| ''\);/.test(pp));
v('A4 « Infos Rencontre » ne part jamais vers l\'espace ; « Mon profil » oui', /useRedirectionProfilEspace\(!infosRencontre\)/.test(pp) && /if \(!actif \|\| !PROFIL_DANS_ESPACE\) return;/.test(lire('components/profile/RedirectionProfilEspace.tsx')));
v('A5 le renvoi /profile -> espace est allumé par défaut (intégré), « 0 » l\'éteint', profilDansEspaceActif(true, undefined) && !profilDansEspaceActif(true, '0') && !profilDansEspaceActif(false, undefined));

// B — ce qui est dans l'espace n'est PAS ici (pas de doublon)
const bioCachee = pp.indexOf("{!infosRencontre && (<>") > 0 && pp.indexOf("{!infosRencontre && (<>") < pp.indexOf("t('profile_bio_label')") && pp.indexOf("t('profile_city_label')") < pp.indexOf('</>)}');
v('B1 bio et ville : absentes de « Infos Rencontre »', bioCachee);
v('B2 phrases d\'accroche : absentes de « Infos Rencontre »', /\{!infosRencontre && <Card className="d218-carte">\s*<CardHeader>\s*<CardTitle className="flex items-center gap-2">\s*<MessageSquareQuote/.test(pp));
v('B3 photos et vidéo : ni ajout ni retrait ici (ordre et accroche vocale seulement)', /ordreEtVocaleSeulement=\{infosRencontre\}/.test(pp));
const arr = lire('components/profile/ProfileMediaArranger.tsx');
v('B4 l\'arrangeur : pas d\'ajout de photo ni de vidéo, pas de croix, pas de crayon vidéo en mode infos',
  /const canAddPhoto = !ordreEtVocaleSeulement && /.test(arr) && /const proposerVideo = !ordreEtVocaleSeulement && !videoUrl;/.test(arr)
  && /\{!figee && <button/.test(arr) && /sansEdition=\{figee\}/.test(arr) && /\{!sansEdition && <EditButton/.test(arr));
v('B6 photos : ni déplaçables ni réordonnées ici (l\'ordre des photos se choisit dans l\'espace)',
  /const photoFigee = figee && block\.type === 'photo';/.test(arr) && /disabled: photoFigee \? \{ draggable: true, droppable: false \} : false/.test(arr)
  && /if \(ordreEtVocaleSeulement\) \{[\s\S]{0,400}ordreAvecPhotos\(reordered\.map[\s\S]{0,120}, photos\);[\s\S]{0,80}void persistOrdre\(ordre\);\s*return;/.test(arr));
v('B7 « Infos Rencontre » n\'écrit que l\'ordre des blocs (jamais photos ni photoURL)', /setDoc\(doc\(db, 'users', uid\), \{ profileBlocksOrder: nextOrder, updatedAt: serverTimestamp\(\) \}, \{ merge: true \}\)/.test(arr));
v('B5 l\'accroche vocale reste ajoutable et modifiable ici (elle n\'est pas dans l\'espace)', /\{!voice\.url && \(\s*<button\s*type="button"\s*onClick=\{onEditVoice\}/.test(arr) && /<VoicePromptRecorder/.test(pp));

// C — rien n'est écrasé : « Infos Rencontre » n'écrit jamais bio, ville, photos
v('C1 enregistrement : bio, ville, photos et photoURL exclus en mode infos', /\.\.\.\(infosRencontre \? \{\} : \{ bio: bio\.trim\(\), city \}\)/.test(pp) && /\.\.\.\(infosRencontre \? \{\} : \{ photoURL: normalized\.photoURL, photos: normalized\.photos \}\)/.test(pp));
v('C2 enregistrement silencieux (en quittant) : idem', /if \(infosRencontre\) \{ delete payload\.bio; delete payload\.city; delete payload\.photos; delete payload\.photoURL; \}/.test(pp));

// D — aucune fonction perdue : tout ce qui n'est pas dans l'espace reste atteignable ici
const nonConditionnes: [string, RegExp][] = [
  ['infos sensibles (taille, religion, origine, alcool, tabac, cannabis, drogues…)', /<ProfileExtrasEditor/],
  ['prénom', /t\('profile_first_name_label'\)/],
  ['genre', /t\('profile_gender_label'\)/],
  ['sports', /t\('profile_sports_section_title'\)/],
  ['danses et niveau', /t\('profile_dance_level_label'\)/],
  ['Premium', /<ProfilePremiumCard/],
  ['parrainage', /value="referral"/],
  ['confidentialité (IA, notifications)', /<PushOptInSwitch/],
  ['sécurité (selfie, blocages)', /<ProfileSafetySection/],
  ['actions « ⋯ » (préférences, réglages, contacts, supprimer)', /<MenuPoints actions=\{actionsPoints\} \/>/],
  ['enregistrer', /onClick=\{handleSave\}/],
];
for (const [nom, re] of nonConditionnes) v(`D ${nom} : présent`, re.test(pp));
const extras = lire('components/profile/ProfileExtrasEditor.tsx');
v('D les champs sensibles sont bien ceux de l\'éditeur', ['height', 'ethnicity', 'alcohol', 'smoking', 'cannabis', 'drugs'].every((k) => extras.includes(k)));
// 273 lot 4 (consigne 299) — religion abandonnée : l'éditeur ne la demande plus.
v('D religion plus demandée (273 lot 4)', !/set\('religion'/.test(extras));
v('D l\'édition est ouverte d\'office en mode infos (pas de bouton « Modifier » en plus)', /const editionOuverte = edition \|\| infosRencontre;/.test(pp) && /\{editionOuverte && \(/.test(pp));

// E — textes traduits, pas de « Spordateur » à l'écran, icônes SVG
for (const k of ['d218_infos_titre', 'd218_infos_sous_titre', 'd218_infos_vers_espace', 'd218_infos_ordre_vocale', 'd218_infos_ordre_vocale_sous_titre']) {
  v(`E ${k} : FR/EN/DE`, (['fr', 'en', 'de'] as const).every((l) => typeof defaultTranslations[l][k] === 'string' && defaultTranslations[l][k].trim().length > 0));
}
v('E jamais « Spordateur » dans les nouveaux textes', !/Spordateur/i.test(Object.keys(defaultTranslations.fr).filter((k) => k.startsWith('d218_infos')).map((k) => defaultTranslations.fr[k]).join(' ')));
v('E lien vers l\'espace seulement si l\'espace est connu', /adresseEspace && \(\s*<a href=\{adresseEspace\}/.test(pp));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
