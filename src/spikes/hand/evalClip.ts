// 안내 녹화 평가 (YEO-2701 스파이크): 정답 라벨이 붙은 녹화로 판정 방법별 인식률을 잰다.
// 실행: node scripts/hand-eval.mjs <녹화.json>
import { Debouncer, type EngineGesture } from './handInput'
import { classify, type Gesture, type Landmark, type ScissorsKind } from './landmarks'
import type { RecordedClip, RecordedFrame } from './recording'

export type Verdict = { gesture: Gesture; scissors: ScissorsKind | null }
/** 한 프레임 → 손 모양. 판정할 수 없으면(점 없음 등) null = 놓침 */
export type Method = (f: RecordedFrame, clip: RecordedClip) => Verdict | null

/** 공식 Gesture Recognizer 이름 → 우리 손 모양. 엄지·검지 가위는 기본 목록에 없다 */
export const ENGINE_MAP: Record<string, Verdict> = {
  Closed_Fist: { gesture: 'rock', scissors: null },
  Open_Palm: { gesture: 'paper', scissors: null },
  Victory: { gesture: 'scissors', scissors: 'index-middle' },
}
export const engineVerdict = (e: EngineGesture | null | undefined): Verdict =>
  (e && ENGINE_MAP[e.name]) || { gesture: 'none', scissors: null }

export const METHODS: Record<string, Method> = {
  /** 지금 규칙: 영상 좌표(깊이 z는 MediaPipe 추정)로 굽힘 각 */
  '규칙·영상 좌표': (f, c) => (f.landmarks ? classify(f.landmarks, c.aspect) : null),
  /** 같은 규칙을 실제 3D 좌표(미터)에 */
  '규칙·실제 3D': (f) => (f.world ? classify(f.world as Landmark[], 1) : null),
  /** 공식 Gesture Recognizer 기본 손 모양 */
  'Gesture Recognizer': (f) => (f.landmarks ? engineVerdict(f.engine) : null),
}

export interface StepScore {
  step: number
  label: string
  view: string
  frames: number
  lost: number
  /** 평가 프레임(자세를 넘기고 settleMs 뒤) 중 정답 비율(놓친 프레임은 오답) */
  frameRate: number
  /** 평가 프레임 중 300ms 확정 값이 정답인 비율 */
  committedRate: number
  /** 그 자세로 넘긴 순간부터 정답이 확정될 때까지(ms, 손 바꾸는 시간 포함). 확정 못 하면 null */
  commitMs: number | null
}

const hit = (v: Verdict | null, step: RecordedClip['steps'][number]) =>
  !!v && v.gesture === step.gesture && (step.scissors === null || v.scissors === step.scissors)

export function evaluate(clip: RecordedClip, method: Method): StepScore[] {
  const deb = new Debouncer()
  const rows: StepScore[] = clip.steps.map((s, i) => ({
    step: i, label: s.say.split(' · ')[0], view: s.view, frames: 0, lost: 0, frameRate: 0, committedRate: 0, commitMs: null,
  }))
  const committedHits = rows.map(() => 0)
  for (const f of clip.frames) {
    const v = method(f, clip)
    deb.push(v?.gesture ?? 'none', v?.scissors ?? null, f.t)
    if (f.step === null) continue
    const step = clip.steps[f.step]
    const row = rows[f.step]
    const committedOk = hit({ gesture: deb.committed, scissors: deb.committedScissors }, step)
    if (committedOk && row.commitMs === null) row.commitMs = f.sinceStepMs
    if (f.sinceStepMs < clip.settleMs) continue
    row.frames++
    if (!v) row.lost++
    if (hit(v, step)) row.frameRate++
    if (committedOk) committedHits[f.step]++
  }
  rows.forEach((r, i) => {
    r.frameRate = r.frames ? r.frameRate / r.frames : 0
    r.committedRate = r.frames ? committedHits[i] / r.frames : 0
  })
  return rows
}

/** 같은 라벨끼리 묶은 인식률(프레임 가중) */
export function byLabel(rows: StepScore[]) {
  const out = new Map<string, { frames: number; frameHits: number; committedHits: number; lost: number }>()
  for (const r of rows) {
    const o = out.get(r.label) ?? { frames: 0, frameHits: 0, committedHits: 0, lost: 0 }
    o.frames += r.frames
    o.frameHits += r.frameRate * r.frames
    o.committedHits += r.committedRate * r.frames
    o.lost += r.lost
    out.set(r.label, o)
  }
  return out
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** 방법별 표(마크다운) */
export function report(clip: RecordedClip): string {
  const lines: string[] = []
  for (const [name, m] of Object.entries(METHODS)) {
    const rows = evaluate(clip, m)
    lines.push(`### ${name}`, '', '| 모양 | 프레임 인식률 | 확정 유지율 | 놓침 |', '|---|---|---|---|')
    for (const [label, o] of byLabel(rows)) {
      lines.push(`| ${label} | ${pct(o.frameHits / (o.frames || 1))} | ${pct(o.committedHits / (o.frames || 1))} | ${o.lost}/${o.frames} |`)
    }
    lines.push('', '| 구간 | 프레임 | 확정 | 확정까지 |', '|---|---|---|---|')
    for (const r of rows.filter((x) => x.frames > 0)) {
      lines.push(`| ${r.label} · ${r.view} | ${pct(r.frameRate)} | ${pct(r.committedRate)} | ${r.commitMs === null ? '못 함' : `${Math.round(r.commitMs)}ms`} |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}
