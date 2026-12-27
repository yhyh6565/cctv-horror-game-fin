// 웹캠 손 점 → 장면 좌표 (YEO-2701 스파이크)
// 장면: 카메라 +Z에서 -Z를 본다. 유리 = z GLASS_Z 평면. 내 손(홀로그램)은 유리 앞, 귀신 손은 유리 너머 거울 자리.
import * as THREE from 'three'
import { CAMERA_FOV_DEG, CAMERA_Z, GLASS_Z, HOLO_FAR_GAP_M, HOLO_NEAR_GAP_M, PALM_IMG_FAR, PALM_IMG_NEAR } from './config'
import { palmLength2D, toMetric, type Handedness, type Landmark } from './landmarks'
import type { GhostOutput } from './ghostRule'

/** 렌더 루프가 프레임마다 쓰고 읽는 값. 3D 입력과 모델이 같은 손 크기를 쓴다. */
export interface SharedPose {
  holo: HandWorld | null
  ghostHand?: HandWorld | null
  ghost: GhostOutput | null
  snapGhost?: boolean
  /** Clearance of the closest joint or pen from the pane, in local metres. */
  glassGap?: number
  raw: import('./landmarks').Gesture
  palmLen: number
}

export interface HandWorld {
  points: THREE.Vector3[]
  /** 손 기준틀(열 = 검지 쪽, 손가락 방향, 손바닥 방향). 왼손이면 행렬식 -1 */
  basis: THREE.Matrix4
}

const TAN_HALF = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV_DEG / 2))

/**
 * @param palmLenM 손목→중지 뿌리 실제 길이(귀신 손 모델에서 잰 값). 홀로그램을 이 크기로 그린다
 * @param viewAspect 화면 가로/세로
 */
export function handToWorld(
  lms: Landmark[], handedness: Handedness, videoAspect: number, viewAspect: number, palmLenM: number,
): HandWorld {
  // 1) 손목 깊이: 영상 속 손이 클수록(웹캠·화면에 가까울수록) 유리에 가깝다
  const s = palmLength2D(lms, videoAspect)
  const near = THREE.MathUtils.clamp((s - PALM_IMG_FAR) / (PALM_IMG_NEAR - PALM_IMG_FAR), 0, 1)
  const z = GLASS_Z + THREE.MathUtils.lerp(HOLO_FAR_GAP_M, HOLO_NEAR_GAP_M, near)
  const d = CAMERA_Z - z
  // 2) 손목 화면 위치: 좌우 반전(플레이어 오른쪽 = 화면 오른쪽), 세로 기준으로 같은 척도
  const ndcX = (0.5 - lms[0].x) * 2 * (videoAspect / viewAspect)
  const ndcY = (0.5 - lms[0].y) * 2
  const wrist = new THREE.Vector3(ndcX * TAN_HALF * d * viewAspect, ndcY * TAN_HALF * d, z)
  // 3) 나머지 점: 손목 기준 상대 좌표를 실제 길이로
  const m = lms.map((l) => toMetric(l, videoAspect))
  const p9 = m[9]
  const p0 = m[0]
  const palmMetric = Math.hypot(p9[0] - p0[0], p9[1] - p0[1], p9[2] - p0[2]) || 1
  const k = palmLenM / palmMetric
  const points = m.map((p) => new THREE.Vector3(-(p[0] - p0[0]) * k, -(p[1] - p0[1]) * k, (p[2] - p0[2]) * k).add(wrist))

  return { points, basis: basisFromPoints(points, handedness) }
}

/** 손 기준틀(열 = 검지 쪽, 손가락 방향, 손바닥 방향, 위치 = 손목) */
export function basisFromPoints(points: THREE.Vector3[], handedness: Handedness): THREE.Matrix4 {
  const up = points[9].clone().sub(points[0]).normalize()
  const across = points[5].clone().sub(points[17])
  across.sub(up.clone().multiplyScalar(across.dot(up))).normalize()
  // 오른손: 손바닥 = 검지 쪽 x 손가락 방향. 왼손은 반대(모델을 뒤집어 쓰는 것과 같다)
  const palm = new THREE.Vector3().crossVectors(across, up)
  if (handedness === 'left') palm.negate()
  return new THREE.Matrix4().makeBasis(across, up, palm).setPosition(points[0])
}

/** 유리 평면에 대한 거울상 */
export const MIRROR = new THREE.Matrix4().set(
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, -1, 2 * GLASS_Z,
  0, 0, 0, 1,
)
