export async function fileLooksLikeImage(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
  const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47
  const gif = head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46
  const webp =
    head[0] === 0x52 &&
    head[1] === 0x49 &&
    head[2] === 0x46 &&
    head[3] === 0x46 &&
    head[8] === 0x57 &&
    head[9] === 0x45 &&
    head[10] === 0x42 &&
    head[11] === 0x50
  if (!jpeg && !png && !gif && !webp) return false
  try {
    const bitmap = await createImageBitmap(file)
    const ok = bitmap.width > 0 && bitmap.height > 0
    bitmap.close()
    return ok
  } catch {
    return false
  }
}
