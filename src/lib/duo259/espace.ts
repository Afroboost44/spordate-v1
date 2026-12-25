/**
 * 259 — « Réserver pour deux » : l'accès de Rencontre à l'espace membre d'Afroboost.
 *
 * Rencontre est servie SUR afroboost.com (/rencontre) : la session d'espace du membre (jeton signé,
 * obtenu par le code e-mail) est donc lisible ici, sous la même clé que le site
 * (`afroboost_espace_token`, utils/espaceSession.js d'Afroboost). Le serveur d'Afroboost la vérifie
 * (`/api/duo259/*`) et en tire le coach du membre : le navigateur ne choisit jamais le coach.
 *
 * Décision du coach (22/12, 19:45) : dans l'espace membre, Rencontre ne montre que les activités de
 * SON coach. Sans session d'espace (page publique), rien ne change.
 */
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { origineAfroboost } from '@/lib/design218/navigation';

export const CLE_ESPACE = 'afroboost_espace_token';

export interface SessionEspace { token: string; code: string; slug: string }

export interface Lieu259 {
  nom: string;
  adresse: string;
  ville: string;
  gps: { google: string; apple: string } | null;
}
export interface Cours259 {
  course_id: string;
  offer_id: string;
  nom: string;
  duree: string;
  lieu: Lieu259;
  dates: { occ: string; libelle: string }[];
  prix_place: number;
  devise: string;
  moyens: { carte: boolean; twint: boolean; mobile_money: boolean };
  /** 335 — médias de l'offre liée, s'ils sont renvoyés (pas encore : partie serveur en pause). Lus par media335. */
  thumbnail?: unknown;
  images?: unknown;
  videoUrl?: unknown;
}
export interface Catalogue259 {
  membre: { prenom: string };
  cours: Cours259[];
  lieux: (Lieu259 & { horaires: string; course_ids: string[] })[];
}

/** PURE — la session si elle est exploitable (même règle que le site), sinon null. */
export function lireSessionDepuis(brut: string | null, maintenant: Date = new Date()): SessionEspace | null {
  if (!brut) return null;
  try {
    const j = JSON.parse(brut);
    if (!j || typeof j.token !== 'string' || !j.token) return null;
    if (j.expires_at && new Date(j.expires_at) <= maintenant) return null;
    return { token: j.token, code: String(j.code || ''), slug: String(j.slug || '') };
  } catch {
    return null;
  }
}

export function lireSessionEspace(): SessionEspace | null {
  if (typeof window === 'undefined') return null;
  try {
    return lireSessionDepuis(window.localStorage.getItem(CLE_ESPACE));
  } catch {
    return null;
  }
}

/** Le mode « espace membre » : Rencontre intégrée à Afroboost ET une session d'espace vivante. */
export function enEspaceMembre(): boolean {
  return EN_MODE_INTEGRE && lireSessionEspace() !== null;
}

/**
 * L'adresse de l'API d'AFROBOOST. En mode intégré, une ADRESSE ABSOLUE (l'origine de la page) : un
 * `fetch('/api/…')` relatif serait préfixé par /rencontre (ApiBasePathPatch) et partirait vers les routes
 * de Rencontre au lieu de celles du site (constaté au banc : 404 sur /rencontre/api/duo259/cours).
 */
export function urlApi(chemin: string, integre: boolean = EN_MODE_INTEGRE,
  origineFenetre: string = typeof window !== 'undefined' ? window.location.origin : ''): string {
  const base = integre ? origineFenetre : origineAfroboost(false, process.env.NEXT_PUBLIC_AFROBOOST_ORIGIN);
  return `${base}/api/duo259${chemin}`;
}
const api = (chemin: string) => urlApi(chemin);

export class Erreur259 extends Error {
  constructor(public statut: number, message: string) { super(message); }
}

async function appeler<T>(chemin: string, corps: Record<string, unknown>): Promise<{ statut: number; corps: T }> {
  const s = lireSessionEspace();
  if (!s) throw new Erreur259(403, 'session');
  const r = await fetch(api(chemin), {
    method: 'POST',
    // 339 — lecture EN DIRECT des offres : jamais de cache navigateur (un POST n'est de toute façon
    // ni mis en cache par le navigateur, ni par les service workers, ni par Cloudflare).
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Espace-Token': s.token },
    body: JSON.stringify({ ...corps, code: s.code, slug: s.slug }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Erreur259(r.status, (j && (j as { detail?: string }).detail) || '');
  return { statut: r.status, corps: j as T };
}

export async function chargerCatalogue(): Promise<Catalogue259> {
  return (await appeler<Catalogue259>('/cours', {})).corps;
}

/**
 * 271 — les routes « Réserver pour deux » (/api/duo259/*) répondent-elles ? Tant qu'elles ne sont pas branchées sur le
 * site (404), Rencontre garde le comportement d'avant : aucun bouton ne mène à /reserver ni à /lieux. Une seule lecture.
 */
export async function duoDisponible(charger: () => Promise<unknown> = chargerCatalogue): Promise<boolean> {
  try { await charger(); return true; } catch { return false; }
}

export type Methode259 = 'carte' | 'twint' | 'mobile_money';

export async function ouvrirPaiement(p: {
  course_id: string; occ: string; methode: Methode259; avec_invitee: boolean; prenom_invitee?: string;
}): Promise<{ achat_id: string; payment_url: string; total: number; places: number }> {
  return (await appeler<{ achat_id: string; payment_url: string; total: number; places: number }>('/paiement', p)).corps;
}

export interface Confirmation259 {
  statut: string;
  places: number;
  libelle: string;
  lieu: Lieu259;
  invitation: null | { prenom: string; statut: string; lien: string; texte_whatsapp: string };
}

/** null tant que le paiement n'est pas confirmé chez le prestataire (202). */
export async function confirmerAchat(achat_id: string): Promise<Confirmation259 | null> {
  const r = await appeler<Confirmation259>('/confirmer', { achat_id });
  return r.statut === 202 ? null : r.corps;
}

/** PURE — Plans sur iPhone, Google Maps ailleurs. */
export function lienGps(gps: Lieu259['gps'], ua?: string): string {
  if (!gps) return '';
  const agent = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return (/iPad|iPhone|iPod/.test(agent) ? gps.apple : gps.google) || gps.google || '';
}

/** PURE — « 50 CHF » ; « 27.50 CHF ». */
export function montant(v: number, devise = 'CHF'): string {
  const n = Math.round(v * 100) / 100;
  return `${Number.isInteger(n) ? n : n.toFixed(2)} ${devise}`;
}

/** PURE — le lien WhatsApp du message d'invitation (aucun numéro : le membre choisit le contact). */
export function lienWhatsapp(texte: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texte)}`;
}
