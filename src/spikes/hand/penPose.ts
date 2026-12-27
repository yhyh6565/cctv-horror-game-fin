import * as THREE from 'three'

// The same pen and two loops sit on the same landmark pair in both renders.
export const PEN_HALF = 0.061
const UP = new THREE.Vector3(0, 1, 0)
export function alignPen(holder: THREE.Group, a: THREE.Vector3, b: THREE.Vector3) {
  holder.position.copy(a).lerp(b, 0.5)
  holder.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize())
  const halfSpan = a.distanceTo(b) / 2
  holder.children[0].position.y = -halfSpan
  holder.children[1].position.y = halfSpan
}
