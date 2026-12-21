"use client";

/**
 * 218 — LE MENU « ⋯ » DES PAGES RHABILLÉES (maquettes re-2, re-3).
 *
 * Range derrière une seule icône les pages secondaires qui existent déjà (préférences, aide,
 * réglages…). C'est le menu déroulant EXISTANT de l'application (ui/dropdown-menu, Radix :
 * clavier, Échap, focus gérés) ; rien n'est recréé.
 *
 * Où il s'affiche : dans l'en-tête, aux emplacements `[data-entete-points]`, comme sur les maquettes.
 * L'en-tête a deux variantes (téléphone / ordinateur, l'une cachée par CSS) : le menu est posé
 * dans chacune, une seule est visible. Sans en-tête (accueil visiteur), il reste dans la page.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Icone218 } from '@/components/design218/Icone218';
import type { ActionPoints } from '@/lib/design218/navigation';
import { useLanguage } from '@/context/LanguageContext';

export function MenuPoints({ actions, dansLaPage = false }: { actions: ActionPoints[]; dansLaPage?: boolean }) {
  const { t } = useLanguage();
  const [cibles, setCibles] = useState<HTMLElement[]>([]);
  useEffect(() => {
    if (dansLaPage) return;
    // L'en-tête téléphone n'apparaît qu'une fois la session connue : on suit son arrivée.
    // État mis à jour SEULEMENT si la liste change (jamais de boucle de rendus).
    const relire = () => {
      const trouves = Array.from(document.querySelectorAll<HTMLElement>('[data-entete-points]'));
      setCibles((prev) => (prev.length === trouves.length && prev.every((x, i) => x === trouves[i]) ? prev : trouves));
    };
    relire();
    const obs = new MutationObserver(relire);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [dansLaPage]);

  if (!actions.length) return null;
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="d218-rond" aria-label={t('d218_points_aria')} data-testid="ouvrir-points">
          <Icone218 nom="pts" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="d218 d218-menu">
        {actions.map((a) => (
          <DropdownMenuItem key={a.id} asChild>
            {a.href.startsWith('#') ? (
              <a href={a.href} data-testid={`points-${a.id}`} className="flex items-center cursor-pointer">
                <Icone218 nom={a.icone} /><span>{a.cle ? t(a.cle) : a.label}</span>
              </a>
            ) : (
              <Link href={a.href} data-testid={`points-${a.id}`} className="flex items-center cursor-pointer">
                <Icone218 nom={a.icone} /><span>{a.cle ? t(a.cle) : a.label}</span>
              </Link>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  if (dansLaPage) return menu;
  return <>{cibles.map((c, i) => createPortal(menu, c, `points-${i}`))}</>;
}
