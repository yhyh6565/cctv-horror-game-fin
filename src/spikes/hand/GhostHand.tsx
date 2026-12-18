// 귀신 손 — 유리 너머에서 내 손을 거울처럼 따라간다. 손가락은 GhostController가 정한 관절 각도로 움직인다.
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { ANGLE_SMOOTHING } from './config'
import { FINGERS, type Finger } from './landmarks'
import { MIRROR } from './handSpace'
import type { SharedPose } from './SpikeApp'

export const GHOST_URL = '/models/ghost-hand.glb'

interface Joint {
  bone: THREE.Bone
  rest: THREE.Quaternion
  axis: THREE.Vector3 // 뼈 로컬 굽힘 축
  smoothed: number
}


export function GhostHand({ pose, onPalmLen }: { pose: RefObject<SharedPose>; onPalmLen: (m: number) => void }) {
  const { scene } = useGLTF(GHOST_URL)

  const joints = useMemo(() => {
    scene.updateMatrixWorld(true)
    const palm = new THREE.Vector3(0, 0, 1) // 모델의 손바닥 방향(+Z, 보는 사람 쪽)
    const out = {} as Record<Finger, Joint[]>
    for (const f of FINGERS) {
      out[f] = [1, 2, 3].map((n) => {
        const bone = scene.getObjectByName(`r_${f}${n}`) as THREE.Bone
        const child = bone.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone
        const p = bone.getWorldPosition(new THREE.Vector3())
        const d = child.getWorldPosition(new THREE.Vector3()).sub(p).normalize()
        // 굽힘 축 = 마디 방향 x 손바닥 방향(Blender 스크립트와 같은 규칙). 뼈 끝점이 아니라 다음 마디로 방향을 잰다
        const axisWorld = new THREE.Vector3().crossVectors(d, palm).normalize()
        const inv = bone.getWorldQuaternion(new THREE.Quaternion()).invert()
        return { bone, rest: bone.quaternion.clone(), axis: axisWorld.applyQuaternion(inv).normalize(), smoothed: 0 }
      })
    }
    return out
  }, [scene])

  useEffect(() => {
    // 손목→중지 뿌리 길이: 홀로그램 크기의 기준(내 손과 귀신 손이 같은 크기로 보이게)
    scene.updateMatrixWorld(true)
    const w = scene.getObjectByName('r_wrist')!.getWorldPosition(new THREE.Vector3())
    onPalmLen(w.distanceTo(scene.getObjectByName('r_middle1')!.getWorldPosition(new THREE.Vector3())))
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh) return
      m.frustumCulled = false
      const mats = Array.isArray(m.material) ? m.material : [m.material]
      for (const mat of mats as THREE.MeshStandardMaterial[]) {
        if (mat.name === 'ghost_skin') {
          mat.roughness = 0.58
          mat.emissive = new THREE.Color('#141c20')
          mat.emissiveIntensity = 1
        }
      }
    })
  }, [scene, onPalmLen])

  const q = useMemo(() => new THREE.Quaternion(), [])
  const root = useRef<THREE.Group>(null)

  useFrame(() => {
    const { holo: hw, ghost } = pose.current
    const g = root.current
    if (!g) return
    g.visible = !!hw
    if (!hw || !ghost) return
    // 거울상(행렬식 -1)은 위치·회전·크기로 못 나누므로 행렬을 직접 넣는다
    if (!ghost.freezePose) {
      g.matrix.multiplyMatrices(MIRROR, hw.basis)
      g.matrixWorldNeedsUpdate = true
    }
    const { base, tremble } = ghost
    for (const f of FINGERS) {
      joints[f].forEach((j, i) => {
        j.smoothed += (base[f][i] - j.smoothed) * ANGLE_SMOOTHING
        const a = THREE.MathUtils.degToRad(j.smoothed + tremble[f][i])
        q.setFromAxisAngle(j.axis, a)
        j.bone.quaternion.copy(j.rest).multiply(q)
      })
    }
  })

  return (
    <group ref={root} matrixAutoUpdate={false}>
      <primitive object={scene} />
    </group>
  )
}

useGLTF.preload(GHOST_URL)
