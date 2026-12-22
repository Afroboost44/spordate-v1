"use client";
/**
 * 252 — Quand « Mon profil » vit dans l'espace membre (mode intégré, espace connu), la page profil de
 * Rencontre (MON profil) renvoie vers lui. ALLUMÉ par défaut depuis la décision du coach (22/12), une
 * fois « Infos Rencontre » (/profile/infos) disponible ; NEXT_PUBLIC_PROFIL_DANS_ESPACE=0 l'éteint.
 * Le profil des AUTRES (/profile/[uid]) et « Infos Rencontre » ne sont pas concernés. Espace inconnu
 * (Rencontre ouverte hors de l'espace) : la page profil complète de Rencontre reste.
 */
import { useEffect, useState } from 'react';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { adresseMonProfil, lireAdresseRetour, profilDansEspaceActif } from '@/lib/bridge/retourOrigine';
import { SquelettePage218 } from '@/components/design218/Squelette218';

export const PROFIL_DANS_ESPACE = profilDansEspaceActif(EN_MODE_INTEGRE, process.env.NEXT_PUBLIC_PROFIL_DANS_ESPACE);

/** null = afficher la page profil de Rencontre ; sinon le squelette pendant le départ vers l'espace. */
export function useRedirectionProfilEspace(actif = true): boolean {
  const [depart, setDepart] = useState(false);
  useEffect(() => {
    if (!actif || !PROFIL_DANS_ESPACE) return;
    const cible = adresseMonProfil(lireAdresseRetour());
    if (!cible) return;
    setDepart(true);
    window.location.replace(cible);
  }, [actif]);
  return depart;
}

export function DepartVersEspace() {
  return <SquelettePage218 />;
}
