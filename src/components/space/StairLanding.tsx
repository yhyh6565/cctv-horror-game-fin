import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CORRIDOR } from './layout'
import type { SpaceMaterials, Vec3 } from './surfaces'

type Patch = [number, number, number, number]
const WALL: Patch = [2, 2, 510, 510]
const ENAMEL: Patch = [514, 2, 1022, 510]
const STEEL: Patch = [774, 685, 1018, 773]
const WIRED_GLASS: Patch = [775, 787, 1017, 1016]
const DOOR_PLATE: Patch = [774, 610, 1017, 670]
const SIGN: Patch = [774, 518, 1017, 600]
const FLIGHT = { count: 8, rise: .158, run: .29, start: -.73, width: 1.50 }

function stairGeometry() {
  const parts: THREE.BufferGeometry[] = []
  const metal: THREE.BufferGeometry[] = []
  const mapped = (geometry: THREE.BoxGeometry, faces: Patch[]) => {
    const uv = geometry.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      const [l, t, r, b] = faces[Math.floor(i / 4)] ?? faces[0]
      uv.setXY(i, (l + (r - l) * uv.getX(i)) / 1024, (1024 - b + (b - t) * uv.getY(i)) / 1024)
    }
    return geometry
  }
  const block = (at: Vec3, size: Vec3, patch: Patch, turn = 0) => {
    parts.push(mapped(new THREE.BoxGeometry(...size), [patch]).rotateY(turn).translate(...at))
  }
  const tube = (a: Vec3, b: Vec3, radius: number) => {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b)
    const axis = end.clone().sub(start)
    const g = new THREE.CylinderGeometry(radius, radius, axis.length(), 12)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()))
    metal.push(g.translate(...start.lerp(end, .5).toArray()))
  }
  const { width, count, rise, run, start } = FLIGHT
  const top = rise * count, end = start - run * count
  // A short flight climbs from the open fire door to a landing turning left.
  block([0, -.045, start / 2], [1.60, .09, -start], [2, 516, 765, 544])
  for (let i = 0; i < count; i++) {
    const row = 512 + i * 64
    const face: Patch = [1, row + 42, 766, row + 62]
    const tread: Patch = [1, row + 1, 766, row + 41]
    const step = mapped(new THREE.BoxGeometry(width, rise, run), [face, face, tread, tread, face, face])
    parts.push(step.translate(0, (i + .5) * rise, start - (i + .5) * run))
  }
  block([-.62, top - .06, end - .57], [2.76, .12, 1.14], [2, 834, 765, 861])
  // Split at the first and last tread so the painted dado tracks the rise.
  for (const side of [-1, 1]) {
    const bays = [0, start, end, ...(side > 0 ? [end - 1.14] : [])]
    for (let i = 1; i < bays.length; i++) {
      const near = bays[i - 1], far = bays[i]
      const wall = new THREE.BoxGeometry(.1, 3.88, near - far).translate(side * .8, 1.94, (near + far) / 2)
      const pos = wall.attributes.position, uv = wall.attributes.uv
      for (let j = 0; j < pos.count; j++) {
        const z = pos.getZ(j)
        const surface = THREE.MathUtils.clamp((start - z) / run, 0, count) * rise
        const u = THREE.MathUtils.clamp(-z / (1.14 - end), 0, 1)
        const v = THREE.MathUtils.clamp((pos.getY(j) - surface) / 2.65, 0, 1)
        uv.setXY(j, (.002 + .495 * (side > 0 ? 1 - u : u)), .502 + .495 * v)
      }
      parts.push(wall)
    }
  }
  block([-.62, top + 1.24, end - 1.17], [2.76, 2.48, .07], WALL)
  block([-.60, 3.92, (end - 1.14) / 2], [2.80, .08, -end + 1.14], WALL)
  block([-1.55, top + .082, end - .57], [.90, .164, 1.12], [2, 899, 765, 941])
  const opening = 1.19
  const pier = (CORRIDOR.width - opening) / 2
  for (const side of [-1, 1]) {
    block([side * (opening + pier) / 2, 1.08, 0], [pier, 2.16, .10], WALL)
    block([side * opening / 2, 1.08, .012], [.043, 2.16, .13], STEEL)
  }
  block([0, 2.28, 0], [CORRIDOR.width, .24, .10], WALL)
  block([0, 2.156, .01], [opening + .043, .043, .13], STEEL)
  block([0, 2.283, .056], [.37, .127, .012], SIGN)
  block([-.22, top + 1.46, end - 1.119], [.36, .12, .012], SIGN)
  // The inside handle, folded kick plate and latch edge follow the same hinge.
  const angle = -1.24
  const leaf = (x: number, y: number, z: number, size: Vec3, patch: Patch) => {
    block([opening / 2 + x * Math.cos(angle) + z * Math.sin(angle), y,
      -.04 - x * Math.sin(angle) + z * Math.cos(angle)], size, patch, angle)
  }
  leaf(-.56, 1.051, 0, [1.12, 2.09, .038], ENAMEL)
  leaf(-.65, 1.607, .023, [.31, .55, .012], STEEL)
  leaf(-.65, 1.607, .030, [.281, .519, .008], WIRED_GLASS)
  leaf(-.66, 1.198, .022, [.30, .070, .005], DOOR_PLATE)
  leaf(-.23, 1.954, .048, [.23, .057, .059], STEEL)
  // Articulated closer and hinges are attached to the jamb as well as the leaf.
  tube([.50, 2.051, .029], [.373, 2.042, -.256], .009)
  tube([.373, 2.042, -.256], [.475, 1.997, -.231], .009)
  for (const y of [.32, 1.02, 1.80]) tube([.575, y, -.045], [.575, y + .094, -.045], .012)
  leaf(-.56, .174, .021, [1.08, .29, .005], STEEL)
  leaf(-.965, 1.025, .032, [.056, .17, .023], STEEL)
  leaf(-.92, 1.037, .064, [.15, .023, .048], STEEL)
  const railX = -.674
  tube([railX, .88, start + .32], [railX, .88, start], .024)
  tube([railX, .88, start], [railX, top + .88, end], .024)
  tube([railX, top + .88, end], [railX, top + .88, end - .17], .024)
  for (const i of [0, 3, 7]) {
    const z = start - (i + .5) * run, y = .88 + (i + .5) * rise
    tube([railX, y - .016, z], [railX, y - .077, z], .011)
    tube([railX, y - .077, z], [-.752, y - .077, z], .011)
  }
  tube([.44, top + .88, end - 1.02], [-1.32, top + .88, end - 1.02], .024)
  for (const x of [-1.12, -.12, .39]) tube([x, top + .88, end - 1.02], [x, top + .8, end - 1.15], .012)
  // Fixed contact shade along floor/wall joins and the more sheltered landing.
  for (const g of parts) {
    const pos = g.attributes.position
    const colors: number[] = []
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j)
      const surface = rise * THREE.MathUtils.clamp((start - z) / run, 0, count)
      const corner = Math.exp(-Math.abs(Math.abs(x) - .75) / .18 - Math.abs(y - surface) / .25)
      const recess = THREE.MathUtils.smoothstep(-z, .55, 4.3)
      const value = 1 - .34 * corner - .36 * recess
      colors.push(value, value, value)
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  }
  const combine = (sources: THREE.BufferGeometry[]) => {
    const result = mergeGeometries(sources)!
    sources.forEach(s => s.dispose())
    return result
  }
  return { room: combine(parts), rail: combine(metal) }
}

export function StairLanding({ materials }: { materials: SpaceMaterials }) {
  const geometry = useMemo(() => stairGeometry(), [])
  useEffect(() => () => { geometry.room.dispose(); geometry.rail.dispose() }, [geometry])
  return <group name="stair-landing" position={[0, 0, CORRIDOR.startZ]}>
    <mesh geometry={geometry.room}>
      <meshStandardMaterial map={materials.residential?.sheets['stair-landing']} vertexColors roughness={.83} />
    </mesh>
    <mesh geometry={geometry.rail} material={materials.handrail} />
  </group>
}
