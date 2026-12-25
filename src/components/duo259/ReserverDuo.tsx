'use client';

/**
 * 259 — « Réserver un cours » pour soi, ou pour deux (maquettes R2 à R5, validées par le coach le 22/12).
 *
 *   R2  1 Cours      : les cours de SON coach (le serveur le décide), dates, lieu, adresse
 *   R3  2 Invité(e)  : Seul(e) / Avec <match> / Avec quelqu'un qui n'est pas inscrit (+ prénom)
 *   R4  3 Paiement   : Moi + invitée, total = prix de l'offre × places (relu par le serveur),
 *                      carte, TWINT ou Mobile Money — jamais l'abonnement (décision du coach)
 *   R5  C'est réservé : place de l'invitée en attente de son inscription, lien WhatsApp / copier, GPS
 *
 * Rien n'est réservé avant la confirmation du paiement CHEZ LE PRESTATAIRE (`/api/duo259/confirmer`).
 * Couleur d'accent : la variable de Rencontre (`--sv-violet`). Icônes SVG au trait.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import {
  Catalogue259, Confirmation259, Cours259, Erreur259, Methode259, chargerCatalogue, confirmerAchat,
  enEspaceMembre, lienGps, lienWhatsapp, montant, ouvrirPaiement,
} from '@/lib/duo259/espace';
import { origineAfroboost } from '@/lib/design218/navigation';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';

type Avec = 'seul' | 'match' | 'invite';

export function IconeLieu259() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}
export function IconeGps259() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8-8-2z" /></svg>
  );
}
function IconeCarte() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></svg>
  );
}
function IconeOk() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
  );
}
function IconeLien() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  );
}
function IconeMessage() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1.4-4A8 8 0 1 1 8 18.6L4 20z" /></svg>
  );
}

export function CarteLieu259({ titre, lieu }: { titre?: string; lieu: Cours259['lieu'] }) {
  return (
    <div className="flex gap-2.5 items-start">
      <span className="mt-0.5 text-[color:var(--sv-violet)]"><IconeLieu259 /></span>
      <div className="flex-1 min-w-0">
        {titre ? <div className="text-[15px] font-semibold">{titre}</div> : null}
        <div className="text-sm font-semibold">{lieu.nom}</div>
        {(lieu.adresse || lieu.ville) && (
          <div className="text-xs leading-relaxed text-[color:var(--sv-gris)]">
            {lieu.adresse}{lieu.adresse && lieu.ville ? <br /> : null}{lieu.ville}
          </div>
        )}
      </div>
    </div>
  );
}

export function BoutonGps259({ gps, testid, pleine }: { gps: Cours259['lieu']['gps']; testid?: string; pleine?: boolean }) {
  const { t } = useLanguage();
  const href = lienGps(gps);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" data-testid={testid || 'r259-gps'}
      className={pleine /* R5 : bouton pleine largeur, 44 px */
        ? 'flex items-center justify-center gap-2 h-11 rounded-full border border-[color:var(--sv-violet)] text-[13px] text-[color:var(--sv-papier)] no-underline'
        : 'r259-cible inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-[color:var(--sv-violet)] text-[13px] text-[color:var(--sv-papier)] no-underline self-start'}>
      <IconeGps259 />{t('r259_gps')}
    </a>
  );
}

function Etapes({ n }: { n: 1 | 2 | 3 }) {
  const { t } = useLanguage();
  const items: [number, string][] = [[1, t('r259_etape_cours')], [2, t('r259_etape_invite')], [3, t('r259_etape_paiement')]];
  return (
    <div className="flex items-center gap-2 px-[18px] pt-1 pb-3.5" data-testid="r259-etapes" role="group" aria-label={`${n} / 3`}>
      {items.map(([i, nom]) => (
        <div key={i} className={`flex items-center gap-1.5 ${i < 3 ? 'flex-1' : ''}`}>
          <span className={`w-6 h-6 rounded-full text-xs leading-6 text-center ${i <= n
            ? 'bg-[color:var(--sv-violet)] text-white' : 'border border-[color:var(--sv-trait)] text-[color:var(--sv-gris)]'}`}>{i}</span>
          <span className={`text-xs ${i === n ? 'text-[color:var(--sv-papier)]' : 'text-[color:var(--sv-gris)]'}`}>{nom}</span>
          {i < 3 && <span className="flex-1 h-px ml-1 bg-[color:var(--sv-trait)]" />}
        </div>
      ))}
    </div>
  );
}

const CARTE = 'bg-[color:var(--sv-carte)] border border-[color:var(--sv-carte-2)] rounded-2xl p-3.5';
const BOUTON = 'w-full h-[50px] rounded-full bg-[color:var(--sv-papier)] text-[color:var(--sv-encre)] text-[15px] font-semibold disabled:opacity-50';

export default function ReserverDuo() {
  const { t } = useLanguage();
  // `t` change d'identité à chaque rendu : jamais en dépendance d'un effet (sinon boucle d'appels API).
  const tRef = useRef(t);
  tRef.current = t;
  const params = useSearchParams();
  const achatRetour = params.get('achat') || '';
  const annule = params.get('annule') === '1';
  const prenomMatch = (params.get('avec') || '').slice(0, 40);
  const coursParam = params.get('cours') || '';
  // 339 — « Réserver pour deux » d'une carte d'Activités : le cours et sa 1re date sont déjà choisis -> étape 2,
  // « Avec quelqu'un » déjà coché (jamais « Seul(e) ») ; « Retour » ramène au choix de la date.
  const pourDeux = params.get('pour') === 'deux';
  const filtreCours = useMemo(() => coursParam.split(',').filter(Boolean), [coursParam]);

  const [etat, setEtat] = useState<'chargement' | 'hors_espace' | 'vide' | 'erreur' | 'assistant' | 'attente' | 'reserve'>('chargement');
  const [catalogue, setCatalogue] = useState<Catalogue259 | null>(null);
  const [etape, setEtape] = useState<1 | 2 | 3>(1);
  const [coursId, setCoursId] = useState('');
  const [occ, setOcc] = useState('');
  const [avec, setAvec] = useState<Avec>(prenomMatch ? 'match' : pourDeux ? 'invite' : 'seul');
  const [prenom, setPrenom] = useState('');
  const [methode, setMethode] = useState<Methode259>('carte');
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation259 | null>(null);
  const [copie, setCopie] = useState(false);

  // Retour du paiement : la place n'existe qu'après la confirmation du prestataire (quelques essais).
  const attendreConfirmation = useCallback(async (achat: string) => {
    setEtat('attente');
    for (let i = 0; i < 8; i++) {
      try {
        const c = await confirmerAchat(achat);
        if (c) { setConfirmation(c); setEtat('reserve'); return; }
      } catch (e) {
        setMessage(e instanceof Erreur259 && e.message ? e.message : tRef.current('r259_erreur'));
        setEtat('erreur');
        return;
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
    setMessage(tRef.current('r259_attente_paiement'));
    setEtat('erreur');
  }, []);

  useEffect(() => {
    if (!enEspaceMembre()) { setEtat('hors_espace'); return; }
    if (achatRetour && !annule) { void attendreConfirmation(achatRetour); return; }
    let vivant = true;
    chargerCatalogue().then((c) => {
      if (!vivant) return;
      const cours = filtreCours.length ? c.cours.filter((x) => filtreCours.includes(x.course_id)) : c.cours;
      setCatalogue({ ...c, cours });
      if (!cours.length) { setEtat('vide'); return; }
      setCoursId(cours[0].course_id);
      setOcc(cours[0].dates[0]?.occ || '');
      if (pourDeux && filtreCours.length === 1 && cours[0].dates[0]) setEtape(2);
      setEtat('assistant');
    }).catch((e) => {
      if (!vivant) return;
      setEtat(e instanceof Erreur259 && e.statut === 403 ? 'hors_espace' : 'erreur');
      setMessage(tRef.current('r259_erreur'));
    });
    return () => { vivant = false; };
  }, [achatRetour, annule, attendreConfirmation, filtreCours, pourDeux]);

  const cours = catalogue?.cours.find((c) => c.course_id === coursId) || null;
  const places = avec === 'seul' ? 1 : 2;
  const nomInvitee = avec === 'match' ? prenomMatch : prenom.trim();
  const moyens = cours?.moyens || { carte: false, twint: false, mobile_money: false };
  const libelleDate = cours?.dates.find((d) => d.occ === occ)?.libelle || '';

  const moyensCle = `${moyens.carte ? 1 : 0}${moyens.twint ? 1 : 0}${moyens.mobile_money ? 1 : 0}`;
  useEffect(() => {
    const ordre: Methode259[] = ['carte', 'twint', 'mobile_money'];
    const ouverts = ordre.filter((_, i) => moyensCle[i] === '1');
    if (ouverts.length && !ouverts.includes(methode)) setMethode(ouverts[0]);
  }, [moyensCle, methode]);

  const payer = async () => {
    if (!cours || envoi) return;
    setEnvoi(true);
    setMessage('');
    try {
      const r = await ouvrirPaiement({ course_id: cours.course_id, occ, methode, avec_invitee: places === 2,
        prenom_invitee: places === 2 ? nomInvitee : '' });
      window.location.href = r.payment_url;
    } catch (e) {
      setMessage(e instanceof Erreur259 && e.message ? e.message : t('r259_erreur'));
      setEnvoi(false);
    }
  };

  const copier = async (lien: string) => {
    try { await navigator.clipboard.writeText(lien); setCopie(true); } catch { setCopie(false); }
  };

  const cadre = 'mx-auto w-full max-w-[760px] flex flex-col min-h-[calc(100dvh-var(--d218-entete-h)-var(--d218-barre-h))]';

  if (etat === 'chargement' || etat === 'attente') {
    return (
      <div className={`d218 ${cadre} px-[18px] pt-6`} data-testid={etat === 'attente' ? 'r259-attente' : 'r259-chargement'}>
        <p className="text-sm text-[color:var(--sv-gris)]" role="status">{etat === 'attente' ? t('r259_attente_paiement') : t('r259_chargement')}</p>
      </div>
    );
  }
  if (etat === 'hors_espace' || etat === 'vide' || etat === 'erreur') {
    return (
      <div className={`d218 ${cadre} px-[18px] pt-6 gap-4`} data-testid={`r259-${etat}`}>
        <p className="text-sm text-[color:var(--sv-papier)]">
          {etat === 'hors_espace' ? t('r259_ouvre_espace') : etat === 'vide' ? t('r259_aucun_cours') : message}
        </p>
        {etat === 'hors_espace' && (
          <a href={`${origineAfroboost(EN_MODE_INTEGRE, process.env.NEXT_PUBLIC_AFROBOOST_ORIGIN)}/`} className={`${BOUTON} inline-flex items-center justify-center no-underline`}>
            {t('r259_ouvrir_espace')}
          </a>
        )}
      </div>
    );
  }

  if (etat === 'reserve' && confirmation) {
    const inv = confirmation.invitation;
    return (
      <div className={`d218 ${cadre} px-[18px] pt-1.5 pb-4 gap-3.5`} data-testid="r259-reserve">
        <div className="flex flex-col items-center gap-2.5 py-2.5">
          <span className="w-14 h-14 rounded-full bg-[color:var(--sv-violet)] text-white flex items-center justify-center"><IconeOk /></span>
          <h1 className="d218-titre !text-[26px]">{t('r259_reserve')}</h1>
          <div className="text-[13px] text-[color:var(--sv-gris)]">
            {confirmation.places === 2 ? t('r259_places_date', { n: 2, date: confirmation.libelle }) : t('r259_une_place_date', { date: confirmation.libelle })}
          </div>
          {inv && (
            <div className="text-xs bg-[color:var(--sv-carte)] border border-[color:var(--sv-carte-2)] rounded-2xl px-3 py-1.5" data-testid="r259-statut-invitee">
              {t('r259_place_en_attente', { name: inv.prenom })}
            </div>
          )}
        </div>
        {inv && (
          <div className={`${CARTE} !p-4 flex flex-col gap-3`}>
            <div className="text-sm font-semibold">{t('r259_envoie_invitation', { name: inv.prenom })}</div>
            <p className="m-0 text-xs leading-relaxed text-[color:var(--sv-gris)]">{t('r259_aide_lien', { name: inv.prenom })}</p>
            <a href={lienWhatsapp(t('r259_invitation_texte', { guest: inv.prenom, date: confirmation.libelle,
              lieu: confirmation.lieu.nom ? ` — ${confirmation.lieu.nom}` : '', lien: inv.lien }))}
              target="_blank" rel="noopener noreferrer" data-testid="r259-whatsapp"
              className="h-12 rounded-full bg-[color:var(--sv-papier)] text-[color:var(--sv-encre)] text-sm font-semibold inline-flex items-center justify-center gap-2 no-underline">
              <IconeMessage />{t('r259_whatsapp')}
            </a>
            <button type="button" onClick={() => void copier(inv.lien)} data-testid="r259-copier"
              className="h-11 rounded-full border border-[color:var(--sv-trait)] text-[13px] inline-flex items-center justify-center gap-2">
              <IconeLien />{copie ? t('r259_copie') : t('r259_copier')}
            </button>
          </div>
        )}
        <div className={`${CARTE} !p-4 flex flex-col gap-3`}>
          <CarteLieu259 lieu={confirmation.lieu} />
          <BoutonGps259 gps={confirmation.lieu.gps} pleine />
        </div>
      </div>
    );
  }

  // ── L'assistant (R2 → R4) ──
  const peutSuivre = etape === 1 ? Boolean(cours && occ) : etape === 2 ? (avec !== 'invite' || prenom.trim().length > 0) : true;
  return (
    <div className={`d218 ${cadre} pb-2`} data-testid={`r259-etape-${etape}`}>
      <Etapes n={etape} />
      <div className="flex-1 px-[18px] flex flex-col gap-2.5">
        {etape === 1 && (
          <>
            <div className="text-[13px] text-[color:var(--sv-gris)]">{t('r259_choisis_cours')}</div>
            {catalogue!.cours.flatMap((c) => c.dates.map((d) => {
              const choisi = c.course_id === coursId && d.occ === occ;
              return (
                <label key={c.course_id + d.occ} data-testid="r259-choix-cours"
                  className={`${CARTE} flex flex-col gap-2.5 cursor-pointer ${choisi ? '!border-[color:var(--sv-violet)]' : ''}`}>
                  <span className="flex items-center gap-2.5">
                    <input type="radio" name="r259-cours" checked={choisi} onChange={() => { setCoursId(c.course_id); setOcc(d.occ); }}
                      className="w-[18px] h-[18px] accent-[color:var(--sv-violet)]" />
                    <span className="flex-1">
                      <span className="block text-[15px] font-semibold">{d.libelle}</span>
                      <span className="text-xs text-[color:var(--sv-gris)]">{c.duree ? `${c.nom} · ${c.duree}` : c.nom}</span>
                    </span>
                  </span>
                  <CarteLieu259 lieu={c.lieu} />
                </label>
              );
            }))}
          </>
        )}
        {etape === 2 && (
          <>
            <div className="text-[13px] text-[color:var(--sv-gris)]">{t('r259_avec_qui')}</div>
            <label className={`${CARTE} flex items-center gap-3 cursor-pointer ${avec === 'seul' ? '!border-[color:var(--sv-violet)]' : ''}`}>
              <input type="radio" name="r259-avec" checked={avec === 'seul'} onChange={() => setAvec('seul')} data-testid="r259-seul"
                className="w-[18px] h-[18px] accent-[color:var(--sv-violet)]" />
              <span className="flex-1 text-sm">{t('r259_seul')}<span className="block text-xs text-[color:var(--sv-gris)]">{t('r259_une_place')}</span></span>
            </label>
            {prenomMatch && (
              <label className={`${CARTE} flex items-center gap-3 cursor-pointer ${avec === 'match' ? '!border-[color:var(--sv-violet)]' : ''}`}>
                <input type="radio" name="r259-avec" checked={avec === 'match'} onChange={() => setAvec('match')} data-testid="r259-match"
                  className="w-[18px] h-[18px] accent-[color:var(--sv-violet)]" />
                <span className="w-9 h-9 rounded-full bg-[color:var(--sv-carte-2)] flex items-center justify-center text-[13px]">{prenomMatch.charAt(0)}</span>
                <span className="flex-1 text-sm">{t('r259_avec_match', { name: prenomMatch })}
                  <span className="block text-xs text-[color:var(--sv-gris)]">{t('r259_membre_deux_places')}</span></span>
              </label>
            )}
            <div className={`${CARTE} ${avec === 'invite' ? '!border-[color:var(--sv-violet)]' : ''}`}>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="radio" name="r259-avec" checked={avec === 'invite'} onChange={() => setAvec('invite')} data-testid="r259-invite"
                  className="w-[18px] h-[18px] accent-[color:var(--sv-violet)]" />
                <span className="flex-1 text-sm">{t('r259_non_inscrit')}<span className="block text-xs text-[color:var(--sv-gris)]">{t('r259_tu_payes_deux')}</span></span>
              </label>
              {avec === 'invite' && (
                <>
                  <label htmlFor="r259-prenom" className="block text-xs text-[color:var(--sv-gris)] mt-3 mb-1.5">{t('r259_prenom_invite')}</label>
                  <input id="r259-prenom" data-testid="r259-prenom" value={prenom} maxLength={40} autoComplete="off"
                    onChange={(e) => setPrenom(e.target.value)}
                    className="w-full h-11 rounded-xl border border-[color:var(--sv-trait)] bg-[color:var(--sv-encre)] text-[color:var(--sv-papier)] px-3.5 text-base" />
                  <p className="mt-2 mb-0 text-[11px] text-[color:var(--sv-gris)]">{t('r259_aide_invite')}</p>
                </>
              )}
            </div>
          </>
        )}
        {etape === 3 && cours && (
          <>
            <div className={`${CARTE} !p-4 flex flex-col gap-3`} data-testid="r259-recap">
              <div className="text-[15px] font-semibold">{libelleDate}</div>
              <CarteLieu259 lieu={cours.lieu} />
              <div className="border-t border-[color:var(--sv-carte-2)] pt-3 flex flex-col gap-1.5 text-sm">
                <div className="flex justify-between"><span>{t('r259_moi')}</span><span>{montant(cours.prix_place, cours.devise)}</span></div>
                {places === 2 && (
                  <div className="flex justify-between"><span>{t('r259_invitee', { name: nomInvitee })}</span><span>{montant(cours.prix_place, cours.devise)}</span></div>
                )}
                <div className="flex justify-between font-semibold text-base mt-1.5" data-testid="r259-total">
                  <span>{places === 2 ? t('r259_total_places', { n: 2 }) : t('r259_total_une')}</span>
                  <span>{montant(cours.prix_place * places, cours.devise)}</span>
                </div>
              </div>
            </div>
            <div className="text-[13px] text-[color:var(--sv-gris)]">{t('r259_payer_avec')}</div>
            <div className="flex gap-2.5" role="radiogroup">
              {(['carte', 'twint', 'mobile_money'] as Methode259[]).filter((m) => moyens[m]).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={methode === m} onClick={() => setMethode(m)} data-testid={`r259-methode-${m}`}
                  className={`flex-1 h-12 rounded-[14px] border text-sm inline-flex items-center justify-center gap-2 ${methode === m
                    ? 'border-[color:var(--sv-violet)] bg-[color:var(--sv-carte)]' : 'border-[color:var(--sv-trait)] bg-transparent'}`}>
                  {m === 'carte' && <IconeCarte />}{m === 'carte' ? t('r259_carte') : m === 'twint' ? 'TWINT' : 'Mobile Money'}
                </button>
              ))}
            </div>
            {message && <p role="alert" className="m-0 text-[13px] text-[color:var(--sv-papier)]" data-testid="r259-message">{message}</p>}
          </>
        )}
      </div>
      {/* R2 : « Suivant » reste visible au-dessus de la barre du bas, même avec une longue liste de cours. */}
      <div className="sticky bottom-[var(--d218-barre-h)] z-10 px-[18px] pt-3 pb-2 bg-[color:var(--sv-encre)]">
        {etape < 3 ? (
          <button type="button" className={BOUTON} disabled={!peutSuivre} data-testid="r259-suivant"
            onClick={() => setEtape((e) => (e === 1 ? 2 : 3))}>{t('r259_suivant')}</button>
        ) : (
          <button type="button" className={BOUTON} disabled={envoi || !cours || !Object.values(moyens).some(Boolean)} data-testid="r259-payer"
            onClick={() => void payer()}>{t('r259_payer', { montant: cours ? montant(cours.prix_place * places, cours.devise) : '' })}</button>
        )}
        {etape > 1 && (
          <button type="button" className="w-full mt-2 h-11 text-[13px] text-[color:var(--sv-gris)]" data-testid="r259-precedent"
            onClick={() => setEtape((e) => (e === 3 ? 2 : 1))}>{t('r259_retour')}</button>
        )}
      </div>
    </div>
  );
}
