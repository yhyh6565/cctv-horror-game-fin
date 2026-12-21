// 내 손 — 홀로그램(점 21개와 선). 인식된 모양에 따라 색이 바뀐다(PRD §11·§13 3겹)
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { GESTURE_COLOR } from './config'
import { HAND_EDGES } from './landmarks'
import type { SharedPose } from './handSpace'

export function HologramHand({ pose }: { pose: RefObject<SharedPose> }) {
  const lineGeo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(HAND_EDGES.length * 6), 3))
    return g
  }, [])
  const pointsRef = useRef<THREE.InstancedMesh>(null)
  const group = useRef<THREE.Group>(null)
  const lineMat = useMemo(
    () => new THREE.LineBasicMaterial({ color: GESTURE_COLOR.none, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    [],
  )
  const dotMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: GESTURE_COLOR.none, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    [],
  )
  const tmp = useMemo(() => new THREE.Object3D(), [])

  useFrame(() => {
    const { holo: hw, raw } = pose.current
    if (!group.current) return
    group.current.visible = !!hw
    if (!hw) return
    const c = GESTURE_COLOR[raw]
    lineMat.color.set(c)
    dotMat.color.set(c)
    const pos = lineGeo.getAttribute('position') as THREE.BufferAttribute
    HAND_EDGES.forEach(([a, b], i) => {
      pos.setXYZ(i * 2, hw.points[a].x, hw.points[a].y, hw.points[a].z)
      pos.setXYZ(i * 2 + 1, hw.points[b].x, hw.points[b].y, hw.points[b].z)
    })
    pos.needsUpdate = true
    lineGeo.computeBoundingSphere()
    const inst = pointsRef.current
    if (inst) {
      hw.points.forEach((p, i) => {
        tmp.position.copy(p)
        tmp.scale.setScalar(i === 0 ? 1.6 : [4, 8, 12, 16, 20].includes(i) ? 1.25 : 1)
        tmp.updateMatrix()
        inst.setMatrixAt(i, tmp.matrix)
      })
      inst.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group ref={group}>
      <lineSegments geometry={lineGeo} material={lineMat} frustumCulled={false} />
      <instancedMesh ref={pointsRef} args={[undefined, undefined, 21]} material={dotMat} frustumCulled={false}>
        <sphereGeometry args={[0.003, 10, 8]} />
      </instancedMesh>
    </group>
  )
}
