// Fortune cards and receipts draw these same-origin images directly. The
// transparent mascot and the gold leaf are baked ahead of time so a privacy
// browser that blocks canvas readback cannot blank or recolor them at runtime.

let mascotLoading: Promise<HTMLImageElement> | undefined
let goldLeafLoading: Promise<HTMLImageElement> | undefined

function loadImage(src: string, label: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(label))
    image.src = src
  })
}

export function loadMascot(): Promise<HTMLImageElement> {
  if (!mascotLoading) mascotLoading = loadImage('/mascot.png', 'mascot')
  return mascotLoading
}

export function loadGoldCannabisLeaf(): Promise<HTMLImageElement> {
  if (!goldLeafLoading) goldLeafLoading = loadImage('/cannabis-leaf-gold.png', 'leaf')
  return goldLeafLoading
}
