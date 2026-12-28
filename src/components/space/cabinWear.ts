import * as THREE from 'three'
import { DOOR, MIRROR, ROOM } from './layout'

const SIZE = 384
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}

function lattice(x: number, y: number, seed: number) {
  let bits = Math.imul(x + seed, 374761393) ^ Math.imul(y - seed, 668265263)
  bits = Math.imul(bits ^ (bits >>> 13), 1274126177)
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967295
}

function noise(x: number, y: number, seed: number) {
  const u = Math.floor(x), v = Math.floor(y)
  const sx = smooth(x - u), sy = smooth(y - v)
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(lattice(u, v, seed), lattice(u + 1, v, seed), sx),
    THREE.MathUtils.lerp(lattice(u, v + 1, seed), lattice(u + 1, v + 1, seed), sx), sy,
  )
}

function oval(x: number, y: number, rx: number, ry: number) {
  return smooth(1 - Math.hypot(x / rx, y / ry))
}

type Drag = readonly [x: number, y: number, span: number, width: number, angle: number, opacity: number]

function drag(x: number, y: number, [cx, cy, span, width, angle, opacity]: Drag, seed: number) {
  const dx = x - cx, dy = y - cy
  const along = (dx * Math.cos(angle) + dy * Math.sin(angle)) / span
  const across = (-dx * Math.sin(angle) + dy * Math.cos(angle)) / width
  if (along < -0.61 || along > 1.05 || Math.abs(across) > 1.5) return 0
  const edge = noise(x * 43, y * 52, seed)
  const grain = noise(x * 113, y * 136, seed + 39)
  const edgeFray = (edge - 0.46) * 0.48
  const narrow = 0.90 - 0.53 * clamp(along)
  const shape = smooth((narrow + edgeFray - Math.abs(across + along * along * 0.25)) * 2.27)
  const head = smooth((along + 0.57) * 4.3)
  const tail = smooth((1 - along) * 2.3)
  const interruptions = smooth((edge * 0.55 + grain * 0.45 - 0.22) * 3.9)
  const pressure = (0.82 + 0.18 * Math.cos(along * 15.0 + across * 2.4)) * (0.79 + 0.36 * grain)
  return shape * head * tail * interruptions * pressure * opacity
}

const LEFT_DRY: readonly Drag[] = [
  [-0.35, 0.71, 0.46, 0.10, -0.43, 0.96],
  [-0.18, 0.36, 0.27, 0.056, -0.52, 0.71],
  [0.617, 1.49, 0.32, 0.053, -1.72, 0.94],
  [0.549, 1.81, 0.21, 0.031, -1.11, 0.72],
  [-0.61, 1.09, 0.26, 0.043, -1.35, 0.62],
]
const BACK_DRY: readonly Drag[] = [
  [-0.57, 1.55, 0.46, 0.15, -0.58, 1.0],
  [-0.42, 1.26, 0.32, 0.076, -0.60, 0.83],
  [-0.64, 1.17, 0.28, 0.051, -0.96, 0.74],
  [-0.19, 0.86, 0.20, 0.07, -0.32, 0.53],
  [-0.26, 1.88, 0.24, 0.048, -2.35, 0.68],
]
const FLOOR_DRY: readonly Drag[] = [
  [0.30, 0.27, 0.55, 0.115, -1.03, 0.97],
  [0.26, 0.03, 0.32, 0.041, -1.03, 0.77],
  [0.53, -0.21, 0.27, 0.036, -0.86, 0.70],
]

function dryMarks(x: number, y: number, marks: readonly Drag[], seed: number) {
  let result = 0
  for (const [i, mark] of marks.entries()) result = Math.max(result, drag(x, y, mark, seed + i * 37))
  return result
}

function scratchField(x: number, y: number, side: number) {
  let score = 0
  for (let i = 0; i < 16; i++) {
    const position = lattice(i, side, 931)
    const span = 0.056 + 0.22 * lattice(i, side, 232)
    const dx = x - (side === 0 ? 0.09 : 0.36) + position * 0.66
    const dy = y - (0.30 + 1.63 * lattice(i, side, 711)) - dx * (0.32 + 0.6 * lattice(i, side, 312))
    if (Math.abs(dx) < span && Math.abs(dy) < 0.018) {
      const width = i % 5 === 0 ? 0.009 : 0.0045
      score = Math.max(score, smooth(1 - Math.abs(dy) / (width + span * 0.021)) * smooth(1 - Math.abs(dx) / span))
    }
  }
  return score
}

function wall(x: number, y: number, side: 0 | 1 | 2) {
  const grain = noise(x * 105, y * 118, 71)
  const runoff = noise(x * 22.0, y * 2.25, 118)
  const dryEdge = noise(x * 13.0, y * 8.7, 26)
  const seam = 1 - smooth(Math.abs(y - MIRROR.yMin + 0.025) / (0.08 + runoff * 0.11))
  const base = (1 - smooth(y / (0.25 + runoff * 0.28))) * (0.25 + 0.39 * dryEdge)
  const cloud = side === 1
    ? oval(x + 0.05, y - 0.57 + (runoff - .5) * .32, .68, .62)
      + oval(x - .37, y - 1.46 + (runoff - .5) * .38, .38, .70) * .82
    : oval(x + .34, y - .55 + (runoff - .5) * .20, .49, .70) * .61
      + oval(x - .34, y - 1.69, .49, .71) * (side === 2 ? .85 : .35)
  const driedRim = smooth(cloud * 2.0) * (1 - smooth((cloud - 0.20) * 2.85))
  const mineral = (base + seam * (0.13 + 0.31 * runoff) + cloud * (0.26 + runoff * 0.38) + driedRim * dryEdge * .52)
    * (0.61 + 0.48 * grain)
  const rubbed = oval(x - .08, y - 1.17 - x * .20, .55, .25) * runoff
    + oval(x + .31, y - .78 + x * .11, .59, .22) * dryEdge
  const scratches = scratchField(x, y, side)
  const dry = side === 1 ? 0 : dryMarks(x, y, side === 0 ? LEFT_DRY : BACK_DRY, 28 + side * 121)
  return [dry, mineral * (side === 1 ? 1.33 : 0.81), rubbed * .56 + scratches * .94]
}

const wrap = (x: number) => x - Math.floor(x)

function floor(x: number, z: number) {
  const edge = 1 - smooth((ROOM.W / 2 - Math.abs(x)) / 0.24)
  const rear = 1 - smooth((ROOM.D / 2 - z) / 0.22)
  const grit = noise(x * 155, z * 161, 116)
  const disturbance = noise(x * 22, z * 33, 62)
  const footPath = oval(x + .056 + (disturbance - .5) * .10, z + .12, .47, .79)
  // Rubber Tiles repeats over 2 m. Alternate 50 cm columns have staggered joints.
  const u = wrap(x / 2)
  const v = wrap(1 + z / 2)
  const column = Math.floor(u * 4)
  const across = wrap(u * 4)
  const stagger = column % 2 === 0 ? 0.014 : 0.133
  const along = wrap((v - stagger) * 4)
  const joint = Math.min(across, 1 - across, along, 1 - along)
  const tileBreak = smooth((joint - .008) / .042)
  const tread = (.45 + .55 * smooth((grit - .30) * 2.35)) * (.63 + .37 * disturbance)
  const accumulated = (edge * .54 + rear * .36) * (.29 + grit * .48 + disturbance * .52)
  const jointDust = (1 - tileBreak) * smooth((disturbance - .23) * 1.8) * (.12 + edge * .30 + rear * .18)
  const dust = accumulated + jointDust - 0.24 * footPath
  const dry = dryMarks(x, z, FLOOR_DRY, 31) * (0.04 + .96 * tileBreak) * tread
  return [dry, dust, footPath * (0.47 + 0.41 * tread) * tileBreak]
}

function cabinAtlas() {
  const width = SIZE * 2
  const pixels = new Uint8ClampedArray(width * width * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = (x + .5) / SIZE - .5
      const v = 1 - (y + .5) / SIZE
      const channels = [
        wall(u * ROOM.D, v * ROOM.H, 0), wall(u * ROOM.D, v * ROOM.H, 1),
        wall(u * ROOM.W, v * ROOM.H, 2), floor(u * ROOM.W, (v - .5) * ROOM.D),
      ]
      for (const [i, bands] of channels.entries()) {
        const row = width - 1 - (y + (i >= 2 ? SIZE : 0))
        const at = (row * width + x + i % 2 * SIZE) * 4
        pixels[at] = clamp(bands[0]) * 255
        pixels[at + 1] = clamp(bands[1]) * 255
        pixels[at + 2] = clamp(bands[2]) * 255
        // Bake only stationary occlusion into the spare channel. Leave the
        // open part of the sill free to receive light from the doorway.
        const surfaceWidth = i < 2 ? ROOM.D : ROOM.W
        const side = (0.5 - Math.abs(u)) * surfaceWidth
        const ends = i === 3
          ? Math.min((1 - v) * ROOM.D, Math.abs(u * surfaceWidth) > DOOR.width / 2 ? v * ROOM.D : Infinity)
          : Math.min(v, 1 - v) * ROOM.H
        pixels[at + 3] = (0.59 + 0.41 * smooth(Math.min(side, ends) / 0.14)) * 255
      }
    }
  }
  const atlas = new THREE.DataTexture(new Uint8Array(pixels.buffer), width, width)
  atlas.magFilter = THREE.LinearFilter
  atlas.needsUpdate = true
  atlas.anisotropy = 8
  // Clamp each quadrant in the shader. Full-atlas mipmaps would mix opposing surfaces at the seams.
  atlas.generateMipmaps = false
  atlas.minFilter = THREE.LinearFilter
  return atlas
}

const wallCoord = `vec2(cabinWorld.z / ${ROOM.D.toFixed(3)} + 0.5, cabinWorld.y / ${ROOM.H.toFixed(3)})`
const backCoord = `vec2(cabinLocal.x / ${ROOM.W.toFixed(3)} + 0.5, cabinWorld.y / ${ROOM.H.toFixed(3)})`
const floorCoord = `vec2(cabinLocal.x / ${ROOM.W.toFixed(3)} + 0.5, cabinWorld.z / ${ROOM.D.toFixed(3)} + 0.5)`

function coatedCabin(base: THREE.MeshStandardMaterial, atlas: THREE.Texture, tile: [number, number], coord: string, rubber = false) {
  const material = base.clone()
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    shader.uniforms.cabinAtlas = { value: atlas }
    shader.uniforms.cabinTile = { value: new THREE.Vector2(...tile) }
    shader.uniforms.cabinDryTint = { value: new THREE.Color(rubber ? '#492522' : '#472321') }
    shader.uniforms.cabinDustTint = { value: new THREE.Color(rubber ? '#655f51' : '#776c57') }
    const varying = 'varying vec3 cabinWorld; varying vec3 cabinLocal;\n'
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      cabinWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      cabinLocal = position;
    `)
    shader.fragmentShader = varying + 'uniform sampler2D cabinAtlas; uniform vec2 cabinTile; uniform vec3 cabinDryTint; uniform vec3 cabinDustTint;\n'
      + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 cabinUv = clamp(${coord}, 0.0, 1.0);
      vec4 cabinWear = texture2D(cabinAtlas, cabinTile + (cabinUv * ${SIZE - 1}.0 + 0.5) / ${SIZE * 2}.0);
      float cabinGrain = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      diffuseColor.rgb = mix(diffuseColor.rgb, cabinDustTint * (0.59 + cabinGrain * 1.30), cabinWear.g * ${rubber ? '0.46' : '0.65'});
      diffuseColor.rgb = mix(diffuseColor.rgb, cabinDryTint * (0.65 + cabinGrain * 1.40), cabinWear.r * ${rubber ? '0.75' : '0.90'});
      diffuseColor.rgb *= 1.0 + cabinWear.b * ${rubber ? '-0.11' : '0.29'};
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.96, clamp(cabinWear.g * 0.61 + cabinWear.r * 0.58, 0.0, 0.92));
      roughnessFactor = mix(roughnessFactor, ${rubber ? '0.69' : '0.43'}, cabinWear.b * (1.0 - cabinWear.r) * 0.79);
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor *= 1.0 - clamp(cabinWear.r * 0.80 + cabinWear.g * 0.65, 0.0, 0.91);
    `).replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      reflectedLight.indirectDiffuse *= cabinWear.a;
      reflectedLight.indirectSpecular *= cabinWear.a;
    `)
  }
  material.customProgramCacheKey = () => `cabin-wear:${coord}:${rubber}:${base.customProgramCacheKey()}`
  return material
}

export function cabinMaterials(steel: THREE.MeshStandardMaterial, lower: THREE.MeshStandardMaterial, rubber: THREE.MeshStandardMaterial,
  painted?: Record<'left' | 'right' | 'rear', THREE.Texture>, wornRubber?: THREE.Texture, rubberNormal?: THREE.Texture) {
  const atlas = cabinAtlas()
  const left = { lower: coatedCabin(lower, atlas, [0, .5], wallCoord), upper: coatedCabin(steel, atlas, [0, .5], wallCoord) }
  const right = { lower: coatedCabin(lower, atlas, [.5, .5], wallCoord), upper: coatedCabin(steel, atlas, [.5, .5], wallCoord) }
  const rear = coatedCabin(lower, atlas, [0, 0], backCoord)
  if (painted) {
    for (const [surface, map] of [
      [left.lower, painted.left], [left.upper, painted.left],
      [right.lower, painted.right], [right.upper, painted.right], [rear, painted.rear],
    ] as const) {
      surface.map = map
      surface.color.set('#deded0')
      surface.metalness = .54
    }
  }
  const tiles = coatedCabin(rubber, atlas, [.5, 0], floorCoord, true)
  if (wornRubber) {
    tiles.map = wornRubber
    tiles.normalMap = rubberNormal ?? tiles.normalMap
    tiles.normalScale.set(.85, .85)
    tiles.color.set('#f5f0dc')
  }
  return { left, right, rear, tiles, dispose: () => {
    atlas.dispose()
    for (const material of [left.lower, left.upper, right.lower, right.upper, rear, tiles]) material.dispose()
  } }
}

export function drawCabinGlass(ctx: CanvasRenderingContext2D, fingerprints: HTMLImageElement) {
  // The old oil mask stays underneath several low-contrast, overlapping cloth passes.
  const arcs = [[42, 321, 500, -55], [208, 387, 504, 44], [118, 470, 500, -19], [35, 537, 571, -57]]
  for (const [pass, [x, y, span, lean]] of arcs.entries()) {
    for (let i = 0; i < 30; i++) {
      const drift = (lattice(i, pass, 21) - .5) * 43
      const stride = span * (0.73 + lattice(i, pass, 26) * 0.32)
      const veil = ctx.createLinearGradient(x, y, x + stride, y + lean)
      veil.addColorStop(0, 'transparent')
      veil.addColorStop(.26, `rgba(110,108,104,${0.12 + lattice(i, pass, 58) * .12})`)
      veil.addColorStop(.64, `rgba(133,131,125,${0.10 + lattice(i, pass, 11) * .16})`)
      veil.addColorStop(1, 'transparent')
      ctx.strokeStyle = veil
      ctx.lineWidth = 1.0 + lattice(i, pass, 17) * 2.8
      ctx.beginPath()
      ctx.moveTo(x + i * 1.3, y + i * 1.32 + drift)
      ctx.bezierCurveTo(x + stride * .28, y - 28 + drift, x + stride * .71, y + lean - 38 + i * 1.55, x + stride, y + lean + drift * .3)
      ctx.stroke()
    }
  }
  const patch = document.createElement('canvas')
  patch.width = 96
  patch.height = 60
  const mark = patch.getContext('2d')!
  const fade = mark.createRadialGradient(45, 31, 6, 45, 31, 42)
  fade.addColorStop(0, 'white')
  fade.addColorStop(.43, 'rgba(255,255,255,.72)')
  fade.addColorStop(.77, 'rgba(255,255,255,.29)')
  fade.addColorStop(1, 'transparent')
  const stamps = [[78, 332, 44, 146, -.19], [179, 423, 334, 490, .24], [462, 370, 660, 566, -.48], [614, 457, 120, 208, .31]]
  for (const [x, y, sx, sy, angle] of stamps) {
    mark.globalCompositeOperation = 'source-over'
    mark.clearRect(0, 0, patch.width, patch.height)
    mark.drawImage(fingerprints, sx, sy, 179, 92, 0, 0, patch.width, patch.height)
    mark.globalCompositeOperation = 'destination-in'
    mark.fillStyle = fade
    mark.fillRect(0, 0, patch.width, patch.height)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.globalAlpha = .58
    ctx.drawImage(patch, 0, 0, 111, 57)
    ctx.restore()
  }
}
