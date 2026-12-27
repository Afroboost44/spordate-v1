/**
 * 330 — « CHOIX A » DU COACH : l'espace Afroboost reste affiché pendant que Rencontre se prépare dans un cadre INVISIBLE
 * du même site (créé au toucher seulement). Ici, côté Rencontre :
 *  - on dit au cadre parent « prête » (message SANS donnée, vers la même origine seulement) quand la page n'a plus ni
 *    voile ni squelette : l'espace l'affiche alors d'un coup ;
 *  - une fois affichée, toute navigation vers une AUTRE page part au niveau de l'onglet (jamais de pages imbriquées,
 *    jamais deux historiques) ;
 *  - aucun service worker n'est enregistré depuis le cadre.
 * Hors cadre (cas normal), rien ne change.
 */
export const TYPE_PRETE_330 = 'sd330-prete';
export const SELECTEUR_SQUELETTE_330 = '.d218-squelette, .d218-squelette-page';

/** Sommes-nous dans le cadre de l'espace (parent du MÊME site) ? Un cadre d'un autre site renvoie false. */
export function estDansCadre330(win: Window = window): boolean {
  try { return win.self !== win.top && !!win.top && win.top.location.origin === win.location.origin; } catch { return false; }
}

/** Page prête : plus de voile du pont, plus de squelette. PURE (sur le document donné). */
export function pagePrete330(doc: Document): boolean {
  try {
    if (doc.documentElement.hasAttribute('data-pont-afroboost')) return false;
    return !doc.querySelector(SELECTEUR_SQUELETTE_330);
  } catch { return false; }
}

type NavEvt = {
  destination: { url: string }; navigationType: string; cancelable: boolean; hashChange?: boolean;
  downloadRequest?: string | null; formData?: unknown; preventDefault: () => void;
};
/** Faut-il faire partir cette navigation au niveau de l'onglet ? PURE. */
export function navigationVersOnglet330(e: NavEvt, ici: string): boolean {
  if (!e || !e.cancelable || e.hashChange || e.downloadRequest || e.formData) return false;
  if (e.navigationType === 'traverse' || e.navigationType === 'reload') return false;
  let dest: URL, cur: URL;
  try { dest = new URL(e.destination.url); cur = new URL(ici); } catch { return false; }
  // Next réécrit l'adresse de la même page (paramètres, état) : on la laisse.
  if (dest.origin === cur.origin && dest.pathname === cur.pathname) return false;
  return true;
}

/**
 * Démarre la surveillance dans le cadre. Renvoie la fonction d'arrêt. Sans effet hors cadre.
 * `signaler` est appelé UNE fois, après deux relevés calmes de suite (100 ms d'écart).
 */
export function demarrerCadre330(win: Window = window, doc: Document = document): () => void {
  if (!estDansCadre330(win)) return () => {};
  let calmes = 0;
  // La page de l'espace qui contient le cadre : y « revenir » = simple retour d'historique (le cadre se ferme).
  let origineEspace = '';
  try { const l = win.top!.location; origineEspace = l.origin + l.pathname + l.search; } catch { origineEspace = ''; }
  const cadreVisible = () => { try { const fe = (win as unknown as { frameElement?: Element | null }).frameElement; return !!fe && fe.getAttribute('data-etat') === 'visible'; } catch { return false; } };
  const nav = (win as unknown as { navigation?: { addEventListener: (t: string, f: (e: NavEvt) => void) => void; removeEventListener: (t: string, f: (e: NavEvt) => void) => void } }).navigation;
  // Revue 330 : TOUTE navigation vers une autre page part au niveau de l'onglet, prête ou non (connexion, activation,
  // paiement : jamais dans le cadre). Cadre affiché + « remplacer » : remplacement (aucune entrée d'historique en plus).
  const surNavigation = (e: NavEvt) => {
    if (!navigationVersOnglet330(e, win.location.href)) return;
    e.preventDefault();
    try {
      const visible = cadreVisible();
      const u = new URL(e.destination.url);
      // 366 — seulement le RETOUR NU vers l'espace. Une adresse de l'espace avec une ancre (« Mon profil » du 252 :
      // /espace/<code>#mon-profil) est une destination : un retour d'historique l'aurait perdue ET aurait annulé la
      // navigation de l'onglet déjà partie (« Compléter mon profil » ne menait nulle part dans l'application Android).
      if (visible && origineEspace && !u.hash && u.origin + u.pathname + u.search === origineEspace) { win.top!.history.back(); return; }
      if (visible && e.navigationType === 'replace') win.top!.location.replace(e.destination.url);
      else win.top!.location.assign(e.destination.url);
    } catch { /* rien */ }
  };
  if (nav) nav.addEventListener('navigate', surNavigation);
  const minuteur = win.setInterval(() => {
    calmes = pagePrete330(doc) ? calmes + 1 : 0;
    if (calmes < 2) return;
    win.clearInterval(minuteur);
    try { win.parent.postMessage({ type: TYPE_PRETE_330 }, win.location.origin); } catch { /* rien */ }
  }, 100);
  return () => { win.clearInterval(minuteur); if (nav) nav.removeEventListener('navigate', surNavigation); };
}
