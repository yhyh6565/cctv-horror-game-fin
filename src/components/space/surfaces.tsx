import { useTexture } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { agedSteelMaps, buttonWearMap } from './aging'
import { cabinMaterials, drawCabinGlass } from './cabinWear'
import { doorWearMaterial, drawMirrorOil, stainedPanelMaps } from './horrorWear'
import { CAR_LEAF_WIDTH } from './layout'
import { clearResidentialTextures, useResidentialFinish, useResidentialSheets } from './residentialFinish'
import { studySurfaces } from './surfaceStudy'

export type Vec3 = [number, number, number]
export type Concrete = '034' | '046'
export interface SpaceFinish {
  concrete: Concrete
  brushedSteel: boolean
  rubberTiles: boolean
  fingerprints: boolean
  aged?: boolean
  horror?: boolean
  surfaceStudy?: boolean
}

const textureRoot = '/textures/elevator/'
// Box UVs are in metres. Concrete and rubber use their published tile size.
const maps = {
  steel: ['metal009-color.webp', 0.7, 1, true],
  steelNormal: ['metal009-normal.webp', 0.7, 1],
  steelRough: ['metal009-rough.webp', 0.7, 1],
  concrete034: ['concrete034-color.webp', 1.1, 0.55, true],
  concrete034Normal: ['concrete034-normal.webp', 1.1, 0.55],
  concrete046: ['concrete046-color.webp', 2.4, 2.4, true],
  concrete046Normal: ['concrete046-normal.webp', 2.4, 2.4],
  rubber: ['rubber-tiles-color.webp', 2, 2, true],
  rubberNormal: ['rubber-tiles-normal.webp', 2, 2],
  rubberRough: ['rubber-tiles-rough.webp', 2, 2],
  glass: ['fingerprints002-mask.webp', 1, 1],
} as const
const mapEntries = Object.entries(maps)
const urls = mapEntries.map(([, [file]]) => textureRoot + file)

function prepareTextures(textures: THREE.Texture[]) {
  for (const [i, texture] of textures.entries()) {
    const [, [, width, height, color]] = mapEntries[i]
    texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(1 / width, 1 / height)
    texture.anisotropy = 8
    texture.needsUpdate = true
  }
}

function mirrorMarkMap(source: HTMLImageElement, horror: boolean, study: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 768
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const stamp = document.createElement('canvas')
  stamp.width = 160
  stamp.height = 112
  const patch = stamp.getContext('2d')!
  const fade = patch.createRadialGradient(80, 56, 8, 80, 56, 55)
  fade.addColorStop(0, 'white')
  fade.addColorStop(1, 'transparent')
  ctx.globalAlpha = 0.67
  const crops = horror ? [[35, 402, 21, 103], [673, 446, 330, 460]] : [[36, 265, 21, 103], [638, 424, 330, 460], [82, 493, 621, 558]]
  for (const [x, y, sx, sy] of crops) {
    patch.clearRect(0, 0, 160, 112)
    patch.globalCompositeOperation = 'source-over'
    patch.drawImage(source, sx, sy, 220, 154, 0, 0, 160, 112)
    patch.globalCompositeOperation = 'destination-in'
    patch.fillStyle = fade
    patch.fillRect(0, 0, 160, 112)
    ctx.drawImage(stamp, x, y, horror ? 62 : 106, 81)
  }
  // Thin, broken arcs where the pane has been wiped near the edges and at hand height.
  ctx.globalAlpha = 1
  if (horror) drawMirrorOil(ctx, study)
  if (study) drawCabinGlass(ctx, source)
  for (const [x, y, lean] of [[28, 336, 1], [693, 460, -1], [100, 548, 1]]) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(lean, 1)
    for (const [i, length] of [53, 83, 65, 42, 61].entries()) {
      const tone = ctx.createLinearGradient(0, 0, length, 0)
      tone.addColorStop(0, 'transparent')
      tone.addColorStop(0.36, `rgba(144,144,144,${0.38 - i * 0.033})`)
      tone.addColorStop(1, 'transparent')
      ctx.strokeStyle = tone
      ctx.lineWidth = i % 2 ? 1.2 : 2.1
      ctx.beginPath()
      ctx.moveTo(i * 2, i * 6)
      ctx.quadraticCurveTo(length * 0.45, -30 + i * 5, length, -39 + i * 3)
      ctx.stroke()
    }
    ctx.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 8
  return map
}

function mirrorOilMaterial(alphaMap: THREE.Texture | null, grazing: boolean, study: boolean) {
  const material = new THREE.MeshBasicMaterial({
    color: grazing ? '#a4aaa4' : '#b6bcb5', alphaMap, opacity: study ? 0.34 : grazing ? 0.24 : 0.095,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  })
  if (!grazing) return material
  // Oil is faint head-on and catches light when seen along the glass.
  material.onBeforeCompile = (shader) => {
    const varyings = 'varying vec3 vOilViewPosition; varying vec3 vOilNormal;\n'
      + (study ? 'varying vec3 vOilWorld; varying vec3 vOilWorldNormal;\n' : '')
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vOilViewPosition = -mvPosition.xyz;
      vOilNormal = normalMatrix * normal;
      ${study ? 'vOilWorld = (modelMatrix * vec4(position, 1.0)).xyz; vOilWorldNormal = mat3(modelMatrix) * normal;' : ''}
    `)
    shader.fragmentShader = varyings + shader.fragmentShader.replace('#include <alphamap_fragment>', `
      #include <alphamap_fragment>
      float oilGrazing = 1.0 - abs(dot(normalize(vOilViewPosition), normalize(vOilNormal)));
      float oilVisibility = mix(${study ? '0.35' : '0.32'}, 1.0, smoothstep(0.04, 0.43, oilGrazing));
      ${study ? `
        vec3 fixture = vec3(sign(vOilWorld.x) * 0.33, 2.25, clamp(vOilWorld.z, -0.45, 0.45));
        vec3 towardTube = normalize(fixture - vOilWorld);
        vec3 oilReflection = reflect(-towardTube, normalize(vOilWorldNormal));
        vec3 towardEye = normalize(cameraPosition - vOilWorld);
        oilVisibility += 0.33 * pow(max(dot(oilReflection, towardEye), 0.0), 9.0);
      ` : ''}
      diffuseColor.a *= oilVisibility;
    `)
  }
  material.customProgramCacheKey = () => `mirror-oil:${study}`
  return material
}

// eslint-disable-next-line react-refresh/only-export-components -- Resource retry uses the same cache keys as the scene.
export function clearSpaceTextures() {
  useTexture.clear(urls)
  clearResidentialTextures()
}

// eslint-disable-next-line react-refresh/only-export-components -- The physical box and its materials share the metre-based UV convention.
export function useSpaceMaterials(finish: SpaceFinish) {
  const loaded = useTexture(urls, prepareTextures)
  const textures = useMemo(() => Object.fromEntries(mapEntries.map(([name], i) => [name, loaded[i]])) as
    Record<keyof typeof maps, THREE.Texture>, [loaded])
  const { concrete, brushedSteel, rubberTiles, fingerprints, aged } = finish
  const horror = aged === true && finish.horror === true
  const study = horror && finish.surfaceStudy === true
  const sheets = useResidentialSheets(study)
  const wear = useMemo(() => {
    if (!aged) return null
    const { image: color } = textures.steel
    const { image: roughness } = textures.steelRough
    const { image: mask } = textures.glass
    const steel = brushedSteel && color instanceof HTMLImageElement && roughness instanceof HTMLImageElement &&
      mask instanceof HTMLImageElement ? agedSteelMaps(color, roughness, mask) : null
    return { steel, buttons: buttonWearMap() }
  }, [textures, aged, brushedSteel])
  useEffect(() => () => {
    wear?.steel?.forEach((map) => map.dispose())
    wear?.buttons.dispose()
  }, [wear])

  const material = useMemo(() => {
    const steelMaps = brushedSteel ? {
      map: wear?.steel?.[0] ?? textures.steel,
      normalMap: textures.steelNormal,
      roughnessMap: wear?.steel?.[1] ?? textures.steelRough,
      normalScale: new THREE.Vector2(0.18, 0.18),
    } : {}
    const concreteMaps = {
      map: textures[`concrete${concrete}`],
      normalMap: textures[`concrete${concrete}Normal`],
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.94,
    }
    const floorMaps = rubberTiles ? {
      map: textures.rubber,
      normalMap: textures.rubberNormal,
      roughnessMap: textures.rubberRough,
      normalScale: new THREE.Vector2(0.36, 0.36),
    } : {}
    const standard = (props: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(props)
    const basic = (props: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial(props)
    const glassImage = textures.glass.image
    const marks = fingerprints && glassImage instanceof HTMLImageElement ? mirrorMarkMap(glassImage, horror, study) : null

    return {
      steel: standard({ ...steelMaps, color: brushedSteel ? '#c0c2b9' : '#737673', metalness: 0.74, roughness: 0.83 }),
      lowerSteel: standard({ ...steelMaps, color: brushedSteel ? '#999d91' : '#626a62', metalness: 0.64, roughness: 0.84 }),
      handrail: standard({ color: '#a8ada6', metalness: 0.86, roughness: 0.40,
        roughnessMap: brushedSteel ? textures.steelRough : null }),
      trim: standard({ color: '#838982', metalness: 0.83, roughness: 0.42 }),
      darkTrim: standard({ color: '#333b36', metalness: 0.64, roughness: 0.5 }),
      liner: standard({ color: '#414743', roughness: 0.75 }),
      ceiling: standard({ color: '#a8ab9d', roughness: 0.83 }),
      floor: standard({ ...floorMaps, color: rubberTiles ? '#a6a59b' : '#33352f', roughness: 0.92 }),
      plaster: standard({ ...concreteMaps, color: '#b8b8a8', normalScale: new THREE.Vector2(0.21, 0.21) }),
      paint: standard({ ...concreteMaps, color: '#687e6e', roughness: 0.62, normalScale: new THREE.Vector2(0.12, 0.12) }),
      concreteFloor: standard({ ...concreteMaps, color: '#737064' }),
      unitDoor: standard({ ...(brushedSteel ? { ...steelMaps, map: textures.steel, roughnessMap: textures.steelRough } : {}),
        color: '#697971', roughness: 0.66, metalness: 0.12 }),
      pressedButton: standard({ color: '#4e514a', roughnessMap: wear?.buttons ?? null, roughness: 0.54, metalness: 0.34 }),
      wornButton: standard({ color: horror ? '#535851' : '#434944',
        roughnessMap: wear?.buttons ?? null, roughness: horror ? 0.64 : 0.73, metalness: 0.31 }),
      black: basic({ color: '#090b09' }),
      fingerprint: mirrorOilMaterial(marks, horror, study),
    }
  }, [textures, concrete, brushedSteel, rubberTiles, fingerprints, wear, horror, study])

  const surfaceStudy = useMemo(() => study ? studySurfaces(material) : null, [material, study])
  useEffect(() => () => surfaceStudy?.dispose(), [surfaceStudy])
  const residential = useResidentialFinish(sheets, material)
  const cabinWear = useMemo(() => study && surfaceStudy
    ? cabinMaterials(material.steel, material.lowerSteel, surfaceStudy.rubber, residential?.walls, residential?.rubber, residential?.rubberNormal) : null, [material, study, surfaceStudy, residential])
  useEffect(() => () => cabinWear?.dispose(), [cabinWear])

  const contactWear = useMemo(() => {
    if (!horror) return null
    const stain = stainedPanelMaps(study)
    const panel = material.darkTrim.clone()
    panel.color.set('white')
    panel.map = stain.panel
    panel.roughness = 0.74
    panel.metalness = 0.29
    const open = material.pressedButton.clone()
    open.color.set('white')
    open.map = stain.open
    open.roughnessMap = stain.openRoughness
    open.roughness = 0.42
    const leaves = sheets?.['sliding-leaves'].image
    return { door: doorWearMaterial(material.steel, CAR_LEAF_WIDTH, study,
      leaves instanceof HTMLImageElement ? leaves : undefined), panel, open }
  }, [horror, study, material, sheets])

  useEffect(() => () => {
    if (!contactWear) return
    contactWear.door.normalMap?.dispose()
    contactWear.door.roughnessMap?.dispose()
    contactWear.open.roughnessMap?.dispose()
    for (const surface of Object.values(contactWear)) {
      surface.map?.dispose()
      surface.dispose()
    }
  }, [contactWear])

  useEffect(() => () => {
    material.fingerprint.alphaMap?.dispose()
    Object.values(material).forEach((item) => item.dispose())
  }, [material])
  return useMemo(() => ({ ...material, contactWear, surfaceStudy, cabinWear, residential }), [material, contactWear, surfaceStudy, cabinWear, residential])
}

export type SpaceMaterials = ReturnType<typeof useSpaceMaterials>

/** UV distances follow the physical face dimensions; UV origin can follow a wall across its paint line. */
export function Box({
  at, size, material, uvOrigin = [0, 0, 0], uvInMetres = true, name, radius = 0,
}: {
  at: Vec3
  size: Vec3
  material: THREE.Material
  uvOrigin?: Vec3
  uvInMetres?: boolean
  name?: string
  radius?: number
}) {
  const [width, height, depth] = size
  const [x, y, z] = uvOrigin
  const hasMaps = uvInMetres && 'map' in material && !!material.map
  const geometry = useMemo(() => {
    const box = radius ? new RoundedBoxGeometry(width, height, depth, 1, radius) : new THREE.BoxGeometry(width, height, depth)
    if (!hasMaps) return box
    const uv = box.attributes.uv
    const dimensions = [
      [depth, height, -z, y], [depth, height, z, y],
      [width, depth, x, -z], [width, depth, x, z],
      [width, height, x, y], [width, height, -x, y],
    ]
    const verticesPerFace = uv.count / 6
    for (const [face, [u, v, shiftU, shiftV]] of dimensions.entries()) {
      for (let corner = 0; corner < verticesPerFace; corner++) {
        const i = face * verticesPerFace + corner
        uv.setXY(i, (uv.getX(i) - 0.5) * u + shiftU, (uv.getY(i) - 0.5) * v + shiftV)
      }
    }
    return box
  }, [width, height, depth, x, y, z, hasMaps, radius])

  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh name={name} position={at} material={material} geometry={geometry} />
}
