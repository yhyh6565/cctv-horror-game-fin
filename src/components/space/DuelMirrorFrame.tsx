import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { MIRROR, MIRROR_FRAME_WIDTH, ROOM } from './layout'
import type { SpaceMaterials } from './surfaces'

// The metal cap and its gasket occupy the original 20 mm frame together.
// The outer measurements and the room's x = ±W/2 contact plane stay fixed.
const CAP = { width: .015, face: .017, back: .001, bevel: .0024 }
const SEAL = { face: .006, back: 0, bevel: .0009 }
const width = MIRROR.zMax - MIRROR.zMin + MIRROR_FRAME_WIDTH
const height = MIRROR.yMax - MIRROR.yMin + MIRROR_FRAME_WIDTH

function rectangle(w: number, h: number) {
  return [
    new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(-w / 2, h / 2),
    new THREE.Vector2(w / 2, h / 2), new THREE.Vector2(w / 2, -h / 2),
  ]
}

function rim(inset: number, band: number, section: { face: number; back: number; bevel: number }) {
  const { face, back, bevel } = section
  // ExtrudeGeometry expands around its contour. Offset the two paths inward
  // so both the opening and the outside still meet the neighbouring pieces.
  const w = width - 2 * inset
  const h = height - 2 * inset
  const shape = new THREE.Shape(rectangle(w - 2 * bevel, h - 2 * bevel))
  const innerCorners = rectangle(w - 2 * band + 2 * bevel, h - 2 * band + 2 * bevel)
  const opening = new THREE.Path(innerCorners.reverse())
  shape.holes.push(opening)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: face - back - 2 * bevel, bevelEnabled: true,
    bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
  })
  return geometry.translate(0, 0, back + bevel)
}

// eslint-disable-next-line react-refresh/only-export-components -- The mirror copies share one frame assembly.
export function useDuelMirrorFrame(enabled: boolean, materials: SpaceMaterials) {
  const frame = useMemo(() => enabled ? {
    cap: rim(0, CAP.width, CAP),
    gasket: rim(CAP.width, MIRROR_FRAME_WIDTH - CAP.width, SEAL),
    steel: new THREE.MeshStandardMaterial({
      color: '#b2b8b2', metalness: .87, roughness: .37,
      roughnessMap: materials.steel.roughnessMap,
    }),
    rubber: new THREE.MeshStandardMaterial({ color: '#202522', roughness: .84 }),
  } : null, [enabled, materials.steel.roughnessMap])
  useEffect(() => () => {
    if (frame) Object.values(frame).forEach(resource => resource.dispose())
  }, [frame])
  return frame
}

export type MirrorFrame = NonNullable<ReturnType<typeof useDuelMirrorFrame>>

export function DuelMirrorFrame({ side, frame }: { side: -1 | 1; frame: MirrorFrame }) {
  return <group name="fitted-mirror-frame" position={[side * ROOM.W / 2, (MIRROR.yMax + MIRROR.yMin) / 2, 0]}
    rotation={[0, -side * Math.PI / 2, 0]}>
    <mesh name="mirror-metal-cap" geometry={frame.cap} material={frame.steel} />
    <mesh name="mirror-glass-seat" geometry={frame.gasket} material={frame.rubber} />
  </group>
}
