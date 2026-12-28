import { useLoader } from '@react-three/fiber'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { CORRIDOR, DOOR, ROOM } from './layout'

const names = ['gallery-wall', 'lift-surround', 'gallery-soffit', 'gallery-floor', 'gallery-floor-rough', 'parapet', 'unit-enamel',
  'sill-oxides', 'rail-cap', 'car-headliner', 'fixture-metal', 'rubber-walk', 'rubber-relief', 'car-steel', 'car-fascia-response', 'diffuser', 'sliding-leaves', 'mirror-desilvering', 'sump-floor', 'stair-landing'] as const
type Sheets = Record<typeof names[number], THREE.Texture>
const urls = names.map(name => `/textures/elevator/residential/${name}.webp`)

export function clearResidentialTextures() {
  useLoader.clear(THREE.TextureLoader, urls)
}

export function useResidentialSheets(enabled: boolean) {
  const loaded = useLoader(THREE.TextureLoader, enabled ? urls : [])
  const sheets = useMemo(() => {
    if (!enabled) return null
    const sheets = {} as Sheets
    names.forEach((name, i) => {
      const t = loaded[i].clone()
      t.colorSpace = name === 'car-fascia-response' || name === 'sump-floor' || name === 'rubber-relief' || name === 'gallery-floor-rough' ? THREE.NoColorSpace : THREE.SRGBColorSpace
      t.anisotropy = 8
      t.needsUpdate = true
      sheets[name] = t
    })
    return sheets
  }, [enabled, loaded])
  useEffect(() => () => { if (sheets) Object.values(sheets).forEach(t => t.dispose()) }, [sheets])
  return sheets
}

// Box UVs are in metres. Keep the native normal and roughness map scales while
// spanning each painted sheet exactly once across its own piece of architecture.
function mapped(source: THREE.Texture, sx: number, sy: number, ox: number, oy: number) {
  const t = source.clone()
  t.repeat.set(sx, sy)
  t.offset.set(ox, oy)
  t.needsUpdate = true
  return t
}

function carWallMaps(sheets: Sheets) {
  const sheet = sheets['car-steel']
  return {
    left: mapped(sheet, -.5 / ROOM.D, .5 / ROOM.H, .25, .5),
    right: mapped(sheet, .5 / ROOM.D, .5 / ROOM.H, .75, .5),
    rear: mapped(sheet, -.5 / ROOM.W, .5 / ROOM.H, .25, 0),
    front: mapped(sheet, .5 / ROOM.W, .5 / ROOM.H, .75, 0),
  }
}

function ventGeometry() {
  const parts: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    parts.push(new THREE.BoxGeometry(.32, .014, .014).translate(0, 0, side * .137))
    parts.push(new THREE.BoxGeometry(.013, .014, .264).translate(side * .154, 0, 0))
  }
  for (let i = -4; i <= 4; i++) {
    parts.push(new THREE.BoxGeometry(.28, .005, .020).rotateX(-.38).translate(0, -.001, i * .027))
  }
  const grille = mergeGeometries(parts)!
  parts.forEach(part => part.dispose())
  const pos = grille.attributes.position
  for (let i = 0; i < pos.count; i++) {
    grille.attributes.uv.setXY(i, pos.getX(i) / .32 + .5, pos.getZ(i) / .288 + .5)
  }
  return grille
}

type Base = Record<'plaster' | 'paint' | 'concreteFloor' | 'unitDoor' | 'ceiling' | 'steel' | 'handrail', THREE.MeshStandardMaterial>

export function useResidentialFinish(sheets: Sheets | null, base: Base) {
  const finish = useMemo(() => {
    if (!sheets) return null
    const maps: THREE.Texture[] = []
    const coat = (baseMaterial: THREE.MeshStandardMaterial, name: keyof Sheets,
      transform: [number, number, number, number], roughness: number) => {
      const material = baseMaterial.clone()
      material.color.set(0xffffff)
      material.map = mapped(sheets[name], ...transform)
      material.roughness = roughness
      maps.push(material.map)
      return material
    }
    const grille = ventGeometry()
    const run = CORRIDOR.landingZ - CORRIDOR.startZ
    const wallUV: [number, number, number, number] = [-1 / run, 1 / CORRIDOR.height, -CORRIDOR.startZ / run, 0]
    const surroundUV: typeof wallUV = [-1 / CORRIDOR.width, 1 / CORRIDOR.height, .5, 0]
    const { width, height } = CORRIDOR.unitDoors
    const walls = carWallMaps(sheets)
    const rubber = mapped(sheets['rubber-walk'], 1 / ROOM.W, 1 / ROOM.D, .5, .5)
    const rubberNormal = mapped(sheets['rubber-relief'], 1 / ROOM.W, 1 / ROOM.D, .5, .5)
    maps.push(rubber, rubberNormal, ...Object.values(walls))
    const fascia = base.steel.clone()
    fascia.map = walls.front
    fascia.color.set('#e4e1cd')
    // The green and blue channels describe the intact steel and the exposed rust.
    const response = mapped(sheets['car-fascia-response'], 1 / ROOM.W, 1 / ROOM.H, .5, 0)
    maps.push(response)
    fascia.roughnessMap = response
    fascia.metalnessMap = response
    fascia.roughness = 1
    fascia.metalness = 1
    const units = CORRIDOR.unitDoors.centersZ.map((_, i) =>
      coat(base.unitDoor, 'unit-enamel', [1 / (3 * width), 1 / height, (i + .5) / 3, .5], .60))
    const rails = [0, 1, 2].map(i =>
      coat(base.handrail, 'fixture-metal', [1 / 3, .5, i / 3, 0], .44))
    const floorUV: typeof wallUV = [1 / CORRIDOR.width, 1 / run, .5, CORRIDOR.landingZ / run]
    const materials = {
      vent: coat(base.steel, 'fixture-metal', [1, .5, 0, .5], .72),
      wall: coat(base.plaster, 'gallery-wall', wallUV, .95),
      lower: coat(base.paint, 'gallery-wall', wallUV, .69),
      surround: coat(base.plaster, 'lift-surround', surroundUV, .87),
      parapet: coat(base.paint, 'parapet', [1 / run, 1 / CORRIDOR.rail.height, -CORRIDOR.startZ / run, 0], .69),
      floor: coat(base.concreteFloor, 'gallery-floor', floorUV, .98),
      soffit: coat(base.plaster, 'gallery-soffit', [1 / CORRIDOR.width, 1 / run, .5, -CORRIDOR.startZ / run], .96),
      cap: coat(base.steel, 'rail-cap', [1 / (CORRIDOR.rail.maxX - CORRIDOR.rail.minX), 1 / run, .5, CORRIDOR.landingZ / run], .52),
      sill: coat(base.steel, 'sill-oxides', [1 / DOOR.width, 1 / (-ROOM.D / 2 - CORRIDOR.landingZ), .5, .5], .61),
      ceiling: coat(base.ceiling, 'car-headliner', [1 / ROOM.W, 1 / ROOM.D, .5, .5], .79),
      fascia,
      silver: new THREE.MeshBasicMaterial({ map: sheets['mirror-desilvering'], transparent: true, depthWrite: false }),
    }
    materials.floor.roughnessMap = mapped(sheets['gallery-floor-rough'], ...floorUV)
    maps.push(materials.floor.roughnessMap)
    return { ...materials, grille, units, rails, walls, rubber, rubberNormal, sheets, dispose() {
      grille.dispose()
      maps.forEach(t => t.dispose())
      units.forEach(m => m.dispose())
      rails.forEach(m => m.dispose())
      Object.values(materials).forEach(m => m.dispose())
    } }
  }, [sheets, base])
  useEffect(() => () => finish?.dispose(), [finish])
  return finish
}
