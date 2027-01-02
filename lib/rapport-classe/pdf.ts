/**
 * Rapport statistique de classe — PDF 8½ × 14 paysage, une image par page (C1, C6).
 *
 * Modèle : lib/releve/pdf.ts. Chaque page HTML de taille fixe
 * (`[data-rapport-page]`, 14 × 8½ pouces) est copiée à l'échelle 1 dans un
 * hôte hors flux, puis capturée. TOUTES les pages sont capturées avant
 * l'écriture du fichier : si une seule échoue, rien n'est téléchargé.
 */
import { PAGE_IN, PAGE_PX } from './pagination'

const CAPTURE_SCALE = 2

function waitTwoFrames(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
}

async function capturer(page: HTMLElement): Promise<string> {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = [
    'position:fixed',
    'left:0',
    'top:0',
    `width:${PAGE_PX.width}px`,
    `height:${PAGE_PX.height}px`,
    'overflow:hidden',
    'background:#fff',
    'pointer-events:none',
    'z-index:-2147483648',
  ].join(';')
  const copy = page.cloneNode(true) as HTMLElement
  copy.style.transform = 'none'
  host.appendChild(copy)
  document.body.appendChild(host)
  try {
    if (document.fonts?.ready) await document.fonts.ready
    await waitTwoFrames()
    const html2canvas = (await import('html2canvas')).default
    const canvas = await html2canvas(copy, {
      scale: CAPTURE_SCALE,
      useCORS: true,
      allowTaint: false,
      foreignObjectRendering: true,
      logging: false,
      backgroundColor: '#ffffff',
      width: PAGE_PX.width,
      height: PAGE_PX.height,
      windowWidth: PAGE_PX.width,
      windowHeight: PAGE_PX.height,
      scrollX: 0,
      scrollY: 0,
      x: 0,
      y: 0,
    })
    if (canvas.width === 0 || canvas.height === 0) throw new Error('La capture d’une page du rapport est vide.')
    return canvas.toDataURL('image/png')
  } finally {
    host.remove()
  }
}

/**
 * Capture les pages dans l'ordre et télécharge le PDF. Lève une erreur si une
 * capture échoue ; aucun fichier n'est alors écrit.
 */
export async function downloadRapportPdf(pages: HTMLElement[], fileName: string): Promise<void> {
  if (pages.length === 0) throw new Error('Aucune page à imprimer.')
  const images: string[] = []
  for (const page of pages) images.push(await capturer(page))

  const { jsPDF } = await import('jspdf')
  // « legal » = 8½ × 14 pouces ; paysage : 14 de large.
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'in', format: 'legal', compress: true })
  images.forEach((img, i) => {
    if (i > 0) pdf.addPage('legal', 'landscape')
    pdf.addImage(img, 'PNG', 0, 0, PAGE_IN.width, PAGE_IN.height, undefined, 'FAST')
  })
  pdf.save(fileName)
}
