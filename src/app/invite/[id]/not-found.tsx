'use client';

import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';

/**
 * 218 — Invitation introuvable (maquette re-5) : même cadre que la connexion, en FR/EN/DE.
 * Remplace la page 404 anglaise par défaut de Next.js pour /invite/[id] seulement
 * (la page appelle déjà notFound() quand l'invitation n'existe pas ou n'est plus publique).
 */
export default function InvitationIntrouvable() {
  const { t } = useLanguage();
  return (
    <div className="d218 flex items-center justify-center min-h-screen p-4">
      <div className="d218-carte w-full max-w-sm p-7 text-center space-y-4">
        <p className="d218-sur">Rencontre</p>
        <h1 className="d218-titre !text-[34px]">{t('d218_invitation_introuvable')}</h1>
        <p className="d218-sous">{t('d218_invitation_introuvable_texte')}</p>
        <div className="flex flex-col gap-3 pt-2">
          <Link href="/activities" className="d218-pilule w-full">{t('d218_voir_activites')}</Link>
          <Link href="/" className="d218-pilule-2 w-full">{t('d218_retour_accueil')}</Link>
        </div>
      </div>
    </div>
  );
}
