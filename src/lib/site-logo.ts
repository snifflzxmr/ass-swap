import { AppConfig } from '@/config'

// The header crops the top square of this poster (mascot, then the wordmark).
// Same-origin load, then a local canvas, so a card that draws it is not tainted.

let loading: Promise<HTMLImageElement> | undefined
let prepared: Promise<HTMLCanvasElement> | undefined

export function loadSiteLogo(): Promise<HTMLImageElement> {
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('logo'))
      image.src = AppConfig.logo
    })
  }
  return loading
}

// Near-black backdrop on the poster becomes transparent so the mascot sits on the card.
export function mascotSource(image: HTMLImageElement): HTMLCanvasElement {
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.drawImage(image, 0, 0, side, side, 0, 0, side, side)
  const frame = ctx.getImageData(0, 0, side, side)
  const pixels = frame.data
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] ?? 0
    const g = pixels[i + 1] ?? 0
    const b = pixels[i + 2] ?? 0
    const peak = Math.max(r, g, b)
    if (peak < 18) pixels[i + 3] = 0
    else if (peak < 42) pixels[i + 3] = Math.round((pixels[i + 3] ?? 0) * ((peak - 18) / 24))
  }
  ctx.putImageData(frame, 0, 0)
  return canvas
}

export function loadMascot(): Promise<HTMLCanvasElement> {
  if (!prepared) prepared = loadSiteLogo().then(mascotSource)
  return prepared
}

let leafLoading: Promise<HTMLImageElement> | undefined
let goldLeaf: Promise<HTMLCanvasElement> | undefined

function loadCannabisLeafImage(): Promise<HTMLImageElement> {
  if (!leafLoading) {
    leafLoading = new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('leaf'))
      image.src = '/cannabis-leaf.png'
    })
  }
  return leafLoading
}

// The site leaf is green on black. Fortune cards keep the same outline and
// veins, knock the black out, and paint the leaf gold.
export function goldLeafSource(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.drawImage(image, 0, 0)
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const pixels = frame.data
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] ?? 0
    const g = pixels[i + 1] ?? 0
    const b = pixels[i + 2] ?? 0
    const peak = Math.max(r, g, b)
    if (peak < 18) {
      pixels[i + 3] = 0
      continue
    }
    const lift = peak < 42 ? (peak - 18) / 24 : 1
    pixels[i + 3] = Math.round((pixels[i + 3] ?? 0) * lift)
    const shade = peak / 255
    pixels[i] = Math.round(165 + (255 - 165) * shade)
    pixels[i + 1] = Math.round(106 + (233 - 106) * shade)
    pixels[i + 2] = Math.round(16 + (164 - 16) * shade)
  }
  ctx.putImageData(frame, 0, 0)
  return canvas
}

export function loadGoldCannabisLeaf(): Promise<HTMLCanvasElement> {
  if (!goldLeaf) goldLeaf = loadCannabisLeafImage().then(goldLeafSource)
  return goldLeaf
}
