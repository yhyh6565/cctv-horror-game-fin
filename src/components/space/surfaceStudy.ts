import * as THREE from 'three'
import { CORRIDOR, DOOR, ROOM } from './layout'

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const fade = (n: number) => {
  const t = clamp(n)
  return t * t * (3 - 2 * t)
}

function lattice(x: number, y: number, seed: number) {
  let bits = Math.imul(x + seed, 374761393) ^ Math.imul(y - seed, 668265263)
  bits = Math.imul(bits ^ (bits >>> 13), 1274126177)
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967295
}

function noise(x: number, y: number, seed: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const tx = fade(x - ix)
  const ty = fade(y - iy)
  const a = THREE.MathUtils.lerp(lattice(ix, iy, seed), lattice(ix + 1, iy, seed), tx)
  const b = THREE.MathUtils.lerp(lattice(ix, iy + 1, seed), lattice(ix + 1, iy + 1, seed), tx)
  return THREE.MathUtils.lerp(a, b, ty)
}

function body(x: number, y: number, rx: number, ry: number) {
  return fade(1 - Math.hypot(x / rx, y / ry))
}

type Mask = (u: number, v: number, grain: number) => readonly [deposit: number, polish: number, ambient?: number]
function coatMap(width: number, height: number, mask: Mask) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const grain = lattice(x, y, 2732)
      const [deposit, polish, ambient = 1] = mask((x + 0.5) / width, 1 - (y + 0.5) / height, grain)
      const i = (y * width + x) * 4
      img.data[i] = clamp(deposit) * 255
      img.data[i + 1] = clamp(polish) * 255
      img.data[i + 2] = clamp(ambient) * 255
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return new THREE.CanvasTexture(canvas)
}

const CORRIDOR_HEIGHT_MASK = 1.18
const LANDING_PATCH_START = -2.64
const DOOR_FLOOR_START = -ROOM.D / 2
const JAMB_START = DOOR.width / 2
const JAMB_MASK_HEIGHT = 1.46

/** Roughness and pigment are sampled on the actual lit surface in metre coordinates. */
function coated(base: THREE.MeshStandardMaterial, map: THREE.Texture, coord: string, tint: string,
  { local = false, matte = 0.32, wet = false, ambient = false } = {}) {
  const material = base.clone()
  material.onBeforeCompile = (shader) => {
    shader.uniforms.studyMap = { value: map }
    shader.uniforms.studyTone = { value: new THREE.Color(tint) }
    shader.uniforms.studyMatte = { value: matte }
    shader.vertexShader = 'varying vec3 vStudyPosition; varying vec3 vStudyFacing;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vStudyPosition = ${local ? 'position' : '(modelMatrix * vec4(position, 1.0)).xyz'};
        vStudyFacing = normal;
      `)
    shader.fragmentShader = 'uniform sampler2D studyMap; uniform vec3 studyTone; uniform float studyMatte; varying vec3 vStudyPosition; varying vec3 vStudyFacing;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec3 p = vStudyPosition;
        vec2 studyUv = ${coord};
        vec3 studySample = texture2D(studyMap, clamp(studyUv, 0.0, 1.0)).rgb;
        vec2 wear = studySample.rg;
        wear *= step(0.0, studyUv.x) * step(studyUv.x, 1.0) * step(0.0, studyUv.y) * step(studyUv.y, 1.0);
        // Retain the substrate's grain in the deposit, including on brushed metal.
        float substrate = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 depositTone = studyTone * clamp(0.72 + substrate * 2.1, 0.72, 1.19);
        diffuseColor.rgb = mix(diffuseColor.rgb, depositTone, wear.r * 0.66);
        diffuseColor.rgb *= 1.0 + wear.g * ${wet ? '-0.44' : '0.16'};
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.93, wear.r * 0.45);
        roughnessFactor = mix(roughnessFactor, studyMatte, wear.g * 0.73);
      `).replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        metalnessFactor *= 1.0 - wear.r * 0.47;
      `)
    if (ambient) shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      reflectedLight.indirectDiffuse *= studySample.b;
      reflectedLight.indirectSpecular *= studySample.b;
    `)
  }
  material.customProgramCacheKey = () => `wear-study:${local}:${wet}:${ambient}:${coord}`
  return material
}

export function studySurfaces(base: Record<'paint' | 'plaster' | 'trim' | 'concreteFloor' | 'floor' | 'lowerSteel', THREE.MeshStandardMaterial>) {
  const wall = coatMap(1024, 176, (u, v, grain) => {
    const z = u * (CORRIDOR.landingZ - CORRIDOR.startZ)
    const y = v * CORRIDOR_HEIGHT_MASK
    const foot = (1 - fade(y / (0.12 + 0.19 * noise(z * 2.5, 0, 5)))) * 0.43
    const dryEdge = noise(z * 5.8, y * 18, 81)
    const wetHeight = 0.22 + 0.54 * noise(z * 1.3, 0, 18)
    const damp = fade((wetHeight - y + 0.19 * (dryEdge - 0.5)) * 5)
    const seam = fade((noise(z * 12.5, y * 2.7, 14) - 0.34) * 2.8)
    const approach = 0.36 + 0.64 * fade((u - 0.63) * 3)
    const flakes = noise(z * 31, y * 62, 31)
    const dryingEdge = damp * (1 - damp) * (0.52 + flakes * 1.12)
    const settling = foot + damp * (0.28 + 0.52 * dryEdge) + dryingEdge
    return [settling * approach * (0.74 + 0.40 * flakes + 0.23 * grain),
      damp * seam * approach * (0.52 + 0.44 * dryEdge)]
  })
  const landing = coatMap(416, 352, (u, v, grain) => {
    const x = (u - 0.5) * ROOM.W
    const z = THREE.MathUtils.lerp(LANDING_PATCH_START, CORRIDOR.landingZ, v)
    const path = 0.245 + (-0.775 - z) * 0.29
    const macro = noise(x * 14, z * 11, 7)
    const texture = noise(x * 63, z * 40, 121)
    const streak = body(x - path + (macro - 0.5) * 0.08, z + 1.10, 0.19, 0.42)
    const runs = body(x - path, z + 0.89, 0.10, 0.18) + body(x - 0.46, z + 1.43, 0.19, 0.28)
    const corner = fade((Math.abs(x) - 0.53) * 5) * fade((v - 0.32) * 2) * 0.55
    const embedded = noise(x * 117, z * 103, 60)
    const porous = fade((macro * 0.48 + texture * 0.32 + embedded * 0.20 - 0.20) * 2.2)
    // The blue channel stores the contact shadow at the wall and parapet.
    // Their cross-section continues beyond the wear patch along the landing.
    const edgeDistance = Math.min(x + CORRIDOR.width / 2, CORRIDOR.rail.minX - x)
    const ambient = 0.49 + 0.51 * fade(edgeDistance / 0.19)
    return [(streak + runs * 0.7 + corner) *
      (0.47 + porous * 0.53) * (0.22 + macro * 0.29 + texture * 0.34 + embedded * 0.26 + grain * 0.14) * 1.78, 0, ambient]
  })
  const jamb = coatMap(224, 400, (u, v, grain) => {
    const x = JAMB_START + u * (ROOM.W / 2 - JAMB_START)
    const y = v * JAMB_MASK_HEIGHT
    const edge = body(x - 0.484, y - 0.996, 0.051, 0.42)
    const seam = body(x - 0.496, y - 0.785, 0.044, 0.32)
    const slide = body(x - (0.579 + (y - 0.8) * 0.32), y - 0.874, 0.083, 0.155)
    const foot = body(x - 0.625, y - 0.12, 0.19, 0.38)
    const breakup = noise(x * 94, y * 15, 52)
    const specks = noise(x * 146, y * 83, 54)
    const wornGaps = fade((noise(x * 55, y * 34, 19) - 0.17) * 2.5)
    const deposit = (edge * 1.34 + seam * 0.50 + slide * 1.72 + foot * 0.65)
      * (0.37 + breakup * 0.31 + specks * 0.29 + grain * 0.17) * (0.68 + 0.39 * wornGaps)
    return [deposit, edge * breakup * (0.25 + 0.23 * specks)]
  })
  const rubber = coatMap(384, 320, (u, v, grain) => {
    const x = (u - 0.5) * ROOM.W
    const z = (v - 0.5) * ROOM.D
    const path = 0.20 - (z - DOOR_FLOOR_START) * 0.31
    const offset = (noise(z * 38, 0, 51) - 0.5) * 0.045
    const rub = body(x - path + offset, z + 0.599, 0.14, 0.126)
      + body(x - path + 0.032, z + 0.457, 0.103, 0.094) * 0.78
      + body(x - path - 0.028, z + 0.34, 0.07, 0.08) * 0.49
    const abrasion = noise(x * 115, z * 29, 39) * 0.73 + grain * 0.27
    return [rub * abrasion * (0.63 + 0.30 * grain), rub * fade(abrasion * 1.7) * 0.34]
  })
  const rail = coatMap(256, 8, (u, _v, grain) => {
    const x = (u - 0.5) * DOOR.width
    const scrape = fade(1 - Math.abs(x - 0.231) / 0.134)
    return [0, scrape * (0.56 + noise(x * 124, 0, 38) * 0.34 + grain * 0.16)]
  })
  const alongHall = `((p.z - (${CORRIDOR.startZ})) / ${(CORRIDOR.landingZ - CORRIDOR.startZ).toFixed(5)})`
  const wallUV = `vec2(p.x>0.0 ? ${alongHall} : ${alongHall}*0.84+0.13,p.y/${CORRIDOR_HEIGHT_MASK})`
  const acrossJamb = `((abs(p.x)-${JAMB_START})/${ROOM.W / 2 - JAMB_START})`
  const jambUV = `vec2(p.x>0.0 ? ${acrossJamb} : ${acrossJamb}*0.86+0.27,p.y/${JAMB_MASK_HEIGHT})`
  const landingUV = `vec2(p.x/${ROOM.W}+0.5,(p.z- (${LANDING_PATCH_START}))/${CORRIDOR.landingZ - LANDING_PATCH_START})`
  const materials = {
    wall: coated(base.paint, wall, wallUV, '#766f61', { matte: 0.74, wet: true }),
    jambPaint: coated(base.paint, jamb, jambUV, '#6d6254'),
    jambPlaster: coated(base.plaster, jamb, jambUV, '#4c4439'),
    jambTrim: coated(base.trim, jamb, jambUV, '#796e62'),
    concrete: coated(base.concreteFloor, landing, landingUV, '#3b332b', { ambient: true }),
    rubber: coated(base.floor, rubber, `vec2(p.x/${ROOM.W}+0.5,p.z/${ROOM.D}+0.5)`, '#716f65',
      { local: true, matte: 0.68 }),
    rail: coated(base.lowerSteel, rail, `vec2(p.x/${DOOR.width}+0.5,abs(vStudyFacing.y)>0.5 ? 0.5 : -1.0)`, '#716b5d',
      { local: true, matte: 0.28 }),
  }
  return {
    ...materials,
    dispose() {
      for (const map of [wall, landing, jamb, rubber, rail]) map.dispose()
      Object.values(materials).forEach(item => item.dispose())
    },
  }
}

export function studyGrooveDust() {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 48
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(320, 48)
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 320; x++) {
      const u = x / 319
      const grain = lattice(x, y, 67)
      const ingress = fade(1 - Math.abs(u - 0.75) * 4.8)
      const packing = 0.19 + 0.34 * ingress + 0.48 * Math.max(u, 1 - u) ** 10
      const clumps = noise(x * 0.16, y * 0.43, 46)
      const i = (y * 320 + x) * 4
      image.data.set([104 + grain * 57, 98 + grain * 54, 83 + grain * 43,
        255 * packing * (0.18 + 0.22 * clumps + 0.60 * grain ** 2)], i)
    }
  }
  ctx.putImageData(image, 0, 0)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}
