// 웹캠 손 점 21개 → 손 모양·관절 각도 (YEO-2701 스파이크)
import { EXTENDED_SUM_DEG, FLEX_BASELINE_DEG, FLEX_MAX_DEG, THUMB_STRAIGHT_DEG } from './config'

/** MediaPipe 정규 좌표: x·y는 0~1(영상 기준, y 아래로), z는 손목 기준 깊이(작을수록 카메라 쪽, x와 같은 척도) */
export type Landmark = { x: number; y: number; z: number }
export type Handedness = 'right' | 'left'
export type Gesture = 'rock' | 'paper' | 'scissors' | 'none'
/** 가위 두 가지(PRD §5): 검지+중지, 엄지+검지 */
export type ScissorsKind = 'index-middle' | 'thumb-index'
export type Finger = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky'
export const FINGERS: Finger[] = ['thumb', 'index', 'middle', 'ring', 'pinky']

/** 손가락별 점 번호: [뿌리 앞 점, 마디1, 마디2, 마디3, 끝] */
export const CHAIN: Record<Finger, [number, number, number, number, number]> = {
  thumb: [0, 1, 2, 3, 4],
  index: [0, 5, 6, 7, 8],
  middle: [0, 9, 10, 11, 12],
  ring: [0, 13, 14, 15, 16],
  pinky: [0, 17, 18, 19, 20],
}

/** 홀로그램 선: 점 번호 쌍 */
export const HAND_EDGES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
]

export type V3 = [number, number, number]

/** 영상 좌표를 가로세로 같은 척도의 3D로(가로 기준). aspect = 영상 너비/높이 */
export function toMetric(lm: Landmark, aspect: number): V3 {
  return [lm.x * aspect, lm.y, lm.z * aspect]
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: V3) => Math.sqrt(dot(a, a))
const angleDeg = (a: V3, b: V3) => {
  const c = dot(a, b) / (len(a) * len(b) || 1)
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI
}

export type FlexAngles = Record<Finger, [number, number, number]>

/** 손가락마다 마디 세 곳의 굽힘 각도(도). 편 손 = 0 근처 */
export function flexAngles(lms: Landmark[], aspect: number): FlexAngles {
  const p = lms.map((l) => toMetric(l, aspect))
  const out = {} as FlexAngles
  for (const f of FINGERS) {
    const c = CHAIN[f]
    const seg = [sub(p[c[1]], p[c[0]]), sub(p[c[2]], p[c[1]]), sub(p[c[3]], p[c[2]]), sub(p[c[4]], p[c[3]])]
    const raw = [angleDeg(seg[0], seg[1]), angleDeg(seg[1], seg[2]), angleDeg(seg[2], seg[3])]
    // 엄지 첫 마디는 손바닥 안쪽으로 접히는 각이 손등 방향 각과 섞여 크게 나온다 → 절반만 쓴다
    if (f === 'thumb') raw[0] *= 0.5
    out[f] = raw.map((a) => Math.min(FLEX_MAX_DEG, Math.max(0, a - FLEX_BASELINE_DEG))) as [number, number, number]
  }
  return out
}

export type LongFinger = Exclude<Finger, 'thumb'>
export const LONG_FINGERS: LongFinger[] = ['index', 'middle', 'ring', 'pinky']

/** 판정 근거(디버그 표시·녹화 평가용) */
export interface ClassifyDetail {
  gesture: Gesture
  scissors: ScissorsKind | null
  /** 손가락별 세 마디 굽힘 합(도). EXTENDED_SUM_DEG보다 작으면 펴짐 */
  sums: Record<LongFinger, number>
  extended: Record<LongFinger, boolean>
  /** 엄지 둘째·셋째 마디 굽힘 합(도). THUMB_STRAIGHT_DEG보다 작으면 엄지 펴짐 */
  thumbBend: number
}

/** 판정에 쓸 점 한 벌: 점과 가로세로 비(실제 3D 좌표면 1) */
export interface PointSet { lms: Landmark[]; aspect: number }

/**
 * 손가락이 펴졌나: 세 마디 굽힘 합이 작다(손 방향과 무관).
 * 긴 손가락과 엄지를 다른 점으로 잴 수 있다(handInput judgePoints: 손가락은 실제 3D, 엄지는 영상 좌표).
 */
export function classifyDetail(fingers: PointSet, thumb: PointSet = fingers): ClassifyDetail {
  const a = flexAngles(fingers.lms, fingers.aspect)
  const t = thumb === fingers ? a.thumb : flexAngles(thumb.lms, thumb.aspect).thumb
  const thumbBend = t[1] + t[2]
  const sums = {} as Record<LongFinger, number>
  const extended = {} as Record<LongFinger, boolean>
  for (const f of LONG_FINGERS) {
    sums[f] = a[f][0] + a[f][1] + a[f][2]
    extended[f] = sums[f] < EXTENDED_SUM_DEG
  }
  const { index: i, middle: m, ring: r, pinky: k } = extended
  const thumbOut = thumbBend < THUMB_STRAIGHT_DEG
  let gesture: Gesture = 'none'
  let scissors: ScissorsKind | null = null
  if (i && m && r && k) gesture = 'paper'
  else if (!i && !m && !r && !k) gesture = 'rock'
  else if (i && m && !r && !k) [gesture, scissors] = ['scissors', 'index-middle']
  else if (i && !m && !r && !k && thumbOut) [gesture, scissors] = ['scissors', 'thumb-index']
  return { gesture, scissors, sums, extended, thumbBend }
}

export function classify(lms: Landmark[], aspect: number): { gesture: Gesture; scissors: ScissorsKind | null } {
  const { gesture, scissors } = classifyDetail({ lms, aspect })
  return { gesture, scissors }
}

/** 손목→중지 뿌리 길이(영상 높이 기준, 2D) — 깊이 어림에 쓴다 */
export function palmLength2D(lms: Landmark[], aspect: number): number {
  const dx = (lms[9].x - lms[0].x) * aspect
  const dy = lms[9].y - lms[0].y
  return Math.hypot(dx, dy)
}
