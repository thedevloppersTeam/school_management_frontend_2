/**
 * Masquage de la page pendant que la session est verrouillée (lot A,
 * correction 1 d'Edy du 2026-12-28).
 *
 * TOUT le contenu de body est masqué et inerte, y compris les modales et les
 * toasts rendus en portail ; seul le conteneur de la garde de session reste
 * visible. Rien n'est démonté : l'état React et la valeur des champs, d'une
 * modale ouverte comprise, survivent.
 *
 *  - `inert` sur chaque enfant de body (sauf le conteneur) : ni focus, ni clic,
 *    retiré de l'arbre d'accessibilité ;
 *  - `data-session-verrouillee` sur body : la règle de app/globals.css les met
 *    en `display: none` ;
 *  - un enfant ajouté pendant le verrouillage (toast, portail) est masqué aussi ;
 *  - la position de défilement (fenêtre, zone principale, grille) est
 *    relevée avant le masquage et rendue après : `display: none` la perd.
 *
 * Rend la fonction qui défait exactement ce qu'elle a posé.
 */

export const ATTRIBUT_VERROU = "data-session-verrouillee"
export const ATTRIBUT_CONTENEUR = "data-session-conteneur"

export function masquerLaPage(conteneur: HTMLElement): () => void {
  const doc = conteneur.ownerDocument
  const body = doc.body
  const rendusInertes = new Set<Element>()
  const vue = doc.defaultView
  const defilementFenetre = vue ? { x: vue.scrollX, y: vue.scrollY } : null
  const defilements: Array<{ el: Element; haut: number; gauche: number }> = []
  for (const el of Array.from(body.querySelectorAll("*"))) {
    if (conteneur.contains(el)) continue
    if (el.scrollTop !== 0 || el.scrollLeft !== 0) defilements.push({ el, haut: el.scrollTop, gauche: el.scrollLeft })
  }

  const masquer = (el: Element) => {
    if (el === conteneur || el.hasAttribute("inert")) return
    el.setAttribute("inert", "")
    rendusInertes.add(el)
  }

  for (const el of Array.from(body.children)) masquer(el)
  body.setAttribute(ATTRIBUT_VERROU, "")

  const observateur = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const n of Array.from(m.addedNodes)) {
        if (n instanceof Element && n.parentElement === body) masquer(n)
      }
    }
  })
  observateur.observe(body, { childList: true })

  return () => {
    observateur.disconnect()
    body.removeAttribute(ATTRIBUT_VERROU)
    for (const el of rendusInertes) el.removeAttribute("inert")
    rendusInertes.clear()
    for (const { el, haut, gauche } of defilements) {
      if (el.isConnected) {
        el.scrollTop = haut
        el.scrollLeft = gauche
      }
    }
    if (vue && defilementFenetre) vue.scrollTo(defilementFenetre.x, defilementFenetre.y)
  }
}

/**
 * Une modale de la page ouverte avant la fenêtre de session a posé
 * `aria-hidden` sur ses frères, donc sur le conteneur (paquet aria-hidden,
 * utilisé par Radix), et l'ouverture d'une fenêtre de session ne le retire
 * pas. Tant qu'une fenêtre de session est ouverte, le conteneur reste lisible
 * par le lecteur d'écran. Rend la fonction qui arrête la surveillance.
 */
export function garderLeConteneurAccessible(conteneur: HTMLElement): () => void {
  const lever = () => {
    if (conteneur.hasAttribute("aria-hidden")) conteneur.removeAttribute("aria-hidden")
  }
  lever()
  const observateur = new MutationObserver(lever)
  observateur.observe(conteneur, { attributes: true, attributeFilter: ["aria-hidden"] })
  return () => observateur.disconnect()
}
