// 가짜 손 입력 (YEO-2701 스파이크) — 웹캠 없이 MediaPipe와 같은 모양의 점 21개를 만든다.
// 손바닥을 웹캠 쪽으로 향한 오른손. 좌표 약속은 landmarks.ts의 Landmark와 같다.
import type { Gesture, Handedness, Landmark, ScissorsKind } from './landmarks'

type P = [number, number, number]

/** 실제 공간(미터, 손목 원점): X = 플레이어 오른쪽, Y = 위, Z = 플레이어 쪽(웹캠 반대). 손바닥은 -Z(웹캠 쪽) */
const OPEN_RIGHT: P[] = [
  [0, 0, 0],
  [-0.025, 0.025, -0.012], [-0.05, 0.04, -0.018], [-0.07, 0.058, -0.022], [-0.085, 0.075, -0.024],
  [-0.025, 0.09, 0], [-0.028, 0.13, 0], [-0.03, 0.155, 0], [-0.032, 0.175, 0],
  [-0.005, 0.095, 0], [-0.005, 0.138, 0], [-0.005, 0.165, 0], [-0.005, 0.188, 0],
  [0.015, 0.09, 0], [0.018, 0.128, 0], [0.02, 0.152, 0], [0.022, 0.172, 0],
  [0.033, 0.08, 0], [0.038, 0.11, 0], [0.041, 0.128, 0], [0.044, 0.145, 0],
]

/** 손가락별 굽힘(0 = 폄, 1 = 주먹) */
export type Curl = { thumb: number; index: number; middle: number; ring: number; pinky: number }

export function curlFor(g: Gesture, kind: ScissorsKind = 'index-middle'): Curl {
  if (g === 'paper') return { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 }
  if (g === 'rock') return { thumb: 1, index: 1, middle: 1, ring: 1, pinky: 1 }
  if (g === 'scissors') {
    return kind === 'thumb-index'
      ? { thumb: 0, index: 0, middle: 1, ring: 1, pinky: 1 }
      : { thumb: 1, index: 0, middle: 0, ring: 1, pinky: 1 }
  }
  return { thumb: 0.5, index: 0.5, middle: 0.5, ring: 0.5, pinky: 0.5 }
}

const FIST_JOINT_RAD = [1.4, 1.75, 1.05] // 마디1·2·3
const THUMB_FIST_RAD = [0.6, 0.8, 0.8]

/** v를 축(단위) 주위로 a만큼 돌린다 */
function rot(v: P, axis: P, a: number): P {
  const [x, y, z] = v
  const [u, w, t] = axis
  const c = Math.cos(a)
  const s = Math.sin(a)
  const d = u * x + w * y + t * z
  return [
    u * d * (1 - c) + x * c + (-t * y + w * z) * s,
    w * d * (1 - c) + y * c + (t * x - u * z) * s,
    t * d * (1 - c) + z * c + (-w * x + u * y) * s,
  ]
}

const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const subp = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

/** 굽힌 오른손(실제 공간, 손목 원점) */
export function poseRightHand(c: Curl): P[] {
  const pts = OPEN_RIGHT.map((p) => [...p] as P)
  const chains: [keyof Curl, number[]][] = [
    ['thumb', [1, 2, 3, 4]], ['index', [5, 6, 7, 8]], ['middle', [9, 10, 11, 12]],
    ['ring', [13, 14, 15, 16]], ['pinky', [17, 18, 19, 20]],
  ]
  for (const [f, idx] of chains) {
    const amt = c[f]
    const angles = f === 'thumb' ? THUMB_FIST_RAD : FIST_JOINT_RAD
    // 손가락: X축 둘레로 손바닥(-Z) 쪽. 엄지: 손바닥을 가로질러 새끼 쪽(+X)·손바닥 쪽으로
    const axis: P = f === 'thumb' ? [0.3, 0.3, -0.9] : [-1, 0, 0]
    const n = Math.hypot(...axis)
    const ax: P = [axis[0] / n, axis[1] / n, axis[2] / n]
    // 마디 j(점 idx[j])를 기준으로 그 뒤 점들을 돌린다
    for (let j = 0; j < 3; j++) {
      const pivot = pts[idx[j]]
      const a = angles[j] * amt
      for (let k = j + 1; k < idx.length; k++) {
        pts[idx[k]] = add(pivot, rot(subp(pts[idx[k]], pivot), ax, a))
      }
    }
  }
  return pts
}

export interface FakeFrame {
  landmarks: Landmark[]
  handedness: Handedness
}

/**
 * 실제 공간 손 → MediaPipe 정규 좌표. 웹캠은 화면 쪽에서 플레이어를 본다(좌우 반전 안 된 원본).
 * @param wrist 손목 위치(영상 정규 좌표 x, y)
 * @param scale 1미터가 영상 너비의 몇 배인지(손이 웹캠에 가까울수록 크다)
 * @param rollRad 손을 화면 안에서 기울이는 각
 */
export function project(pts: P[], wrist: [number, number], scale: number, aspect: number, rollRad = 0): Landmark[] {
  const c = Math.cos(rollRad)
  const s = Math.sin(rollRad)
  return pts.map(([X, Y, Z]) => {
    const xr = X * c - Y * s
    const yr = X * s + Y * c
    // 플레이어 오른쪽(+X)은 웹캠 원본에서 왼쪽(x 감소). 위(+Y)는 y 감소. 웹캠 쪽(-Z)은 z 감소.
    return { x: wrist[0] - xr * scale, y: wrist[1] - yr * scale * aspect, z: Z * scale }
  })
}

const mix = (a: Curl, b: Curl, t: number): Curl => ({
  thumb: a.thumb + (b.thumb - a.thumb) * t,
  index: a.index + (b.index - a.index) * t,
  middle: a.middle + (b.middle - a.middle) * t,
  ring: a.ring + (b.ring - a.ring) * t,
  pinky: a.pinky + (b.pinky - a.pinky) * t,
})

/** 시간에 따라 움직이는 가짜 손. 손 모양을 바꾸면 150ms에 걸쳐 바뀐다(실제 손처럼) */
export class FakeHand {
  private from: Curl = curlFor('paper')
  private to: Curl = curlFor('paper')
  private changedAt = 0
  gesture: Gesture = 'paper'
  kind: ScissorsKind = 'index-middle'
  /** false면 손이 멈춰 있다(캡처를 같은 자리에서 찍을 때) */
  moving = true

  set(g: Gesture, nowMs: number, kind: ScissorsKind = 'index-middle') {
    this.from = this.current(nowMs)
    this.to = curlFor(g, kind)
    this.gesture = g
    this.kind = kind
    this.changedAt = nowMs
  }

  private current(nowMs: number): Curl {
    const t = Math.min(1, (nowMs - this.changedAt) / 150)
    return mix(this.from, this.to, t)
  }

  frame(nowMs: number, aspect: number): FakeFrame {
    const s = this.moving ? nowMs / 1000 : 0
    const wrist: [number, number] = [0.5 + 0.12 * Math.sin(s * 0.6), 0.78 + 0.05 * Math.sin(s * 0.9)]
    const scale = 1.75 * (1 + 0.15 * Math.sin(s * 0.4))
    const roll = 0.15 * Math.sin(s * 0.5)
    return {
      landmarks: project(poseRightHand(this.current(nowMs)), wrist, scale, aspect, roll),
      handedness: 'right',
    }
  }
}
