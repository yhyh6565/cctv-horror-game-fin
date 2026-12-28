import * as THREE from 'three'
import { DOOR } from './layout'

function canvas(width: number, height: number, willReadFrequently = false) {
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height
  return sheet.getContext('2d', { willReadFrequently })!
}

function randomFrom(seed: number) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function map(ctx: CanvasRenderingContext2D, color: boolean) {
  const result = new THREE.CanvasTexture(ctx.canvas)
  result.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  result.anisotropy = 8
  return result
}

type Patch = readonly [x: number, y: number, rx: number, ry: number, angle: number, pressure: number]
type Drag = readonly [x: number, y: number, dx: number, dy: number, width: number, strength: number]

/** The deposit breaks in the direction of motion and thins toward the release. */
function dryDrag(ctx: CanvasRenderingContext2D, drag: Drag, seed: number, color: string) {
  const [x, y, dx, dy, width, strength] = drag
  const random = randomFrom(seed)
  const length = Math.hypot(dx, dy)
  const angle = Math.atan2(dy, dx)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const grains = Math.ceil(length * width * 2.4)
  ctx.fillStyle = color
  ctx.save()
  ctx.translate(x, y)
  for (let i = 0; i < grains; i++) {
    const t = random()
    const band = 0.62 + 0.23 * Math.sin(t * 27 + seed) + 0.15 * Math.cos(t * 58 - seed)
    const cross = (random() + random() - 1) * width * (1 - t * 0.58) * band
    const drift = Math.sin(t * 4.2) * width * 0.26
    const longitudinal = t * length
    ctx.globalAlpha = strength * (1 - t * 0.82) * band * (0.22 + random() * 0.78)
    ctx.beginPath()
    ctx.ellipse(longitudinal * cos - (cross + drift) * sin, longitudinal * sin + (cross + drift) * cos,
      0.4 + random() * 1.9, 0.22 + random() * 0.83, angle + (random() - 0.5) * 0.75, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

export function drawMirrorOil(ctx: CanvasRenderingContext2D, study = false) {
  // Fragments of two touches near the rim, with short streaks left by a wipe.
  const traces: readonly Drag[] = [
    [81, 443, 13, 20, 5, 0.74], [99, 430, 14, 22, 5, 0.66],
    [78, 476, 25, 21, 9, 0.62], [68, 477, 37, 40, 6, 0.34],
    [702, 469, -13, 19, 5, 0.62], [711, 493, -32, 23, 8, 0.68],
    [688, 511, -23, 5, 5, 0.44], [115, 508, 49, 24, 4, 0.31],
  ]
  traces.forEach((trace, i) => dryDrag(ctx, trace, 101 + i * 11, '#848984'))
  if (!study) return
  const wiped: readonly Drag[] = [
    [108, 254, 368, 35, 36, 0.19], [165, 297, 251, 29, 15, 0.16],
    [224, 351, 278, -45, 18, 0.15], [668, 394, -228, 38, 23, 0.18],
    [152, 516, 190, -24, 16, 0.17], [576, 449, -36, 36, 12, 0.39],
    [567, 447, -21, 24, 7, 0.36], [254, 377, 22, 16, 7, 0.28],
    [264, 381, 19, 11, 6, 0.27], [198, 698, 115, -16, 12, 0.28],
    [622, 691, 92, -25, 13, 0.29],
  ]
  wiped.forEach((trace, i) => dryDrag(ctx, trace, 253 + i * 13, '#737770'))
}

const ATLAS_WIDTH = 768
const ATLAS_HEIGHT = 1024
const LEAF_TILE = [246, 1016] as const
const COMMON_TILE = 2
const TILE_ORIGINS = [4, 258, 512] as const
const tileTop = 4

/** Move the original metre UVs into a leaf column or the clean edge column. */
export function fitDoorAtlasUV(geometry: THREE.BoxGeometry, leaf: 0 | 1, width: number, height: number, depth: number, paintedExterior = false) {
  const uv = geometry.attributes.uv
  const verticesPerFace = uv.count / 6
  const sizes = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]]
  for (const [face, [faceWidth, faceHeight]] of sizes.entries()) {
    const tile = face === 4 ? leaf : COMMON_TILE
    const origin = TILE_ORIGINS[tile]
    for (let corner = 0; corner < verticesPerFace; corner++) {
      const i = face * verticesPerFace + corner
      const u = (uv.getX(i) - 0.5) * faceWidth / width + 0.5
      const x = origin + (face === 5 && paintedExterior ? (1 - leaf + u) / 2 : u) * LEAF_TILE[0]
      const y = tileTop + ((0.5 - uv.getY(i)) * faceHeight / height + 0.5) * LEAF_TILE[1]
      uv.setXY(i, x / ATLAS_WIDTH, 1 - y / ATLAS_HEIGHT)
    }
  }
}

function copySteelTile(ctx: CanvasRenderingContext2D, source: THREE.Texture | null, color: string, width: number) {
  const [w, h] = LEAF_TILE
  const gutter = 3
  for (const x of TILE_ORIGINS) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x - gutter, tileTop - gutter, w + gutter * 2, h + gutter * 2)
    ctx.clip()
    if (source) {
      const periodX = w / (width * source.repeat.x)
      const periodY = h / (DOOR.height * source.repeat.y)
      // The UV zero is the centre of each box face, a repeat seam in the original texture.
      for (let y = tileTop + h / 2 - Math.ceil((h / 2 + gutter) / periodY) * periodY; y < tileTop + h + gutter; y += periodY) {
        for (let u = x + w / 2 - Math.ceil((w / 2 + gutter) / periodX) * periodX; u < x + w + gutter; u += periodX) {
          ctx.drawImage(source.image as CanvasImageSource, u, y, periodX + 0.4, periodY + 0.4)
        }
      }
    } else {
      ctx.fillStyle = color
      ctx.fillRect(x - gutter, tileTop - gutter, w + gutter * 2, h + gutter * 2)
    }
    ctx.restore()
  }
}

const DOOR_WIPES: readonly (readonly Drag[])[] = [
  [[153, 335, 37, 76, 18, 0.88], [162, 352, 31, 67, 10, 0.69],
    [183, 403, 17, 47, 9, 0.81], [204, 433, 11, 40, 4, 0.57],
    [109, 425, 26, 31, 8, 0.49], [165, 488, 8, 34, 3, 0.53], [142, 359, 25, 42, 22, 0.26]],
  [[44, 419, 52, 44, 13, 0.78], [49, 433, 39, 28, 5, 0.66],
    [87, 457, 13, 35, 6, 0.55], [103, 483, 7, 22, 2.6, 0.47],
    [140, 361, 17, 9, 3, 0.37], [57, 430, 39, 21, 21, 0.22]],
]
const IMPACT_SCARS: readonly (readonly Patch[])[] = [
  [[144, 326, 20, 10, 0.41, 0.98], [173, 348, 10, 5, -0.29, 0.95],
    [187, 388, 13, 8, 0.58, 0.84], [114, 420, 8, 4, -0.37, 0.67]],
  [[38, 411, 15, 8, -0.48, 0.88], [77, 443, 8, 4, 0.19, 0.73]],
]

const STUDY_DRAGS: readonly (readonly Drag[])[] = [
  [[123, 358, 45, 91, 28, 0.70], [145, 416, 26, 67, 16, 0.77],
    [169, 449, 38, 54, 15, 0.67], [86, 394, 33, 49, 12, 0.56],
    [116, 458, 22, 55, 22, 0.47], [145, 544, 9, 29, 5, 0.52]],
  [[64, 449, 55, 33, 25, 0.70], [94, 468, 52, 79, 17, 0.61],
    [129, 501, 13, 42, 8, 0.68], [77, 393, 17, 33, 7, 0.49],
    [169, 542, -22, 34, 10, 0.43]],
]
const BARE_IMPACTS: readonly (readonly Patch[])[] = [
  [[63, 465, 21, 8, -.37, .83], [105, 290, 14, 6, .30, .80]],
  [[161, 307, 23, 13, -.46, .94], [175, 368, 9, 4, .25, .71], [183, 459, 14, 6, -.34, .67]],
]

/** Dried residue breaks into a cluster of uneven flakes instead of a solid round spot. */
function crust(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, seed: number) {
  const random = randomFrom(seed)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.31 + random() * 0.78)
  for (let i = 0; i < rx * ry * 2.1; i++) {
    const theta = random() * Math.PI * 2
    const distance = Math.sqrt(random())
    const edge = 0.71 + 0.19 * Math.sin(theta * 4 + seed) + 0.12 * Math.cos(theta * 9)
    const dx = Math.cos(theta) * distance * rx * edge
    const dy = Math.sin(theta) * distance * ry * edge
    const breakup = Math.sin(dx * 0.43 + dy * 0.72) + Math.cos(dx * 0.52 - dy * 0.36)
    if (random() + breakup * 0.22 < 0.40 + distance * 0.16) continue
    const red = 64 + Math.round(random() * 45)
    ctx.fillStyle = `rgba(${red},${Math.round(red * 0.60)},${Math.round(red * 0.48)},${0.23 + 0.48 * (1 - distance)})`
    ctx.beginPath()
    ctx.ellipse(dx, dy, 0.6 + random() * 0.94, 0.3 + random() * 1.65, random(), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function scratch(ctx: CanvasRenderingContext2D, x: number, y: number, span: number, fall: number, width: number) {
  const gradient = ctx.createLinearGradient(x, y, x + span, y + fall)
  gradient.addColorStop(0, 'transparent')
  gradient.addColorStop(0.24, 'rgba(66,53,45,0.59)')
  gradient.addColorStop(0.8, 'rgba(74,59,46,0.43)')
  gradient.addColorStop(1, 'transparent')
  for (const offset of [0, 1.1]) {
    ctx.strokeStyle = offset === 0 ? gradient : 'rgba(216,205,179,0.22)'
    ctx.lineWidth = width - offset * 0.44
    ctx.beginPath()
    ctx.moveTo(x, y + offset)
    ctx.bezierCurveTo(x + span * 0.36, y + fall * 0.14 + offset,
      x + span * 0.71, y + fall * 0.72 + offset, x + span, y + fall + offset)
    ctx.stroke()
  }
}

function dentNormal(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, angle: number, strength: number) {
  const extent = Math.ceil(Math.max(rx, ry) + 2)
  const data = ctx.getImageData(cx - extent, cy - extent, extent * 2, extent * 2)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  for (let y = 0; y < data.height; y++) {
    for (let x = 0; x < data.width; x++) {
      const dx = x - extent
      const dy = y - extent
      const u = (dx * cos + dy * sin) / rx
      const v = (-dx * sin + dy * cos) / ry
      const inset = Math.max(0, 1 - u * u - v * v)
      if (inset === 0) continue
      const i = (y * data.width + x) * 4
      data.data[i] -= (u * cos - v * sin) * inset * strength * 116
      data.data[i + 1] += (u * sin + v * cos) * inset * strength * 116
    }
  }
  ctx.putImageData(data, cx - extent, cy - extent)
}

export function doorWearMaterial(steel: THREE.MeshStandardMaterial, width: number, study = false, patina?: HTMLImageElement) {
  const color = canvas(ATLAS_WIDTH, ATLAS_HEIGHT)
  const rough = canvas(ATLAS_WIDTH, ATLAS_HEIGHT)
  const normal = canvas(ATLAS_WIDTH, ATLAS_HEIGHT, true)
  copySteelTile(color, steel.map, '#fff', width)
  copySteelTile(rough, steel.roughnessMap, '#fff', width)
  copySteelTile(normal, steel.normalMap, '#8080ff', width)
  if (patina) {
    const [w, h] = LEAF_TILE
    color.save()
    color.drawImage(patina, TILE_ORIGINS[COMMON_TILE], tileTop, w, h)
    for (const side of [0, 1]) {
      color.globalAlpha = .48
      color.drawImage(patina, side * patina.width / 2, 0, patina.width / 2, patina.height,
        TILE_ORIGINS[side], tileTop, w, h)
    }
    color.restore()
  }
  DOOR_WIPES.forEach((wipes, side) => {
    const origin = TILE_ORIGINS[side]
    for (const ctx of [color, rough]) {
      ctx.save()
      ctx.translate(origin, tileTop)
    }
    wipes.forEach((wipe, i) => {
      const seed = 125 + i * 13 + side * 41
      dryDrag(color, wipe, seed, i % 3 === 0 ? '#634036' : '#51332b')
      dryDrag(rough, wipe, seed, '#d8d8d8')
    })
    if (study) {
      STUDY_DRAGS[side].forEach((wipe, i) => {
        const seed = 347 + i * 13 + side * 41
        dryDrag(color, wipe, seed, i % 3 === 0 ? '#745045' : '#4e2923')
        dryDrag(rough, wipe, seed, i % 3 === 0 ? '#c8c0b4' : '#dcd3c2')
      })
      const deposits = side === 0 ? [[130, 388, 37, 28], [154, 486, 32, 19], [188, 513, 19, 25]]
        : [[82, 468, 29, 19], [140, 528, 33, 24], [113, 420, 18, 15]]
      deposits.forEach(([x, y, rx, ry], i) => crust(color, x, y, rx, ry, 302 + side * 41 + i * 9))
    }
    const impacts = study ? [...IMPACT_SCARS[side], ...BARE_IMPACTS[side]] : IMPACT_SCARS[side]
    const r = randomFrom(171 + side)
    for (const [x, y] of impacts) {
      for (let i = 0; i < 4; i++) {
        const span = (side === 0 ? 1 : -1) * (3 + r() ** 2 * 25)
        scratch(color, x - 13 + r() * 29, y + 4 + r() * 18, span, 8 + r() * 35, 0.75 + r() * 1.2)
      }
    }
    for (const [x, y, rx, ry, angle, depth] of impacts) {
      dentNormal(normal, origin + x, tileTop + y, rx, ry, angle, depth)
      // The diffuse shadow and the raised edge feather out with the normal-map recess.
      color.save()
      color.translate(x, y)
      color.rotate(angle)
      color.scale(1, ry / rx)
      for (const [offset, tint] of [[-0.22, 'rgba(54,49,44,0.31)'], [0.42, 'rgba(202,187,166,0.43)']] as const) {
        const center = rx * offset
        const radius = rx * (offset < 0 ? 1 : 0.61)
        const shade = color.createRadialGradient(0, center, 0, 0, center, radius)
        shade.addColorStop(0, tint)
        shade.addColorStop(1, 'transparent')
        color.fillStyle = shade
        color.fillRect(-radius, center - radius, radius * 2, radius * 2)
      }
      color.restore()
    }
    color.restore()
    rough.restore()
  })
  const material = steel.clone()
  material.map = map(color, true)
  material.roughnessMap = map(rough, false)
  material.normalMap = map(normal, false)
  return material
}

export function stainedPanelMaps(study = false) {
  const panel = canvas(256, 640)
  panel.fillStyle = '#414640'
  panel.fillRect(0, 0, 256, 640)
  // The underside of the Open key projects onto rows 596–600 of the plate.
  const residues: readonly Drag[] = [
    [102, 597, 43, 2, 4.8, 0.88], [117, 600, 36, 8, 5.4, 0.69],
    [141, 598, 9, 23, 5.0, 0.83], [114, 603, 2, 18, 2.8, 0.55],
    [151, 587, 6, 15, 3.1, 0.44], [97, 610, 13, 9, 3.0, 0.39],
  ]
  residues.forEach((trace, i) => dryDrag(panel, trace, 134 + i * 7, i < 3 ? '#70463a' : '#5b4036'))
  if (study) {
    const contact: readonly Drag[] = [
      [80, 547, 12, 39, 12, 0.64], [90, 581, 24, 35, 13, 0.87],
      [127, 592, 50, 9, 15, 0.89], [163, 603, 16, 24, 10, 0.62],
      [97, 612, 6, 16, 8, 0.77], [165, 551, -7, 25, 9, 0.43],
    ]
    contact.forEach((trace, i) => dryDrag(panel, trace, 487 + i * 9, i % 2 === 0 ? '#704435' : '#562e24'))
    crust(panel, 113, 607, 36, 13, 343)
    crust(panel, 166, 612, 16, 18, 283)
  }
  for (let i = 0; i < 7; i++) {
    scratch(panel, 104 + (i * 13) % 48, 599 + (i * 7) % 21, 7 + i % 3 * 4, 2 + i % 5, 0.85)
  }

  const face = canvas(192, 128)
  const roughness = canvas(192, 128)
  face.fillStyle = '#595b55'
  face.fillRect(0, 0, 192, 128)
  roughness.fillStyle = '#d4d4d4'
  roughness.fillRect(0, 0, 192, 128)
  // Uneven, flattened polish across the push path. Leave the printed arrows on their own layer.
  const rubs: readonly Drag[] = [
    [54, 55, 91, 13, 27, 0.42], [66, 67, 73, 10, 23, 0.33], [76, 80, 68, 3, 15, 0.26],
  ]
  rubs.forEach((trace, i) => {
    dryDrag(face, trace, 53 + i * 13, '#8e8879')
    dryDrag(roughness, trace, 53 + i * 13, '#686868')
  })
  const lip: readonly Drag[] = [[51, 112, 74, 3, 6, 0.93], [97, 116, 48, 4, 4.7, 0.67], [46, 96, 27, 17, 4, 0.62]]
  lip.forEach((trace, i) => dryDrag(face, trace, 76 + i * 9, '#684136'))
  for (let i = 0; i < 5; i++) scratch(face, 56 + i * 11, 45 + (i * 11) % 45, 16 + i % 3 * 7, 3 + i % 3, 0.76)
  return { panel: map(panel, true), open: map(face, true), openRoughness: map(roughness, false) }
}
