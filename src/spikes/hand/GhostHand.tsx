// 귀신 손 — 유리 너머에서 내 손을 거울처럼 따라간다. 손가락은 GhostController가 정한 관절 각도로 움직인다.
import { useGLTF, useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { ANGLE_SMOOTHING, FIST_DEG, GHOST_LOOK, THUMB_FIST_FRAMES } from './config'
import { makeCutMaterial, makeSkinMaterial, type Knuckle } from './ghostSkin'
import { FINGERS, type Finger, type ScissorsKind } from './landmarks'
import { BindingPen } from './BindingPen'
import { alignPen, PEN_HALF } from './penPose'
import { palmAgainstGlass, pressSkinAtGlass, type ContactGlass } from './palmContact'
import { MIRROR, type SharedPose } from './handSpace'

export const GHOST_URL = '/models/ghost-hand.glb'

interface Joint {
  bone: THREE.Bone
  rest: THREE.Quaternion
  axis: THREE.Vector3 // 뼈 로컬 굽힘 축
  smoothed: number
  /** 엄지만: 다 접은 주먹 자세(뼈 로컬). 엄지는 한 축으로 굽히면 옆으로 남아서 자세 사이를 보간한다 */
  fist?: THREE.Quaternion
}

/** 쉬는 자세의 엄지 마디(방향·손톱 쪽)를 주먹 자세로 돌리는 회전들 → 뼈 로컬 주먹 자세 */
function thumbFistLocals(scene: THREE.Object3D, restNail: THREE.Vector3): THREE.Quaternion[] {
  const basis = (d: THREE.Vector3, n: THREE.Vector3) => {
    const x = d.clone().normalize()
    const y = n.clone().sub(x.clone().multiplyScalar(n.dot(x))).normalize()
    return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y))
  }
  const out: THREE.Quaternion[] = []
  let parentWorld = (scene.getObjectByName('r_thumb0') as THREE.Bone).getWorldQuaternion(new THREE.Quaternion())
  for (const n of [1, 2, 3] as const) {
    const bone = scene.getObjectByName(`r_thumb${n}`) as THREE.Bone
    const child = bone.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone
    const d0 = child.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3()))
    const { dir, nail } = THUMB_FIST_FRAMES[n]
    const r = basis(new THREE.Vector3(...dir), new THREE.Vector3(...nail)).multiply(basis(d0, restNail).transpose())
    const world = new THREE.Quaternion().setFromRotationMatrix(r).multiply(bone.getWorldQuaternion(new THREE.Quaternion()))
    out.push(parentWorld.clone().invert().multiply(world))
    parentWorld = world
  }
  return out
}

/** 엄지 손톱이 쉬는 자세에서 향하는 쪽(모델 좌표): GLB의 손톱 정점 법선 평균 */
const THUMB_REST_NAIL = new THREE.Vector3(0.718, -0.435, -0.544)


export function GhostHand({ pose, onPalmLen, binding, onLandmarks, includeWristEnd = false, paused, contactGlass }: {
  pose: RefObject<SharedPose>; onPalmLen: (m: number) => void; binding?: ScissorsKind | null
  onLandmarks?: (points: THREE.Vector3[] | null) => void
  contactGlass?: RefObject<ContactGlass>
  includeWristEnd?: boolean
  paused?: () => boolean
}) {
  const model = useGLTF(GHOST_URL)
  const scene = useMemo(() => clone(model.scene), [model])
  // 피부 결(데이터 텍스처, 색 공간 없음). 쉬는 자세 좌표로 세 방향 투영하므로 반복 타일로 둔다
  const detail = useTexture(GHOST_LOOK.detailUrl, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.NoColorSpace
    t.anisotropy = 4
  })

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
    thumbFistLocals(scene, THUMB_REST_NAIL).forEach((q, i) => { out.thumb[i].fist = q })
    return out
  }, [scene])

  useEffect(() => {
    // 손목→중지 뿌리 길이: 홀로그램 크기의 기준(내 손과 귀신 손이 같은 크기로 보이게)
    scene.updateMatrixWorld(true)
    const w = scene.getObjectByName('r_wrist')!.getWorldPosition(new THREE.Vector3())
    onPalmLen(w.distanceTo(scene.getObjectByName('r_middle1')!.getWorldPosition(new THREE.Vector3())))
    // 주름 자리: 손가락 마디(1~3)와 엄지 마디(2·3). 쉬는 자세의 뼈 위치·다음 마디 방향
    const knuckles: Knuckle[] = []
    for (const f of FINGERS) {
      for (const n of f === 'thumb' ? [2, 3] : [1, 2, 3]) {
        const bone = scene.getObjectByName(`r_${f}${n}`) as THREE.Bone
        const child = bone.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone
        const pos = bone.getWorldPosition(new THREE.Vector3())
        knuckles.push({ pos, dir: child.getWorldPosition(new THREE.Vector3()).sub(pos).normalize() })
      }
    }
    const materials = new Map<THREE.SkinnedMesh, THREE.Material>()
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh) return
      m.frustumCulled = false
      const old = m.material as THREE.Material
      if (old.name === 'ghost_skin') m.material = makeSkinMaterial(knuckles, detail)
      if (old.name === 'ghost_cut') {
        m.geometry.computeBoundingSphere()
        const { center, radius } = m.geometry.boundingSphere!
        m.material = makeCutMaterial(center.clone(), radius)
      }
      if (m.material !== old) {
        if (contactGlass) pressSkinAtGlass(m.material as THREE.MeshPhysicalMaterial, contactGlass.current)
        materials.set(m, old)
      }
    })
    return () => materials.forEach((old, mesh) => {
      (mesh.material as THREE.Material).dispose()
      mesh.material = old
    })
  }, [scene, onPalmLen, detail, contactGlass])

  const contactRig = useMemo(() => contactGlass ? palmAgainstGlass(scene) : null, [scene, contactGlass])
  useEffect(() => () => contactRig?.release(), [contactRig])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const root = useRef<THREE.Group>(null)
  const pen = useRef<THREE.Group>(null)
  const inverse = useMemo(() => new THREE.Matrix4(), [])
  const penAxis = useMemo(() => ({
    a: new THREE.Vector3(), b: new THREE.Vector3(), point: new THREE.Vector3(),
  }), [])
  const frameBones = useMemo(() => [
    scene.getObjectByName('r_wrist')!,
    ...FINGERS.flatMap(f => joints[f].map(j => j.bone).concat(
      joints[f][2].bone.children.filter((child): child is THREE.Bone => (child as THREE.Bone).isBone),
    )),
  ], [joints, scene])
  const wristEnd = useMemo(() => {
    if (!includeWristEnd) return null
    let cut: THREE.SkinnedMesh | null = null
    scene.traverse(object => {
      const mesh = object as THREE.SkinnedMesh
      if (mesh.isSkinnedMesh && (mesh.material as THREE.Material).name === 'ghost_cut') cut = mesh
    })
    return cut as THREE.SkinnedMesh | null
  }, [includeWristEnd, scene])
  const wristVertices = wristEnd?.geometry.attributes.position.count ?? 0
  const framePoints = useMemo(() => Array.from(
    { length: frameBones.length + wristVertices }, () => new THREE.Vector3(),
  ), [frameBones, wristVertices])

  useFrame(() => {
    if (paused?.()) return
    const { holo, ghostHand, ghost } = pose.current
    const hw = ghostHand === undefined ? holo : ghostHand
    const g = root.current
    if (!g) return
    const firstVisible = !g.visible
    g.visible = !!hw
    if (!hw || !ghost) {
      onLandmarks?.(null)
      return
    }
    // 거울상(행렬식 -1)은 위치·회전·크기로 못 나누므로 행렬을 직접 넣는다
    if (!ghost.freezePose || firstVisible) {
      g.matrix.multiplyMatrices(MIRROR, hw.basis)
      g.matrixWorldNeedsUpdate = true
    }
    if (contactGlass) contactRig?.openThumb(contactGlass.current)
    const { base, tremble } = ghost
    for (const f of FINGERS) {
      joints[f].forEach((j, i) => {
        j.smoothed += (base[f][i] - j.smoothed) * (pose.current.snapGhost ? 1 : ANGLE_SMOOTHING)
        if (j.fist) {
          // 엄지: 쉬는 자세 → 주먹 자세 사이를 접은 정도만큼, 떨림은 굽힘 축으로 더한다
          const t = THREE.MathUtils.clamp(j.smoothed / FIST_DEG.thumb[i], 0, 1)
          j.bone.quaternion.slerpQuaternions(j.rest, j.fist, t)
          j.bone.quaternion.multiply(q.setFromAxisAngle(j.axis, THREE.MathUtils.degToRad(tremble[f][i])))
          return
        }
        const a = THREE.MathUtils.degToRad(j.smoothed + tremble[f][i])
        q.setFromAxisAngle(j.axis, a)
        j.bone.quaternion.copy(j.rest).multiply(q)
      })
    }
    if (binding && pen.current) {
      const { a, b } = penAxis
      const other = binding === 'thumb-index' ? joints.thumb[2] : joints.middle[1]
      g.worldToLocal(joints.index[1].bone.getWorldPosition(a))
      g.worldToLocal(other.bone.getWorldPosition(b))
      alignPen(pen.current, a, b)
      pen.current.position.z += .010
    }
    // Fit the animated skeleton to the glass plane. Finger curls and the pen
    // can lead the wrist by several centimetres. Preserve the spike's free pose.
    if (pose.current.glassGap !== undefined && g.parent) {
      g.updateWorldMatrix(true, true)
      inverse.copy(g.parent.matrixWorld).invert()
      const { point } = penAxis
      let front = -Infinity
      frameBones.forEach((bone, i) => {
        const radius = i === 0 ? .026 : i % 4 === 1 ? .021 : i % 4 === 0 ? .009 : .013
        const z = point.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse).z
        front = Math.max(front, z + radius)
      })
      if (binding && pen.current) {
        for (const end of [-PEN_HALF, PEN_HALF]) {
          point.set(0, end, 0).applyMatrix4(pen.current.matrixWorld).applyMatrix4(inverse)
          front = Math.max(front, point.z + .006)
        }
      }
      g.matrix.elements[14] -= front + pose.current.glassGap
      if (contactGlass) contactRig?.align(g.matrix, contactGlass.current)
      g.matrixWorldNeedsUpdate = true
    }
    if (onLandmarks) {
      frameBones.forEach((bone, i) => bone.getWorldPosition(framePoints[i]))
      if (wristEnd) {
        for (let i = 0; i < wristVertices; i++)
          wristEnd.getVertexPosition(i, framePoints[frameBones.length + i]).applyMatrix4(wristEnd.matrixWorld)
      }
      onLandmarks(framePoints)
    }
  })

  return (
    <group ref={root} matrixAutoUpdate={false} visible={false}>
      <primitive object={scene} />
      {binding && <BindingPen holder={pen} />}
    </group>
  )
}
