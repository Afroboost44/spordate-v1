'use client';

/**
 * 273 lot 2 — Écran R8 « Fin des profils » (maquette validée par le coach le 23/12 à 07:56,
 * renommée SporDate à 08:04 ; /afroboost-qa/pilotage/maquettes/spordate-273/R8-Fin-des-profils).
 *
 * Il remplace la dernière carte grisée (boutons ✕ / ♥ fermés, aucune sortie) que l'audit 273
 * a désignée comme la cause du « on ne peut plus swiper ». Aucune action n'est rouverte sur un
 * profil déjà consommé : cet écran ne propose QUE des sorties.
 *
 * Règle « rien d'affiché qui ne marche pas » : les lignes de la maquette qui n'ont pas encore
 * de fonction derrière elles ne s'affichent pas —
 *   - 273 lot 4 : les pastilles vivent au-dessus (Pastilles273) ; « Élargir ma recherche »
 *     n'apparaît QUE si la pastille ou les préférences ont réellement retiré des profils ;
 *   - « Me prévenir des nouveaux profils » (aucune alerte n'existe).
 * Une ligne dont la fonction manque (pas de lien d'invitation, rien à revoir) est masquée.
 *
 * Couleurs : uniquement les jetons de la planche 218 (--sv-*). Icônes : SVG en ligne.
 * Animations : arrivée douce, halo et cœur qui bat (classes d273-*, globals.css), coupées
 * par « réduire les animations ».
 */

import type React from 'react';

export interface FinDesProfilsProps {
  t: (cle: string) => string;
  /** Lien vers les invitations de membres (page contacts). */
  onInviterMembres?: () => void;
  /** Partage du lien d'invitation personnel. Absent : la ligne n'est pas affichée. */
  onInviterAmi?: () => void;
  /** Activités / réservation (espace membre : ses cours ; sinon les activités). */
  onRejoindreActivite?: () => void;
  /** Ouvre la confirmation de « Revoir les profils passés ». Absent : ligne masquée. */
  onRevoir?: () => void;
  /** 273 lot 4 — « Élargir ma recherche ». Absent (aucun profil retiré par un filtre) : masquée. */
  onElargir?: () => void;
}

const ICONE = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

const ICONES: Record<string, React.ReactNode> = {
  membres: <svg {...ICONE}><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.5 3-6 6-6s6 2.5 6 6" /><path d="M18 8v6M15 11h6" /></svg>,
  ami: <svg {...ICONE}><path d="M4 12l16-8-6 16-2-7z" /></svg>,
  activite: <svg {...ICONE}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>,
  elargir: <svg {...ICONE}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2M11 8v6M8 11h6" /></svg>,
  revoir: <svg {...ICONE}><path d="M9 14l-5-5 5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>,
};

interface Ligne {
  id: string;
  titre: string;
  sous: string;
  icone: React.ReactNode;
  action: () => void;
  principale?: boolean;
}

export default function FinDesProfils273({ t, onInviterMembres, onInviterAmi, onRejoindreActivite, onRevoir, onElargir }: FinDesProfilsProps) {
  const lignes: Ligne[] = [];
  if (onInviterMembres) lignes.push({ id: 'membres', titre: t('d273_fin_membres'), sous: t('d273_fin_membres_sous'), icone: ICONES.membres, action: onInviterMembres, principale: true });
  if (onInviterAmi) lignes.push({ id: 'ami', titre: t('d273_fin_ami'), sous: t('d273_fin_ami_sous'), icone: ICONES.ami, action: onInviterAmi });
  if (onRejoindreActivite) lignes.push({ id: 'activite', titre: t('d273_fin_activite'), sous: t('d273_fin_activite_sous'), icone: ICONES.activite, action: onRejoindreActivite });
  if (onElargir) lignes.push({ id: 'elargir', titre: t('d273_fin_elargir'), sous: t('d273_fin_elargir_sous'), icone: ICONES.elargir, action: onElargir });
  if (onRevoir) lignes.push({ id: 'revoir', titre: t('d273_fin_revoir'), sous: t('d273_fin_revoir_sous'), icone: ICONES.revoir, action: onRevoir });

  return (
    <section
      className="d273-fin mx-auto w-full max-w-[520px] px-[18px] pt-3.5 pb-3 flex flex-col gap-2.5"
      data-testid="discovery-fin-des-profils"
      aria-labelledby="d273-fin-titre"
    >
      <div className="flex flex-col items-center text-center gap-1.5 mt-1.5 mb-1 d273-arrivee">
        <span className="d273-halo relative w-14 h-14 rounded-full border-2 border-[color:var(--sv-violet)] flex items-center justify-center text-[color:var(--sv-violet)]">
          <svg className="d273-coeur" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />
          </svg>
        </span>
        <h2 id="d273-fin-titre" className="font-[family-name:var(--sv-serif)] font-normal text-[24px] leading-[1.15] text-[color:var(--sv-papier)]">
          {t('d273_fin_titre_1')}<br />{t('d273_fin_titre_2')}
        </h2>
        <p className="text-[13px] leading-[1.45] text-[color:var(--sv-gris)] max-w-[354px]">{t('d273_fin_texte')}</p>
      </div>

      {lignes.map((l, i) => (
        <button
          key={l.id}
          type="button"
          onClick={l.action}
          data-testid={`discovery-fin-${l.id}`}
          style={{ animationDelay: `${80 + i * 60}ms` }}
          className={
            'd273-arrivee d273-ligne w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-left transition-transform active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--sv-lumiere)] ' +
            (l.principale
              ? 'bg-[color:var(--sv-papier)] text-[color:var(--sv-encre)]'
              : 'bg-[color:var(--sv-carte)] border border-[color:var(--sv-carte-2)] text-[color:var(--sv-papier)]')
          }
        >
          <span
            className={
              'd273-icone flex-none w-9 h-9 rounded-full flex items-center justify-center ' +
              (l.principale
                ? 'text-[color:var(--sv-encre)] bg-[rgb(10_10_11/0.07)]'
                : 'text-[color:var(--sv-violet)] bg-[color-mix(in_srgb,var(--sv-violet)_14%,transparent)]')
            }
          >
            {l.icone}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold">{l.titre}</span>
            <span className={'block text-xs ' + (l.principale ? 'text-[rgb(10_10_11/0.66)]' : 'text-[color:var(--sv-gris)]')}>{l.sous}</span>
          </span>
        </button>
      ))}
    </section>
  );
}
