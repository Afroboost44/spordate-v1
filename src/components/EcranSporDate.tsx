/**
 * 318 — L'ÉCRAN DE CHARGEMENT SPORDATE, UN SEUL.
 *
 * C'était l'écran d'ouverture de l'application installée (PWARegister : logo dans son halo, « SporDate »,
 * « Rencontres sportives en Suisse »). Le coach veut le voir TOUT DE SUITE quand un membre entre depuis son espace
 * Afroboost, à la place des squelettes gris. Il est donc sorti de PWARegister, sans changer son dessin, et sert à deux
 * endroits :
 *   - PWARegister (ouverture de l'application installée), avec son fondu de sortie habituel (`fondu`) ;
 *   - le voile du pont (layout) : rendu par le serveur, visible dès la première image, sans fondu propre (c'est le
 *     voile qui décide quand il se lève, voir BridgeAutoLogin).
 * Seule nouveauté : un battement très doux du halo (règle « animations sur les icônes »), coupé si le téléphone
 * demande de réduire les animations.
 */
'use client';

import type { CSSProperties } from 'react';
import { SpordateurLogo } from '@/components/SpordateurLogo';

export function EcranSporDate({ fondu = false, className, testid = 'ecran-spordate' }: {
  /** Fondu de sortie de PWARegister (0,3 s après 0,5 s). */
  fondu?: boolean;
  className?: string;
  testid?: string;
}) {
  const style: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 9999,
    background: '#000000',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    ...(fondu ? { animation: 'splashFade 0.3s ease 0.5s forwards' } : {}),
  };
  return (
    <div className={className} style={style} data-testid={testid} role="status" aria-live="polite" aria-label="Ouverture de SporDate">
      <div
        className="sd318-halo"
        style={{
          width: 160,
          height: 160,
          marginBottom: 24,
          borderRadius: '50%',
          backgroundColor: 'rgb(var(--accent-color-rgb) / 0.10)',
          boxShadow: '0 0 80px rgb(var(--accent-color-rgb) / 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <SpordateurLogo className="h-24 w-24 text-accent" />
      </div>
      <h1 style={{ color: 'var(--accent-color)', fontSize: 36, fontWeight: 700, margin: 0, letterSpacing: -0.5 }}>
        SporDate
      </h1>
      <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 15, marginTop: 8 }}>
        Rencontres sportives en Suisse
      </p>
      <style>{`@keyframes splashFade { to { opacity: 0; pointer-events: none; } }
@keyframes sd318-battement { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.04); } }
.sd318-halo { animation: sd318-battement 1.6s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .sd318-halo { animation: none; } }`}</style>
    </div>
  );
}
