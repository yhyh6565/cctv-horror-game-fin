// 안내 녹화 평가 (YEO-2701 스파이크): 정답 라벨이 붙은 녹화로 판정 방법별 인식률을 잰다.
// 실행: node scripts/hand-eval.mjs <녹화.json>
import { Debouncer, type EngineGesture } from './handInput'
import { classifyDetail, type Gesture, type ScissorsKind } from './landmarks'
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
  /** 영상 좌표(깊이 z는 MediaPipe 추정)로 굽힘 각 */
  '규칙·영상 좌표': (f, c) => (f.landmarks ? classifyDetail({ lms: f.landmarks, aspect: c.aspect }) : null),
  /** 실제 3D 좌표(미터)로 굽힘 각 */
  '규칙·실제 3D': (f) => (f.world ? classifyDetail({ lms: f.world, aspect: 1 }) : null),
  /** 긴 손가락은 실제 3D, 엄지는 영상 좌표(실시간 판정과 같은 조합, handInput judgePoints) */
  '규칙·손가락 3D+엄지 영상': (f, c) =>
    f.world && f.landmarks ? classifyDetail({ lms: f.world, aspect: 1 }, { lms: f.landmarks, aspect: c.aspect }) : null,
  /** 공식 Gesture Recognizer 기본 손 모양 */
  'Gesture Recognizer': (f) => (f.landmarks ? engineVerdict(f.engine) : null),
}

export interface StepScore {
  step: number
  label: string
  view: string
  frames: number
  lost: number
  /** 평가 프레임(손을 바꾼 뒤, transitionEnds) 중 정답 비율(놓친 프레임은 오답) */
  frameRate: number
  /** 평가 프레임 중 300ms 확정 값이 정답인 비율 */
  committedRate: number
  /** 손을 바꾼 시점부터 정답이 확정될 때까지(ms). 확정 못 하면 null */
  commitMs: number | null
}

const hit = (v: Verdict | null, step: RecordedClip['steps'][number]) =>
  !!v && v.gesture === step.gesture && (step.scissors === null || v.scissors === step.scissors)

/** 규칙 판정들(인식기 고유 판정 제외)로 손 바꾸는 시간의 끝을 찾을 때 쓴다 */
const RULE_METHODS = () => Object.entries(METHODS).filter(([k]) => k.startsWith('규칙')).map(([, m]) => m)

/**
 * 자세마다 손을 다 바꾼 시점(ms, 자세를 넘긴 뒤). 연희는 Space를 먼저 누르고 손을 바꿔서
 * 넘긴 뒤 1~1.7초는 이전 자세가 남아 있다(녹화 2026-12-18). 고정 시간으로 자르면 이 시간이 오답으로 섞인다.
 * 끝 = settleMs 뒤, 규칙 판정 중 하나라도 '이전 자세도, 판정 없음도 아닌 것'을 처음 낸 때.
 * 모든 방법에 같은 시점을 쓴다(방법마다 자르면 늦게 읽는 방법이 덕을 본다).
 * 끝내 바뀌지 않으면 settleMs부터 센다 — 못 읽은 자세가 0%로 드러난다.
 */
export function transitionEnds(clip: RecordedClip): number[] {
  const methods = RULE_METHODS()
  const ends = clip.steps.map(() => Infinity)
  for (const f of clip.frames) {
    if (f.step === null || f.sinceStepMs < clip.settleMs || ends[f.step] !== Infinity) continue
    const prev = clip.steps[f.step - 1]
    const changed = methods.some((m) => {
      const v = m(f, clip)
      return !!v && v.gesture !== 'none' && !(prev && v.gesture === prev.gesture && v.scissors === prev.scissors)
    })
    if (changed) ends[f.step] = f.sinceStepMs
  }
  return ends.map((e) => (e === Infinity ? clip.settleMs : e))
}

export function evaluate(clip: RecordedClip, method: Method, ends = transitionEnds(clip)): StepScore[] {
  const deb = new Debouncer()
  const rows: StepScore[] = clip.steps.map((s, i) => ({
    step: i, label: s.say.split(' · ')[0], view: s.view, frames: 0, lost: 0, frameRate: 0, committedRate: 0, commitMs: null,
  }))
  const committedHits = rows.map(() => 0)
  for (const f of clip.frames) {
    const v = method(f, clip)
    deb.push(v?.gesture ?? 'none', v?.scissors ?? null, f.t)
    if (f.step === null || f.sinceStepMs < ends[f.step]) continue
    const step = clip.steps[f.step]
    const row = rows[f.step]
    const committedOk = hit({ gesture: deb.committed, scissors: deb.committedScissors }, step)
    if (committedOk && row.commitMs === null) row.commitMs = f.sinceStepMs - ends[f.step]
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
  const ends = transitionEnds(clip)
  lines.push(`손 바꾼 시점(자세를 넘긴 뒤 ms): ${ends.map((e) => Math.round(e)).join(', ')}`, '')
  for (const [name, m] of Object.entries(METHODS)) {
    const rows = evaluate(clip, m, ends)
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

const SHORT: Record<string, string> = { rock: 'R', paper: 'P', 'scissors/index-middle': 'S', 'scissors/thumb-index': 'T', none: '.' }

/**
 * 자세별 판정 흐름(같은 판정이 이어진 묶음): R 바위 · P 보 · S 가위(검지·중지) · T 가위(엄지·검지) · . 판정 없음 · x 놓침.
 * `R12@340` = 넘긴 뒤 340ms부터 바위 12프레임. 손 바꾸는 시간과 깜빡임을 구분해 볼 때 쓴다.
 */
export function timeline(clip: RecordedClip, method: Method): string[] {
  const steps = new Map<number, { c: string; t: number }[]>()
  for (const f of clip.frames) {
    if (f.step === null) continue
    const v = method(f, clip)
    const c = v ? SHORT[v.scissors ? `${v.gesture}/${v.scissors}` : v.gesture] : 'x'
    const list = steps.get(f.step) ?? []
    list.push({ c, t: f.sinceStepMs })
    steps.set(f.step, list)
  }
  return [...steps].map(([s, fr]) => {
    const runs: { c: string; n: number; t: number }[] = []
    for (const x of fr) {
      const last = runs[runs.length - 1]
      if (last && last.c === x.c) last.n++
      else runs.push({ c: x.c, n: 1, t: Math.round(x.t) })
    }
    return `${clip.steps[s].say} (${Math.round(fr[fr.length - 1].t)}ms): ${runs.map((r) => `${r.c}${r.n}@${r.t}`).join(' ')}`
  })
}
