import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CORRIDOR, ROOM } from './layout'

function join(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts)!
  parts.forEach(part => part.dispose())
  return geometry
}

export function CarVent({ geometry, backing, metal }: {
  geometry: THREE.BufferGeometry; backing: THREE.Material; metal: THREE.Material
}) {
  return <group name="ceiling-exhaust" position={[0, ROOM.H - .014, -.32]}>
    <mesh position={[0, .008, 0]} material={backing}><boxGeometry args={[.32, .011, .285]} /></mesh>
    <mesh geometry={geometry} material={metal} />
  </group>
}

export function LandingHardware() {
  const pipework = useMemo(() => {
    const conduit: THREE.BufferGeometry[] = []
    const brackets: THREE.BufferGeometry[] = []
    // Pipework meets the damp corner; couplings and saddles interrupt the rust runs.
    const x = -.746, y = CORRIDOR.height - .157
    const zStart = CORRIDOR.startZ + .08, zEnd = CORRIDOR.landingZ - .084
    const pipe = (r: number, a: THREE.Vector3, b: THREE.Vector3) => {
      const axis = b.clone().sub(a)
      const g = new THREE.CylinderGeometry(r, r, axis.length(), 10)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()))
      return g.translate(...a.clone().lerp(b, .5).toArray())
    }
    const v = (a: number, b: number, c: number) => new THREE.Vector3(a,b,c)
    conduit.push(pipe(.021, v(x,y,zStart), v(x,y,zEnd)))
    conduit.push(pipe(.021, v(x,y,zEnd), v(x,1.94,zEnd)))
    conduit.push(new THREE.SphereGeometry(.023, 10, 8).translate(x, y, zEnd))
    for (const z of [-1.07, -2.73, -4.68, -6.64, -8.49]) {
      brackets.push(pipe(.029, v(x,y,z-.024), v(x,y,z+.024)))
      brackets.push(new THREE.BoxGeometry(.059,.072,.025).translate(x-.027, y, z))
    }
    const boxZ = zEnd - .004
    conduit.push(new THREE.BoxGeometry(.070,.095,.088).translate(-.765,1.925,boxZ))
    conduit.push(new THREE.BoxGeometry(.006,.105,.096).translate(-.728,1.925,boxZ))
    for (const dy of [-.039,.039]) for (const dz of [-.034,.034]) {
      brackets.push(pipe(.004, v(-.724,1.925+dy,boxZ+dz), v(-.720,1.925+dy,boxZ+dz)))
    }
    // An external steel cap has a few fasteners and smooth stretches where hands pass.
    for (const z of [-1.44,-2.78,-4.30,-6.73,-8.10]) {
      brackets.push(new THREE.CylinderGeometry(.011,.015,.004,8).translate(.737,CORRIDOR.rail.height+.002,z))
    }
    return { pipe: join(conduit), brackets: join(brackets) }
  }, [])
  useEffect(() => () => { pipework.pipe.dispose(); pipework.brackets.dispose() }, [pipework])
  return <group name="gallery-pipework">
    <mesh geometry={pipework.pipe}><meshStandardMaterial color="#918370" roughness={.70} metalness={.28} /></mesh>
    <mesh geometry={pipework.brackets}><meshStandardMaterial color="#6d4d36" roughness={.83} metalness={.27} /></mesh>
  </group>
}
