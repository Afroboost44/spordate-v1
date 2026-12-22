"use client";
/**
 * 252 — Quand « Mon profil » vit dans l'espace membre (drapeau allumé, mode intégré, espace connu),
 * la page profil de Rencontre (MON profil) renvoie vers lui. Le profil des AUTRES (/profile/[uid])
 * n'est pas concerné. Drapeau éteint ou espace inconnu : rien ne change.
 */
import { useEffect, useState } from 'react';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { adresseMonProfil, lireAdresseRetour, profilDansEspaceActif } from '@/lib/bridge/retourOrigine';
import { SquelettePage218 } from '@/components/design218/Squelette218';

export const PROFIL_DANS_ESPACE = profilDansEspaceActif(EN_MODE_INTEGRE, process.env.NEXT_PUBLIC_PROFIL_DANS_ESPACE);

/** null = afficher la page profil de Rencontre ; sinon le squelette pendant le départ vers l'espace. */
export function useRedirectionProfilEspace(): boolean {
  const [depart, setDepart] = useState(false);
  useEffect(() => {
    if (!PROFIL_DANS_ESPACE) return;
    const cible = adresseMonProfil(lireAdresseRetour());
    if (!cible) return;
    setDepart(true);
    window.location.replace(cible);
  }, []);
  return depart;
}

export function DepartVersEspace() {
  return <SquelettePage218 />;
}
