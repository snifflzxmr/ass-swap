const ID_SEGMENT = 0x18538067
const ID_SEEK_HEAD = 0x114d9b74
const ID_SEEK = 0x4dbb
const ID_SEEK_POSITION = 0x53ac
const ID_INFO = 0x1549a966
const ID_TITLE = 0x7ba9
const ID_TAGS = 0x1254c367
const ID_CUES = 0x1c53bb6b
const ID_CUE_POINT = 0xbb
const ID_CUE_TRACK_POSITIONS = 0xb7
const ID_CUE_CLUSTER_POSITION = 0xf1

type Element = {
  id: number
  start: number
  header: number
  size: number
  dataStart: number
  end: number
  unknownSize: boolean
}

function readVint(bytes: Buffer, offset: number, keepMarker: boolean): { value: number; length: number; unknown: boolean } | null {
  if (offset >= bytes.length) return null
  const first = bytes[offset]
  let length = 1
  let mask = 0x80
  while (length <= 8 && (first & mask) === 0) {
    length += 1
    mask >>= 1
  }
  if (length > 8 || offset + length > bytes.length) return null
  let value = keepMarker ? first : first & (mask - 1)
  for (let i = 1; i < length; i += 1) value = value * 256 + bytes[offset + i]
  const unknown = !keepMarker && value === 2 ** (7 * length) - 1
  return { value, length, unknown }
}

function readElement(bytes: Buffer, offset: number, limit: number): Element | null {
  const id = readVint(bytes, offset, true)
  if (!id) return null
  const size = readVint(bytes, offset + id.length, false)
  if (!size) return null
  const dataStart = offset + id.length + size.length
  const end = size.unknown ? limit : dataStart + size.value
  if (end > limit || end < dataStart) return null
  return {
    id: id.value,
    start: offset,
    header: id.length + size.length,
    size: end - dataStart,
    dataStart,
    end,
    unknownSize: size.unknown
  }
}

function writeVint(value: number, minLength = 1): Buffer {
  for (let length = minLength; length <= 8; length += 1) {
    const max = 2 ** (7 * length) - 2
    if (value <= max) {
      const out = Buffer.alloc(length)
      let rest = value
      for (let i = length - 1; i >= 0; i -= 1) {
        out[i] = rest & 0xff
        rest = Math.floor(rest / 256)
      }
      out[0] |= 1 << (8 - length)
      return out
    }
  }
  throw new Error('size')
}

function writeId(id: number): Buffer {
  let length = 1
  while (length < 4 && id >= 2 ** (8 * length)) length += 1
  const out = Buffer.alloc(length)
  let rest = id
  for (let i = length - 1; i >= 0; i -= 1) {
    out[i] = rest & 0xff
    rest = Math.floor(rest / 256)
  }
  return out
}

function encodeElement(id: number, data: Buffer): Buffer {
  return Buffer.concat([writeId(id), writeVint(data.length), data])
}

function children(bytes: Buffer, start: number, end: number): Element[] {
  const out: Element[] = []
  let offset = start
  while (offset < end) {
    const element = readElement(bytes, offset, end)
    if (!element) throw new Error('ebml')
    out.push(element)
    offset = element.end
  }
  return out
}

function readUint(bytes: Buffer, start: number, end: number): number {
  let value = 0
  for (let i = start; i < end; i += 1) value = value * 256 + bytes[i]
  return value
}

function writeUint(value: number, length: number): Buffer {
  const out = Buffer.alloc(length)
  let rest = value
  for (let i = length - 1; i >= 0; i -= 1) {
    out[i] = rest & 0xff
    rest = Math.floor(rest / 256)
  }
  return out
}

function stripInfo(bytes: Buffer, info: Element): Buffer {
  const kept: Buffer[] = []
  for (const child of children(bytes, info.dataStart, info.end)) {
    if (child.id === ID_TITLE) continue
    kept.push(bytes.subarray(child.start, child.end))
  }
  return encodeElement(ID_INFO, Buffer.concat(kept))
}

function rewriteSeekHead(bytes: Buffer, seekHead: Element, offsetMap: Map<number, number>): Buffer {
  const seeks: Buffer[] = []
  for (const seek of children(bytes, seekHead.dataStart, seekHead.end)) {
    if (seek.id !== ID_SEEK) {
      seeks.push(bytes.subarray(seek.start, seek.end))
      continue
    }
    const parts: Buffer[] = []
    let oldPosition: number | null = null
    let positionLength = 0
    for (const field of children(bytes, seek.dataStart, seek.end)) {
      if (field.id === ID_SEEK_POSITION) {
        oldPosition = readUint(bytes, field.dataStart, field.end)
        positionLength = field.end - field.dataStart
      } else {
        parts.push(bytes.subarray(field.start, field.end))
      }
    }
    if (oldPosition == null) {
      seeks.push(bytes.subarray(seek.start, seek.end))
      continue
    }
    const next = offsetMap.get(oldPosition)
    if (next == null) continue
    parts.push(encodeElement(ID_SEEK_POSITION, writeUint(next, Math.max(positionLength, 1))))
    seeks.push(encodeElement(ID_SEEK, Buffer.concat(parts)))
  }
  return encodeElement(ID_SEEK_HEAD, Buffer.concat(seeks))
}

function rewriteCues(bytes: Buffer, cues: Element, offsetMap: Map<number, number>): Buffer {
  const points: Buffer[] = []
  for (const point of children(bytes, cues.dataStart, cues.end)) {
    if (point.id !== ID_CUE_POINT) {
      points.push(bytes.subarray(point.start, point.end))
      continue
    }
    const pointParts: Buffer[] = []
    for (const field of children(bytes, point.dataStart, point.end)) {
      if (field.id !== ID_CUE_TRACK_POSITIONS) {
        pointParts.push(bytes.subarray(field.start, field.end))
        continue
      }
      const trackParts: Buffer[] = []
      for (const item of children(bytes, field.dataStart, field.end)) {
        if (item.id !== ID_CUE_CLUSTER_POSITION) {
          trackParts.push(bytes.subarray(item.start, item.end))
          continue
        }
        const oldPosition = readUint(bytes, item.dataStart, item.end)
        const next = offsetMap.get(oldPosition)
        if (next == null) throw new Error('cue')
        trackParts.push(encodeElement(ID_CUE_CLUSTER_POSITION, writeUint(next, item.end - item.dataStart)))
      }
      pointParts.push(encodeElement(ID_CUE_TRACK_POSITIONS, Buffer.concat(trackParts)))
    }
    points.push(encodeElement(ID_CUE_POINT, Buffer.concat(pointParts)))
  }
  return encodeElement(ID_CUES, Buffer.concat(points))
}

export function remuxWebm(bytes: Buffer): Buffer {
  const header = readElement(bytes, 0, bytes.length)
  if (!header) throw new Error('ebml')
  const segment = readElement(bytes, header.end, bytes.length)
  if (!segment || segment.id !== ID_SEGMENT) throw new Error('segment')
  const kids = children(bytes, segment.dataStart, segment.end)
  const kept = kids.filter(child => child.id !== ID_TAGS)
  const rebuilt = kept.map(child => {
    if (child.id === ID_INFO) return { id: child.id, oldOffset: child.start - segment.dataStart, data: stripInfo(bytes, child) }
    return { id: child.id, oldOffset: child.start - segment.dataStart, data: bytes.subarray(child.start, child.end) }
  })

  const offsetMap = new Map<number, number>()
  let cursor = 0
  for (const child of rebuilt) {
    offsetMap.set(child.oldOffset, cursor)
    cursor += child.data.length
  }

  const rewritten = rebuilt.map(child => {
    const source = kids.find(item => item.start - segment.dataStart === child.oldOffset)
    if (!source) return child.data
    if (child.id === ID_SEEK_HEAD) return rewriteSeekHead(bytes, source, offsetMap)
    if (child.id === ID_CUES) return rewriteCues(bytes, source, offsetMap)
    return child.data
  })

  // Seek and cue rewrites can change SeekHead/Cues sizes, so rebuild offsets once more.
  const sized = rewritten
  const finalMap = new Map<number, number>()
  let nextOffset = 0
  for (let i = 0; i < rebuilt.length; i += 1) {
    finalMap.set(rebuilt[i].oldOffset, nextOffset)
    nextOffset += sized[i].length
  }
  const finalParts = rebuilt.map((child, index) => {
    const source = kids.find(item => item.start - segment.dataStart === child.oldOffset)
    if (!source) return sized[index]
    if (child.id === ID_SEEK_HEAD) return rewriteSeekHead(bytes, source, finalMap)
    if (child.id === ID_CUES) return rewriteCues(bytes, source, finalMap)
    return sized[index]
  })

  const segmentData = Buffer.concat(finalParts)
  return Buffer.concat([bytes.subarray(header.start, header.end), encodeElement(ID_SEGMENT, segmentData)])
}

export function webmHasTitleOrTags(bytes: Buffer): boolean {
  try {
    const header = readElement(bytes, 0, bytes.length)
    if (!header) return true
    const segment = readElement(bytes, header.end, bytes.length)
    if (!segment || segment.id !== ID_SEGMENT) return true
    for (const child of children(bytes, segment.dataStart, segment.end)) {
      if (child.id === ID_TAGS) return true
      if (child.id === ID_INFO) {
        for (const info of children(bytes, child.dataStart, child.end)) {
          if (info.id === ID_TITLE) return true
        }
      }
    }
    return false
  } catch {
    return true
  }
}
