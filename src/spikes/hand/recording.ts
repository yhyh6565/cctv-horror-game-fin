// 안내 녹화 (YEO-2701 스파이크): 화면이 시키는 자세를 차례로 하면 구간마다 정답 라벨이 붙은 손 점 기록이 남는다.
// 영상은 저장하지 않는다(얼굴이 찍힌다) — 점 21개·실제 3D 좌표·인식기 판정만.
import { RECORD_HOLD_MS, RECORD_PREP_MS } from './config'
import type { EngineGesture, HandFrame, HandStore } from './handInput'
import type { Gesture, Handedness, Landmark, ScissorsKind } from './landmarks'

export interface RecordStep {
  gesture: Exclude<Gesture, 'none'>
  scissors: ScissorsKind | null
  view: string
  /** 화면에 띄우는 말 */
  say: string
}

const POSES: { gesture: RecordStep['gesture']; scissors: ScissorsKind | null; say: string }[] = [
  { gesture: 'rock', scissors: null, say: '바위(주먹)' },
  { gesture: 'paper', scissors: null, say: '보(편 손)' },
  { gesture: 'scissors', scissors: 'index-middle', say: '가위(검지·중지)' },
  { gesture: 'scissors', scissors: 'thumb-index', say: '가위(엄지·검지)' },
]
const VIEWS = ['손바닥이 카메라 쪽', '손등이 카메라 쪽', '비스듬히 45°']

/** 각도마다 네 모양을 돈다 — 이웃한 구간의 모양이 달라 확정이 매번 새로 일어난다 */
export const RECORD_STEPS: RecordStep[] = VIEWS.flatMap((view) => POSES.map((p) => ({ ...p, view, say: `${p.say} · ${view}` })))
export const RECORD_TOTAL_MS = RECORD_STEPS.length * (RECORD_PREP_MS + RECORD_HOLD_MS)

export interface RecordedFrame {
  t: number
  /** 이 시점의 구간 번호(RECORD_STEPS), hold면 평가 대상 */
  step: number
  hold: boolean
  /** 손을 놓쳤으면 null */
  landmarks: Landmark[] | null
  world?: Landmark[]
  handedness: Handedness
  handScore?: number
  engine?: EngineGesture | null
}

export interface RecordedClip {
  version: 2
  engine: string
  aspect: number
  hz: number
  steps: RecordStep[]
  prepMs: number
  holdMs: number
  frames: RecordedFrame[]
}

export interface RecordProgress { step: number; hold: boolean; leftMs: number }

/** 인식 갱신마다 한 줄씩 받는다. 끝나면 done에 기록을 넘긴다 */
export function startGuidedRecording(
  store: HandStore, meta: { engine: string; aspect: number; hz: number },
  onProgress: (p: RecordProgress | null) => void, done: (clip: RecordedClip) => void,
): () => void {
  const frames: RecordedFrame[] = []
  const start = performance.now()
  const slot = RECORD_PREP_MS + RECORD_HOLD_MS
  const at = (t: number) => {
    const step = Math.min(RECORD_STEPS.length - 1, Math.floor(t / slot))
    const inSlot = t - step * slot
    return { step, hold: inSlot >= RECORD_PREP_MS, leftMs: inSlot >= RECORD_PREP_MS ? slot - inSlot : RECORD_PREP_MS - inSlot }
  }
  store.onPush = (f: HandFrame | null) => {
    const t = performance.now() - start
    if (t >= RECORD_TOTAL_MS) return
    const { step, hold } = at(t)
    frames.push(f
      ? { t, step, hold, landmarks: f.landmarks, world: f.world, handedness: f.handedness, handScore: f.handScore, engine: f.engine }
      : { t, step, hold, landmarks: null, handedness: 'right' })
  }
  const id = window.setInterval(() => {
    const t = performance.now() - start
    if (t < RECORD_TOTAL_MS) return onProgress(at(t))
    stop()
    done({ version: 2, ...meta, steps: RECORD_STEPS, prepMs: RECORD_PREP_MS, holdMs: RECORD_HOLD_MS, frames })
  }, 100)
  function stop() {
    window.clearInterval(id)
    store.onPush = null
    onProgress(null)
  }
  return stop
}
