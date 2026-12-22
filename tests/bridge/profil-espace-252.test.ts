/**
 * 252 — « Mon profil » de l'espace membre modifie le profil Rencontre : mêmes données, aucune copie,
 * aucune perte. Les VRAIES routes (PATCH /api/bridge/unified-profile, POST …/media) tournent contre un
 * Firestore en mémoire (fusion comme le vrai) et un faux stockage : aucun réseau, aucun Firebase.
 * Exécution : npx tsx tests/bridge/profil-espace-252.test.ts
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { __setAdminDbForTesting } from '../../src/lib/firebase/admin';
import { __setRangeurPourTest } from '../../src/lib/bridge/rangeurMedia';
import { cleIndexEmail } from '../../src/lib/bridge/identityLink';
import { versEcritureProfil252 } from '../../src/lib/bridge/profilSocialEcriture';
import { formatReel, cheminMedia, adresseLecture, VIDEO_MAX_RELAIS } from '../../src/lib/bridge/profilMedia';
import { PATCH, POST as LIRE } from '../../src/app/api/bridge/unified-profile/route';
import { POST as POST_MEDIA } from '../../src/app/api/bridge/unified-profile/media/route';

let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d === undefined ? '' : JSON.stringify(d)); } };

const SECRET = 'secret-test-252';
process.env.AFRO_SPORDATE_SHARED_SECRET = SECRET;
const b64 = (x: Buffer | string) => Buffer.from(x).toString('base64url');
function jeton(email: string, aud = 'spordate-profile', exp = Math.floor(Date.now() / 1000) + 60) {
  const h = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const c = b64(JSON.stringify({ email, aud, iss: 'afroboost', iat: Math.floor(Date.now() / 1000), exp }));
  const s = b64(crypto.createHmac('sha256', SECRET).update(`${h}.${c}`).digest());
  return `${h}.${c}.${s}`;
}

// Firestore en mémoire, avec la FUSION du vrai `set(…, {merge:true})` et la suppression de champ.
const donnees = new Map<string, any>();
const ecritures: string[] = [];
const estSuppression = (x: any) => x && typeof x === 'object' && (x.constructor?.name === 'DeleteTransform' || x.methodName === 'FieldValue.delete' || String(x?.constructor?.name || '').includes('Delete'));
const db = {
  collection: (nom: string) => ({
    doc: (id: string) => ({
      async get() { const k = `${nom}/${id}`; const e = donnees.has(k); return { exists: e, data: () => (e ? JSON.parse(JSON.stringify(donnees.get(k))) : undefined) }; },
      async set(data: any, opt?: any) {
        const k = `${nom}/${id}`; ecritures.push(k);
        const base = opt && opt.merge && donnees.has(k) ? { ...donnees.get(k) } : {};
        for (const [c, val] of Object.entries(data)) { if (estSuppression(val)) delete base[c]; else base[c] = val; }
        donnees.set(k, base);
      },
    }),
  }),
};
__setAdminDbForTesting(db);
const stockage: Array<{ chemin: string; type: string; taille: number }> = [];
__setRangeurPourTest(async (chemin, octets, contentType, j) => { stockage.push({ chemin, type: contentType, taille: octets.length }); return adresseLecture('banc.appspot.com', chemin, j, null); });

const EMAIL = 'membre.lie@banc.invalid';
const UID = 'uidLie252';
const P = ['https://firebasestorage.googleapis.com/v0/b/x/o/p1.jpg', 'https://firebasestorage.googleapis.com/v0/b/x/o/p2.jpg', 'https://firebasestorage.googleapis.com/v0/b/x/o/p3.jpg'];
function reinitialiser() {
  donnees.clear(); ecritures.length = 0; stockage.length = 0;
  donnees.set(`bridge_identity_index/${cleIndexEmail(EMAIL)}`, { spordateUid: UID });
  donnees.set(`users/${UID}`, {
    displayName: 'Membre Banc', bio: 'Bio', city: 'Neuchâtel', photos: [...P], photoURL: P[0],
    sports: [{ name: 'afrobeat', level: 'beginner' }],
    profilePrompts: [{ questionId: 'sport_favori', question: 'Mon sport favori c\'est…', answer: 'La danse' }],
    videoPromptUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/v.mp4',
    voicePromptUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/a.webm', voicePromptQuestion: 'Q', voicePromptDuration: 12,
    credits: 40, role: 'user', profileExtras: { height: 180, religion: 'spiritual' }, gender: 'male', matchingPreferences: { maxDistanceKm: 30 },
  });
}
const doc = () => donnees.get(`users/${UID}`);
const patch = (corps: any) => PATCH(new NextRequest('http://banc/api/bridge/unified-profile', { method: 'PATCH', body: JSON.stringify(corps), headers: { 'content-type': 'application/json' } }));
// 252 (revue) — jeton dans l'en-tête Authorization, type dans l'adresse, Content-Length réel.
async function corpsMultipart(octets: Uint8Array | null, nom: string) {
  const f = new FormData();
  if (octets) f.set('fichier', new Blob([octets]), nom);
  const rep = new Response(f);
  return { octets: new Uint8Array(await rep.arrayBuffer()), contentType: rep.headers.get('content-type') || '' };
}
async function media(t: string | null, type: string, octets: Uint8Array | null, nom = 'f.bin') {
  const c = await corpsMultipart(octets, nom);
  const headers: Record<string, string> = { 'content-type': c.contentType, 'content-length': String(c.octets.byteLength) };
  if (t !== null) headers.authorization = `Bearer ${t}`;
  return POST_MEDIA(new NextRequest(`http://banc/api/bridge/unified-profile/media?type=${encodeURIComponent(type)}`, { method: 'POST', body: c.octets, headers }));
}
/** Un flux qui note chaque morceau réellement lu : prouve que le corps n'est PAS lu (ou est coupé). */
function fluxEspion(taille: number, morceau = 1024 * 1024) {
  const etat = { lus: 0, annule: false };
  let envoye = 0;
  const flux = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      if (envoye >= taille) { ctrl.close(); return; }
      const n = Math.min(morceau, taille - envoye);
      envoye += n; etat.lus += n;
      ctrl.enqueue(new Uint8Array(n));
    },
    cancel() { etat.annule = true; },
  });
  return { flux, etat };
}
function mediaBrut(type: string, flux: ReadableStream<Uint8Array>, headers: Record<string, string>) {
  return POST_MEDIA(new NextRequest(`http://banc/api/bridge/unified-profile/media?type=${type}`, {
    method: 'POST', body: flux, headers, duplex: 'half', // option Node pour un corps en flux
  } as ConstructorParameters<typeof NextRequest>[1]));
}
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);
const MP4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0]);
const HTML = new TextEncoder().encode('<html><script>alert(1)</script></html>');

(async () => {
  // A — filtre pur
  const actuel = { photos: [...P] };
  const f1 = versEcritureProfil252({ photos: [P[2], P[0], 'https://pirate.invalid/x.jpg'] }, actuel).patch;
  v('A1 photos : réordonner parmi les siennes, URL étrangère refusée', JSON.stringify(f1.photos) === JSON.stringify([P[2], P[0]]) && f1.photoURL === P[2], f1);
  const f2 = versEcritureProfil252({ profilePrompts: [{ questionId: 'inconnue', answer: 'x' }, { questionId: 'sport_favori', question: 'TEXTE FORGÉ', answer: 'y'.repeat(500) }] }, actuel).patch;
  v('A2 phrases : question du catalogue (pas celle du navigateur), id inconnu refusé, 200 car.', f2.profilePrompts?.length === 1 && f2.profilePrompts[0].question !== 'TEXTE FORGÉ' && f2.profilePrompts[0].answer.length === 200, f2);
  v('A3 phrases : envoi vide = rien d\'effacé', !('profilePrompts' in versEcritureProfil252({ profilePrompts: [] }, actuel).patch));
  const f4 = versEcritureProfil252({ credits: 9999, role: 'admin', uid: 'autre', isPremium: true, videoPromptUrl: 'https://pirate.invalid/v.mp4', profileExtras: { religion: 'x' } }, actuel);
  v('A4 aucun champ hors liste (crédits, rôle, uid, Premium, URL vidéo choisie, infos perso)', f4.sansEffet, f4.patch);
  v('A5 format réel : JPEG / MP4 reconnus, HTML refusé', formatReel('photo', JPEG)?.contentType === 'image/jpeg' && formatReel('video', MP4)?.contentType === 'video/mp4' && formatReel('photo', HTML) === null && formatReel('video', JPEG) === null);
  v('A6 rangement dans le dossier du membre seulement (uid contrôlé)', cheminMedia('abc', 'photo', 'jpg', 1) === 'users/abc/profile/1-espace.jpg' && cheminMedia('abc', 'video', 'mp4', 2) === 'users/abc/profile/video-prompt-2.mp4' && (() => { try { cheminMedia('../x', 'photo', 'jpg', 1); return false; } catch { return true; } })());

  // B — PATCH réel
  reinitialiser();
  let r = await patch({ t: jeton(EMAIL), profil: { bio: 'Nouvelle bio', photos: [P[1], P[0], P[2]], profilePrompts: [{ questionId: 'sport_a_essayer', answer: 'L\'escalade' }] } });
  let j = await r.json();
  v('B1 200 + profil relu', r.status === 200 && j.lie === true && j.profil.bio === 'Nouvelle bio', j);
  v('B2 photos réordonnées, photoURL = la première', JSON.stringify(doc().photos) === JSON.stringify([P[1], P[0], P[2]]) && doc().photoURL === P[1]);
  v('B3 phrase écrite avec le texte du catalogue', doc().profilePrompts[0].questionId === 'sport_a_essayer' && /prochain sport/.test(doc().profilePrompts[0].question));
  v('B4 AUCUNE PERTE : crédits, rôle, infos perso, genre, préférences, sports, vidéo, accroche vocale intacts',
    doc().credits === 40 && doc().role === 'user' && doc().profileExtras.religion === 'spiritual' && doc().gender === 'male' && doc().matchingPreferences.maxDistanceKm === 30
    && doc().sports[0].name === 'afrobeat' && !!doc().videoPromptUrl && doc().voicePromptDuration === 12, doc());
  v('B5 la réponse ne porte aucun champ interne', !('credits' in j.profil) && !('role' in j.profil) && !('profileExtras' in j.profil) && !('uid' in j) && !JSON.stringify(j).includes(UID));
  r = await patch({ t: jeton(EMAIL), profil: { videoPromptUrl: null, voicePromptUrl: null } }); j = await r.json();
  v('B6 retirer les accroches = champs supprimés (vidéo + vocale + question + durée)', !('videoPromptUrl' in doc()) && !('voicePromptUrl' in doc()) && !('voicePromptQuestion' in doc()) && !('voicePromptDuration' in doc()) && j.profil.videoPromptUrl === null);
  const avant = ecritures.length;
  r = await patch({ t: jeton(EMAIL, 'spordate'), profil: { bio: 'x' } });
  v('B7 jeton d\'une autre audience refusé (401), rien écrit', r.status === 401 && ecritures.length === avant);
  r = await patch({ t: jeton(EMAIL, 'spordate-profile', Math.floor(Date.now() / 1000) - 5), profil: { bio: 'x' } });
  v('B8 jeton expiré refusé (401)', r.status === 401 && ecritures.length === avant);
  r = await patch({ t: jeton('inconnu@banc.invalid'), profil: { bio: 'x' } }); j = await r.json();
  v('B9 e-mail non lié : « non lié », aucun profil créé, rien écrit', j.lie === false && j.motif === 'non_lie' && ecritures.length === avant);
  donnees.delete(`users/${UID}`);
  r = await patch({ t: jeton(EMAIL), profil: { bio: 'x' } }); j = await r.json();
  v('B10 liaison sans profil : jamais créé par le pont', j.motif === 'introuvable' && !donnees.has(`users/${UID}`));

  // B11-B13 — 252 (17:03) : l'ordre des photos choisi dans l'espace s'applique aussi à l'ordre des blocs
  reinitialiser();
  donnees.set(`users/${UID}`, { ...doc(), profileBlocksOrder: [{ type: 'photo', id: P[0] }, { type: 'audio', id: 'audio' }, { type: 'photo', id: P[1] }, { type: 'video', id: 'video' }, { type: 'photo', id: P[2] }] });
  r = await patch({ t: jeton(EMAIL), profil: { photos: [P[2], P[0], P[1]] } });
  v('B11 photos réordonnées : l\'ordre des blocs suit, vocale et vidéo gardent leur place',
    r.status === 200 && JSON.stringify(doc().profileBlocksOrder) === JSON.stringify([{ type: 'photo', id: P[2] }, { type: 'audio', id: 'audio' }, { type: 'photo', id: P[0] }, { type: 'video', id: 'video' }, { type: 'photo', id: P[1] }]) && doc().photoURL === P[2], doc().profileBlocksOrder);
  r = await patch({ t: jeton(EMAIL), profil: { bio: 'sans photos' } });
  v('B12 sans photos dans la demande : l\'ordre des blocs n\'est pas touché', doc().profileBlocksOrder.length === 5);
  r = await patch({ t: jeton(EMAIL), profil: { profileBlocksOrder: [{ type: 'video', id: 'video' }] } });
  v('B13 l\'ordre des blocs ne s\'écrit jamais depuis le navigateur', doc().profileBlocksOrder.length === 5 && doc().profileBlocksOrder[1].type === 'audio');
  reinitialiser();
  r = await patch({ t: jeton(EMAIL), profil: { photos: [P[1], P[0], P[2]] } });
  v('B14 profil sans ordre des blocs : aucun ordre créé (ordre historique gardé)', !('profileBlocksOrder' in doc()));

  // C — ajout de média réel
  reinitialiser();
  r = await media(jeton(EMAIL), 'photo', JPEG, 'moi.jpg'); j = await r.json();
  v('C1 photo ajoutée à la fin, dans le dossier du membre', r.status === 200 && doc().photos.length === 4 && stockage[0]?.chemin.startsWith(`users/${UID}/profile/`) && stockage[0]?.type === 'image/jpeg', j);
  v('C2 photoURL inchangée (la première reste la première)', doc().photoURL === P[0] && j.profil.photos.length === 4);
  r = await media(jeton(EMAIL), 'photo', JPEG); // 5e
  r = await media(jeton(EMAIL), 'photo', JPEG);
  v('C3 au-delà de 5 photos : refusé (409), rien rangé en plus', r.status === 409 && stockage.length === 2 && doc().photos.length === 5);
  r = await media(jeton(EMAIL), 'video', MP4, 'accroche.mp4'); j = await r.json();
  v('C4 vidéo d\'accroche : rangée comme l\'application, champ mis à jour', r.status === 200 && /\/profile\/video-prompt-\d+\.mp4$/.test(stockage[2]?.chemin || '') && j.profil.videoPromptUrl === doc().videoPromptUrl && doc().videoPromptUrl.includes('video-prompt-'));
  const n = stockage.length;
  r = await media(jeton(EMAIL), 'photo', HTML, 'x.png');
  v('C5 faux fichier image (HTML) refusé (415), rien rangé', r.status === 415 && stockage.length === n);
  r = await media(null, 'photo', JPEG);
  v('C6 sans jeton : 401, rien rangé', r.status === 401 && stockage.length === n);
  r = await media(jeton(EMAIL, 'spordate'), 'photo', JPEG);
  v('C7 jeton d\'accès (autre audience) : 401', r.status === 401 && stockage.length === n);
  r = await media(jeton('inconnu@banc.invalid'), 'photo', JPEG); j = await r.json();
  v('C8 non lié : rien rangé', j.motif === 'non_lie' && stockage.length === n);
  r = await media(jeton(EMAIL), 'video', new Uint8Array(VIDEO_MAX_RELAIS + 1));
  v('C9 vidéo trop lourde : 413', r.status === 413 && stockage.length === n);
  r = await media(jeton(EMAIL), 'autre', JPEG);
  v('C10 type inconnu : 400', r.status === 400);
  // C12-C16 — revue : la mémoire ne peut pas être saturée par un inconnu
  let e = fluxEspion(200 * 1024 * 1024);
  r = await mediaBrut('video', e.flux, { 'content-type': 'multipart/form-data; boundary=x', 'content-length': '1000' });
  v('C12 sans jeton : 401 AVANT de lire le corps (0 octet lu)', r.status === 401 && e.etat.lus <= 1024 * 1024 && stockage.length === n, e.etat);
  e = fluxEspion(1000);
  r = await mediaBrut('photo', e.flux, { authorization: `Bearer ${jeton(EMAIL)}`, 'content-type': 'multipart/form-data; boundary=x' });
  v('C13 Content-Length absent : 411, corps non lu', r.status === 411 && e.etat.lus <= 1000 && stockage.length === n);
  e = fluxEspion(1000);
  r = await mediaBrut('photo', e.flux, { authorization: `Bearer ${jeton(EMAIL)}`, 'content-type': 'multipart/form-data; boundary=x', 'content-length': 'abc' });
  v('C14 Content-Length invalide : 411', r.status === 411 && stockage.length === n);
  e = fluxEspion(1000);
  r = await mediaBrut('photo', e.flux, { authorization: `Bearer ${jeton(EMAIL)}`, 'content-type': 'multipart/form-data; boundary=x', 'content-length': String(200 * 1024 * 1024) });
  v('C15 Content-Length annoncé trop grand : 413 sans lire le corps', r.status === 413 && stockage.length === n);
  e = fluxEspion(200 * 1024 * 1024);
  r = await mediaBrut('photo', e.flux, { authorization: `Bearer ${jeton(EMAIL)}`, 'content-type': 'multipart/form-data; boundary=x', 'content-length': '1000' });
  v('C16 annonce mensongère (1000) + flux de 200 Mo : 413, lecture coupée près de la limite', r.status === 413 && e.etat.lus < 8 * 1024 * 1024 && stockage.length === n, e.etat);
  v('C11 AUCUNE PERTE après les ajouts', doc().credits === 40 && doc().profileExtras.height === 180 && doc().profilePrompts.length === 1 && doc().voicePromptDuration === 12);

  // D — lecture : catalogue des phrases (public), jamais un champ interne
  reinitialiser();
  r = await LIRE(new NextRequest('http://banc/api/bridge/unified-profile', { method: 'POST', body: JSON.stringify({ t: jeton(EMAIL) }), headers: { 'content-type': 'application/json' } }));
  j = await r.json();
  v('D1 lecture : profil + phrases + accroches + catalogue des questions', j.lie && j.profil.profilePrompts.length === 1 && !!j.profil.videoPromptUrl && j.profil.voicePromptDuration === 12 && Array.isArray(j.catalogue) && j.catalogue.length >= 10 && j.catalogue.every((c: any) => Object.keys(c).sort().join() === 'id,placeholder,text'));
  v('D2 lecture : aucun champ interne (crédits, rôle, infos perso, genre, préférences, uid)', !/credits|"role"|profileExtras|religion|matchingPreferences|"gender"/.test(JSON.stringify(j)) && !JSON.stringify(j).includes(UID));

  console.log(`\n${ok} PASS · ${ko} FAIL`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
