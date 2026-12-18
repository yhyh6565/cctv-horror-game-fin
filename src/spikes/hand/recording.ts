// 손 녹화 (YEO-2701 스파이크): R로 시작·끝, 녹화 중 Space(또는 '다음 자세' 버튼)로 안내 순서를 넘긴다.
// 넘긴 순간부터 그 자세가 정답 라벨이 된다. 시간에 묶이지 않아 길이는 자유다.
// 영상은 저장하지 않는다(얼굴이 찍힌다) — 점 21개·실제 3D 좌표·인식기 판정만.
import { RECORD_SETTLE_MS } from './config'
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

/** 각도마다 네 모양을 돈다 — 이웃한 자세의 모양이 달라 확정이 매번 새로 일어난다 */
export const RECORD_STEPS: RecordStep[] = VIEWS.flatMap((view) => POSES.map((p) => ({ ...p, view, say: `${p.say} · ${view}` })))

export interface RecordedFrame {
  /** 녹화 시작부터(ms) */
  t: number
  /** 이때 안내 순서 번호(RECORD_STEPS). 첫 Space 전·마지막 뒤는 null = 평가 안 함 */
  step: number | null
  /** 이 자세로 넘긴 뒤 지난 시간(ms). RECORD_SETTLE_MS 전은 손을 바꾸는 중이라 평가에서 뺀다 */
  sinceStepMs: number
  /** 손을 놓쳤으면 null */
  landmarks: Landmark[] | null
  world?: Landmark[]
  handedness: Handedness
  handScore?: number
  engine?: EngineGesture | null
}

export interface RecordedClip {
  version: 3
  engine: string
  aspect: number
  hz: number
  steps: RecordStep[]
  settleMs: number
  frames: RecordedFrame[]
}

/** 인식 갱신마다 한 줄씩 받는다 */
export class ClipRecorder {
  private frames: RecordedFrame[] = []
  private readonly start = performance.now()
  private stepAt = 0
  /** 지금 안내 순서. null이면 아직 시작 전(started=false) 또는 다 끝남(finished=true) */
  step: number | null = null
  finished = false

  private readonly store: HandStore
  private readonly meta: { engine: string; aspect: number; hz: number }

  constructor(store: HandStore, meta: { engine: string; aspect: number; hz: number }) {
    this.store = store
    this.meta = meta
    store.onPush = (f: HandFrame | null) => {
      const t = this.elapsedMs
      const base = { t, step: this.step, sinceStepMs: t - this.stepAt }
      this.frames.push(f
        ? { ...base, landmarks: f.landmarks, world: f.world, handedness: f.handedness, handScore: f.handScore, engine: f.engine }
        : { ...base, landmarks: null, handedness: 'right' })
    }
  }

  get elapsedMs() { return performance.now() - this.start }
  get frameCount() { return this.frames.length }

  /** 다음 자세로. 마지막 뒤에는 끝남(라벨 없음) */
  next() {
    if (this.finished) return
    const s = this.step === null ? 0 : this.step + 1
    this.stepAt = this.elapsedMs
    if (s >= RECORD_STEPS.length) {
      this.step = null
      this.finished = true
    } else {
      this.step = s
    }
  }

  stop(): RecordedClip {
    this.store.onPush = null
    return { version: 3, ...this.meta, steps: RECORD_STEPS, settleMs: RECORD_SETTLE_MS, frames: this.frames }
  }
}

/** dev 서버에 저장(vite.config.ts handClipSaver). 실패하면 브라우저 내려받기로 대신한다 */
export async function saveClip(clip: RecordedClip): Promise<{ where: string; ok: boolean }> {
  const body = JSON.stringify(clip)
  try {
    const r = await fetch(`/__spike/hand-clip`, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const { absolute } = (await r.json()) as { path: string; absolute: string }
    return { where: absolute, ok: true }
  } catch (e) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }))
    a.download = `hand-clip-${Date.now()}.json`
    a.click()
    return { where: `dev 서버 저장 실패(${(e as Error).message}) — 브라우저 내려받기로 ${a.download}`, ok: false }
  }
}
