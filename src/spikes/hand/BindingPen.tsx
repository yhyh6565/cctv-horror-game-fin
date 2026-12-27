import type { RefObject } from 'react'
import type * as THREE from 'three'

export function BindingPen({ holder }: { holder: RefObject<THREE.Group | null> }) {
  return <group ref={holder} name="binding-pen">
    {[-1, 1].map(side => <group key={side} rotation={[0, 0, side * .09]}>
      {[-.002, .002].map(d => <mesh key={d} position={[0, d, -.009]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[.011, .0014, 6, 20]} />
        <meshBasicMaterial color="#ba5839" />
      </mesh>)}
    </group>)}
    <mesh>
      <cylinderGeometry args={[.004, .004, .102, 12]} />
      <meshStandardMaterial color="#e4b467" emissive="#51321a" roughness={.35} />
    </mesh>
    <mesh position={[0, .048, 0]}>
      <cylinderGeometry args={[.0053, .0055, .026, 12]} />
      <meshStandardMaterial color="#653124" roughness={.28} />
    </mesh>
    <mesh position={[0, .034, 0]}>
      <cylinderGeometry args={[.0055, .0055, .003, 12]} />
      <meshBasicMaterial color="#fce7ac" />
    </mesh>
    <mesh position={[0, -.056, 0]}>
      <cylinderGeometry args={[.004, .0008, .01, 12]} />
      <meshStandardMaterial color="#65554b" metalness={.5} />
    </mesh>
  </group>
}
