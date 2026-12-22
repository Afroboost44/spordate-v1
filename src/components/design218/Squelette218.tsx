/**
 * 252 — « Rencontre s'ouvre tout de suite » : la forme de la page (en-tête, carte, barre du bas)
 * s'affiche dès la première image, au nouveau design, pendant que la session et les profils
 * arrivent. Aucune donnée, aucun appel : du décor seulement. Remplace les écrans « Chargement... ».
 */
export function SqueletteCarte218({ testid = 'squelette-carte' }: { testid?: string }) {
  return (
    <div className="mx-auto w-full max-w-md px-4" data-testid={testid} aria-hidden="true">
      <div className="d218-squelette w-full" style={{ aspectRatio: '3 / 4', borderRadius: 20 }} />
      <div className="mt-4 flex gap-3">
        <div className="d218-squelette h-14 flex-[1]" style={{ borderRadius: 999 }} />
        <div className="d218-squelette h-14 flex-[4]" style={{ borderRadius: 999 }} />
        <div className="d218-squelette h-14 flex-[1]" style={{ borderRadius: 999 }} />
      </div>
    </div>
  );
}

export function SquelettePage218() {
  return (
    <div
      className="d218 d218-squelette-page min-h-screen w-full"
      data-testid="squelette-page"
      role="status"
      aria-live="polite"
      aria-label="Ouverture de Rencontre"
    >
      <div className="flex h-14 items-center justify-between px-3" style={{ borderBottom: '1px solid var(--sv-filet)' }}>
        <div className="flex items-center gap-2">
          <div className="d218-squelette h-11 w-11" style={{ borderRadius: 999 }} />
          <div className="d218-squelette h-5 w-24" />
        </div>
        <div className="d218-squelette h-11 w-11" style={{ borderRadius: 999 }} />
      </div>
      <div className="pt-4">
        <SqueletteCarte218 testid="squelette-page-carte" />
      </div>
    </div>
  );
}
