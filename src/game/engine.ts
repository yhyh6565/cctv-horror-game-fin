// 게임 진행 엔진 — 판정 표(rules.ts)·장면 전환 표(transitions.ts)·조정값(config.ts)을 읽는 순수 함수.
// step(상태, 사건) → { 상태, 신호 }. 시간도 사건의 t(밀리초)로만 받는다 — 같은 사건열이면 언제나 같은 결과.
// 타이머(손 소실·층 버튼·박자·질문·버티기)는 마감 시각 순서대로 처리하므로, 사건을 얼마나 촘촘히 보내든 결과가 같다.
// 화면은 상태를 읽어 그리고, 신호(effects)로 연출을 건다. 판정에 난수를 쓰지 않는다(PRD §2-4).
import {
  BIND_HIDE_S, DEAD_ABS_CAP_S, DEAD_REACT_S, HAND_LOST_SCARE_S, HAND_LOST_SCRATCH_S, HAND_LOST_WARN_S, HOLD_DROP_IGNORE_MS, HOLD_FAIL_LIMIT,
  HOLD_AWAY_BANG_S, HOLD_TIME_BY_ANSWERS_S, HOLD_TRANSITION_GRACE_S, PANEL_PRESS_HOLD_MS, PANEL_WINDOW_S, QUESTION_TIMEOUT_S,
  STAGE1_FLOORS, STAGE1_ROUNDS, STAGE1_STALL_LOSE_S, STAGE1_STALL_WARN_S, STAGE2_BEAT_S, STAGE2_BEAT_SPEEDUP, STAGE2_DRAW_LIMIT,
} from './config'
import {
  BEAT_MISS_DEATH, DOOR_STAGE_OPEN, doorStageForStage1Losses, judgeRound, questionAfterLoss,
  type GhostAction, type GhostQuestion, type Gesture, type Outcome, type PlayerHand, type ScissorsKind,
} from './rules'
import { findTransition, isEnding, transition, type EndingId, type SceneId, type TriggerId } from './transitions'

const S = 1000

// ---------- 사건(입력) ----------

export type GameEvent =
  /** 시간만 흐름(화면 프레임마다 보내도 되고 안 보내도 된다) */
  | { type: 'tick'; t: number }
  /** 경고 화면 확인 */
  | { type: 'warning-ack'; t: number }
  /** 캘리브레이션 끝: 그 사람의 가위 종류 (§12.4) */
  | { type: 'calibrated'; t: number; scissors: ScissorsKind }
  /** 지금 장면의 연출이 끝남(서술·이동·답 쓰기 등) */
  | { type: 'presented'; t: number }
  /**
   * 손 상태가 바뀜(입력 층이 디바운스까지 마친 값). gesture = 확정된 모양, 모양이 안 읽히면 null.
   * exit = 손이 사라질 때 빠져나간 가장자리(§8: 아래로 빠지면 주머니 동작)
   */
  | { type: 'hand'; t: number; present: boolean; gesture: Gesture | null; exit?: 'bottom' | 'other' }
  /** 검지 끝이 들어가 있는 층 버튼(없으면 null) (§4.1) */
  | { type: 'panel'; t: number; floor: number | null }
  /** 1단계 판 신호(가위, 바위, 보)가 끝남 — 이때부터 손 모양으로 판정 (§6) */
  | { type: 'round-call'; t: number }
  /** 귀신 질문 대답 (§7.2) */
  | { type: 'answer'; t: number; choice: 'truth' | 'lie' }
  /**
   * 검지 끝이 열림 버튼 판정 영역 안(히스테리시스·평활은 입력 층) (§9.3). 판정은 11번에서만 하지만
   * 11번 전에 보낸 마지막 값도 기억해 11번 시작 상태로 쓴다(버튼에 댄 채 카메라가 돈다)
   */
  | { type: 'hold-button'; t: number; inside: boolean }

// ---------- 신호(출력) ----------

export interface RoundLog {
  stage: 1 | 2
  /** 내 손. 박자 미응답·1단계 판 멈춤이면 null(쾅 친 주먹은 기록하지 않는다, §11.1) */
  hand: PlayerHand | null
  ghost: Gesture | null
  action: GhostAction | null
  outcome: Outcome
  /** 패가 된 이유: 2단계 비김 제한·박자 미응답, 1단계 판 멈춤 10초 */
  reason?: 'draw-limit' | 'beat-miss' | 'stall'
}

export type Effect =
  | { type: 'scene'; from: SceneId; to: SceneId; on: TriggerId }
  | { type: 'round'; round: RoundLog }
  | { type: 'floor'; floor: number }
  | { type: 'door'; stage: number }
  | { type: 'red-light'; level: number }
  | { type: 'hand-lost-warning'; on: boolean }
  /** 손 소실 5초 직전: 거울 속 손이 손톱으로 유리를 긁는다 (§11.1 공격 ①) */
  | { type: 'hand-lost-scratch' }
  | { type: 'bound' }
  | { type: 'beat' }
  | { type: 'beat-miss'; count: number }
  | { type: 'hold-drop'; count: number }
  /** 거울 속 손이 유리를 쾅 친다: 1단계 판 멈춤 5·10초(§6), 11번 손끝을 뗀 채 5초마다(§9.3). 연출은 화면 몫 */
  | { type: 'glass-bang'; source: 'stage1-stall' | 'hold-away' }

// ---------- 상태 ----------

export interface GameState {
  t: number
  scene: SceneId
  sceneSince: number
  ending: EndingId | null
  scissors: ScissorsKind | null
  hand: {
    present: boolean
    gesture: Gesture | null
    /** 1·2단계에서 손이 없던 누적 시간(질문·독백 동안 멈춤, 손이 돌아오면 0) (§12.1) */
    lostMs: number
    lostWarned: boolean
    lostScratched: boolean
    /** 아래 가장자리로 빠진 시각(주머니 동작 중) (§8) */
    pocketSince: number | null
  }
  bound: boolean
  floor: number
  doorStage: number
  redLight: number
  rounds: RoundLog[]
  panel: { floor: number | null; since: number; pressedFloor: number | null }
  /** callAt = 판 신호 시각(판이 열려 있으면), stallWarned = 5초 쾅을 쳤나 (§6) */
  stage1: { played: number; losses: number; callAt: number | null; stallWarned: boolean }
  stage2: {
    losses: number
    drawStreak: number
    misses: number
    nextBeatAt: number | null
    beat: { at: number; handSeenAt: number | null } | null
  }
  question: GhostQuestion | null
  /** 1·2번째 질문에 진실로 대답한 횟수 → 11번 버티는 시간 (§9.3) */
  answers: number
  /** 3번에 어느 단계에서 왔나 (§3) */
  origin: 1 | 2 | null
  /** 입력 층이 마지막으로 보낸 열림 버튼 안/밖(장면 무관) */
  holdButtonInside: boolean
  hold: {
    requiredMs: number
    heldMs: number
    inside: boolean
    /** 손끝이 버튼 밖에 있기 시작한 시각(장면 시작부터 안 댄 경우 포함). 안에 있으면 null */
    outsideSince: number | null
    /** 이번 이탈의 500ms 유효 이탈을 이미 셌나(처음부터 안 댄 경우는 세지 않으므로 true로 시작) */
    dropCounted: boolean
    /** 이번 이탈 동안 5초마다 친 쾅 횟수 */
    awayBangs: number
    drops: number
  }
}

export function createGame(t = 0): GameState {
  return {
    t,
    scene: 'warning',
    sceneSince: t,
    ending: null,
    scissors: null,
    hand: { present: false, gesture: null, lostMs: 0, lostWarned: false, lostScratched: false, pocketSince: null },
    bound: false,
    floor: STAGE1_FLOORS[0],
    doorStage: 0,
    redLight: 0,
    rounds: [],
    panel: { floor: null, since: t, pressedFloor: null },
    stage1: { played: 0, losses: 0, callAt: null, stallWarned: false },
    stage2: { losses: 0, drawStreak: 0, misses: 0, nextBeatAt: null, beat: null },
    question: null,
    answers: 0,
    origin: null,
    holdButtonInside: false,
    hold: { requiredMs: 0, heldMs: 0, inside: false, outsideSince: null, dropCounted: false, awayBangs: 0, drops: 0 },
  }
}

export interface StepResult {
  state: GameState
  effects: Effect[]
}

/** 손 소실 타이머가 도는 장면: 1·2단계 가위바위보 중만 (§12.1) */
const HAND_LOST_SCENES: readonly SceneId[] = ['stage1', 'stage2']

/** 박자 간격: 연속 비김마다 배율을 곱한다 (§7, (제안) §19-5) */
export function beatIntervalMs(drawStreak: number): number {
  return STAGE2_BEAT_S * S * STAGE2_BEAT_SPEEDUP ** drawStreak
}

export function step(prev: GameState, ev: GameEvent): StepResult {
  if (ev.t < prev.t) throw new Error(`시간이 거꾸로 감: ${prev.t} → ${ev.t}`)
  if (prev.ending) return { state: prev, effects: [] } // 엔딩은 끝 상태 (§4)
  const s = structuredClone(prev)
  const fx: Effect[] = []
  // 사건과 같은 시각에 닿은 마감은 사건 다음에 처리한다: 마감 순간에 온 입력은 늦지 않았다(§7.2 "넘기면")
  advance(s, ev.t, fx, true)
  if (!s.ending) handle(s, ev, fx)
  advance(s, ev.t, fx)
  return { state: s, effects: fx }
}

/** 사건열을 처음부터 돌린다(재생·테스트용) */
export function run(events: readonly GameEvent[], start: GameState = createGame()): StepResult {
  let state = start
  const effects: Effect[] = []
  for (const ev of events) {
    const r = step(state, ev)
    state = r.state
    effects.push(...r.effects)
  }
  return { state, effects }
}

// ---------- 장면 전환 ----------

function go(s: GameState, on: TriggerId, fx: Effect[]): void {
  const from = s.scene
  const to = transition(from, on)
  s.scene = to
  s.sceneSince = s.t
  fx.push({ type: 'scene', from, to, on })
  if (isEnding(to)) {
    s.ending = to
    return
  }
  enter(s, fx)
}

/** 바깥 사건이 부른 전환: 표에 없으면 아무 일도 없다 */
function tryGo(s: GameState, on: TriggerId, fx: Effect[]): void {
  if (findTransition(s.scene, on) !== null) go(s, on, fx)
}

function enter(s: GameState, fx: Effect[]): void {
  switch (s.scene) {
    case 'boarding':
      s.panel = { floor: null, since: s.t, pressedFloor: null }
      break
    case 'stage1':
      s.stage1.callAt = null
      break
    case 'no13':
      s.doorStage = DOOR_STAGE_OPEN
      fx.push({ type: 'door', stage: DOOR_STAGE_OPEN })
      break
    case 'stage2':
      s.stage2.beat = null
      s.stage2.nextBeatAt = s.t + beatIntervalMs(s.stage2.drawStreak)
      break
    case 'question':
      s.question = questionAfterLoss(s.stage2.losses)
      break
    case 'no11':
      s.hold = {
        requiredMs: HOLD_TIME_BY_ANSWERS_S[s.answers] * S,
        heldMs: 0,
        inside: s.holdButtonInside,
        // 처음 손끝을 대기 전: 500ms 유효 이탈로는 세지 않고, 그레이스 뒤 5초마다 쾅만 센다 (§9.3)
        outsideSince: s.holdButtonInside ? null : s.t,
        dropCounted: true,
        awayBangs: 0,
        drops: 0,
      }
      break
  }
}

// ---------- 시간 ----------

type TimerKind =
  | 'panel-close' | 'panel-press' | 'lost-warn' | 'lost-scratch' | 'lost-scare' | 'beat' | 'beat-miss' | 'question-timeout'
  | 'hold-complete' | 'hold-drop' | 'hold-away-bang' | 'stage1-stall-warn' | 'stage1-stall-lose'

/**
 * 마감이 같은 시각이면 앞에 있는 것이 먼저 (제안, PRD §19-12):
 * 움직이기 시작한 순간에는 버튼이 반응하지 않는다(§4.1). 박자 미응답·1단계 판 멈춤 패가 손 소실 점프스케어보다 먼저(덜 가혹한 쪽, §2-6).
 */
const TIMER_ORDER: readonly TimerKind[] = [
  'panel-close', 'panel-press', 'beat-miss', 'stage1-stall-lose', 'lost-scare', 'lost-scratch', 'lost-warn', 'stage1-stall-warn',
  'beat', 'question-timeout', 'hold-drop', 'hold-away-bang', 'hold-complete',
]

function timers(s: GameState): { kind: TimerKind; at: number }[] {
  const out: { kind: TimerKind; at: number }[] = []
  const h = s.hand
  if (HAND_LOST_SCENES.includes(s.scene) && !h.present) {
    if (!h.lostWarned) out.push({ kind: 'lost-warn', at: s.t + HAND_LOST_WARN_S * S - h.lostMs })
    if (!h.lostScratched) out.push({ kind: 'lost-scratch', at: s.t + HAND_LOST_SCRATCH_S * S - h.lostMs })
    out.push({ kind: 'lost-scare', at: s.t + HAND_LOST_SCARE_S * S - h.lostMs })
  }
  switch (s.scene) {
    case 'boarding':
      out.push({ kind: 'panel-close', at: s.sceneSince + PANEL_WINDOW_S * S })
      if (s.panel.floor !== null) out.push({ kind: 'panel-press', at: s.panel.since + PANEL_PRESS_HOLD_MS })
      break
    case 'stage2': {
      const { beat, nextBeatAt } = s.stage2
      if (beat) {
        const at = beat.handSeenAt === null ? beat.at + DEAD_ABS_CAP_S * S : beat.handSeenAt + DEAD_REACT_S * S
        out.push({ kind: 'beat-miss', at })
      } else if (nextBeatAt !== null) {
        out.push({ kind: 'beat', at: nextBeatAt })
      }
      break
    }
    case 'stage1': {
      const { callAt, stallWarned } = s.stage1
      if (callAt === null) break
      if (!stallWarned) out.push({ kind: 'stage1-stall-warn', at: callAt + STAGE1_STALL_WARN_S * S })
      out.push({ kind: 'stage1-stall-lose', at: callAt + STAGE1_STALL_LOSE_S * S })
      break
    }
    case 'question':
      out.push({ kind: 'question-timeout', at: s.sceneSince + QUESTION_TIMEOUT_S * S })
      break
    case 'no11': {
      const hd = s.hold
      if (hd.inside) out.push({ kind: 'hold-complete', at: s.t + hd.requiredMs - hd.heldMs })
      else if (hd.outsideSince !== null) {
        // 그레이스 안의 이탈 시간은 세지 않는다
        const from = Math.max(hd.outsideSince, s.sceneSince + HOLD_TRANSITION_GRACE_S * S)
        if (!hd.dropCounted) out.push({ kind: 'hold-drop', at: from + HOLD_DROP_IGNORE_MS })
        out.push({ kind: 'hold-away-bang', at: from + HOLD_AWAY_BANG_S * S * (hd.awayBangs + 1) })
      }
      break
    }
  }
  return out
}

/** 시각 t까지(before면 t 직전까지) 마감이 온 타이머를 시각 순서대로 처리한다 */
function advance(s: GameState, t: number, fx: Effect[], before = false): void {
  for (;;) {
    if (s.ending) return
    const due = timers(s)
      .filter((x) => (before ? x.at < t : x.at <= t))
      .sort((a, b) => a.at - b.at || TIMER_ORDER.indexOf(a.kind) - TIMER_ORDER.indexOf(b.kind))[0]
    if (!due) break
    flow(s, Math.max(due.at, s.t))
    fire(s, due.kind, fx)
  }
  flow(s, t)
}

/** 시간을 흘리며 누적값을 더한다 */
function flow(s: GameState, to: number): void {
  const dt = to - s.t
  if (dt <= 0) return
  if (HAND_LOST_SCENES.includes(s.scene) && !s.hand.present) s.hand.lostMs += dt
  if (s.scene === 'no11' && s.hold.inside) s.hold.heldMs += dt
  s.t = to
}

function fire(s: GameState, kind: TimerKind, fx: Effect[]): void {
  switch (kind) {
    case 'panel-close':
      go(s, 'panel-window-closed', fx)
      break
    case 'panel-press':
      s.panel.pressedFloor = s.panel.floor
      go(s, 'panel-pressed', fx)
      break
    case 'lost-warn':
      s.hand.lostWarned = true
      fx.push({ type: 'hand-lost-warning', on: true })
      break
    case 'lost-scratch':
      s.hand.lostScratched = true
      fx.push({ type: 'hand-lost-scratch' })
      break
    case 'lost-scare':
      go(s, 'hand-lost-scare', fx)
      break
    case 'beat': {
      s.stage2.nextBeatAt = null
      s.stage2.beat = { at: s.t, handSeenAt: s.hand.present ? s.t : null }
      fx.push({ type: 'beat' })
      tryJudgeStage2(s, fx)
      break
    }
    case 'beat-miss':
      beatMiss(s, fx)
      break
    case 'question-timeout':
      go(s, 'question-timeout', fx)
      break
    case 'hold-complete':
      go(s, 'hold-complete', fx)
      break
    case 'hold-drop':
      s.hold.dropCounted = true
      holdDrop(s, fx)
      break
    case 'hold-away-bang':
      s.hold.awayBangs += 1
      fx.push({ type: 'glass-bang', source: 'hold-away' })
      holdDrop(s, fx)
      break
    case 'stage1-stall-warn':
      s.stage1.stallWarned = true
      fx.push({ type: 'glass-bang', source: 'stage1-stall' })
      break
    case 'stage1-stall-lose':
      stage1Stall(s, fx)
      break
  }
}

/** 11번 유효 이탈 1회. 누적 HOLD_FAIL_LIMIT회면 99번 (§9.3) */
function holdDrop(s: GameState, fx: Effect[]): void {
  s.hold.drops += 1
  fx.push({ type: 'hold-drop', count: s.hold.drops })
  if (s.hold.drops >= HOLD_FAIL_LIMIT) go(s, 'hold-fail-limit', fx)
}

// ---------- 사건 처리 ----------

function handle(s: GameState, ev: GameEvent, fx: Effect[]): void {
  switch (ev.type) {
    case 'tick':
      return
    case 'warning-ack':
      tryGo(s, 'warning-ack', fx)
      return
    case 'calibrated':
      if (s.scene !== 'calibration') return
      s.scissors = ev.scissors
      go(s, 'calibrated', fx)
      return
    case 'presented':
      if (s.scene === 'no3') go(s, s.origin === 1 ? 'to-stairs' : 'to-hold-button', fx)
      else tryGo(s, 'presented', fx)
      return
    case 'hand':
      onHand(s, ev.present, ev.gesture, ev.exit, fx)
      return
    case 'panel':
      if (s.scene !== 'boarding' || ev.floor === s.panel.floor) return
      s.panel.floor = ev.floor
      s.panel.since = s.t
      return
    case 'round-call':
      if (s.scene !== 'stage1' || s.stage1.callAt !== null) return
      s.stage1.callAt = s.t
      s.stage1.stallWarned = false
      tryJudgeStage1(s, fx)
      return
    case 'answer':
      onAnswer(s, ev.choice, fx)
      return
    case 'hold-button':
      onHoldButton(s, ev.inside)
      return
  }
}

function onHand(s: GameState, present: boolean, gesture: Gesture | null, exit: 'bottom' | 'other' | undefined, fx: Effect[]): void {
  const h = s.hand
  const wasPresent = h.present
  h.present = present
  h.gesture = present ? gesture : null

  if (wasPresent && !present) {
    // §8: 1·2단계에서 아래 가장자리로 빠지면 주머니 동작. 다른 방향이면 일반 손 소실
    h.pocketSince = exit === 'bottom' && HAND_LOST_SCENES.includes(s.scene) ? s.t : null
  }
  if (!wasPresent && present) {
    // §12.1: 손 복귀 → 경고 해제, 타이머 초기화
    if (h.lostWarned) fx.push({ type: 'hand-lost-warning', on: false })
    h.lostMs = 0
    h.lostWarned = false
    h.lostScratched = false
    // §8: BIND_HIDE_S 뒤에 돌아오면 묶인 손. 그 전이면 묶이지 않는다. 묶음은 되돌리지 않는다
    if (h.pocketSince !== null && !s.bound && s.t - h.pocketSince >= BIND_HIDE_S * S) {
      s.bound = true
      fx.push({ type: 'bound' })
    }
    h.pocketSince = null
    if (s.scene === 'stage2' && s.stage2.beat && s.stage2.beat.handSeenAt === null) s.stage2.beat.handSeenAt = s.t
  }

  if (s.scene === 'stage1') tryJudgeStage1(s, fx)
  else if (s.scene === 'stage2') tryJudgeStage2(s, fx)
}

/** 판정할 수 있는 내 손: 손이 있고, 묶였거나 모양이 확정됨. 묶은 뒤에는 모양 인식을 쓰지 않는다 (§8) */
function currentHand(s: GameState): PlayerHand | null {
  if (!s.hand.present) return null
  return s.bound ? 'scissors-bound' : s.hand.gesture
}

// §6 1단계
function tryJudgeStage1(s: GameState, fx: Effect[]): void {
  if (s.stage1.callAt === null) return
  const hand = currentHand(s)
  if (hand === null) return
  const row = judgeRound(hand)
  endStage1Round(s, { stage: 1, hand, ghost: row.ghost, action: row.action, outcome: row.outcome }, fx)
}

/** 판이 열린 뒤 STAGE1_STALL_LOSE_S 동안 확정 모양이 없으면 그 판은 패 (§6) */
function stage1Stall(s: GameState, fx: Effect[]): void {
  fx.push({ type: 'glass-bang', source: 'stage1-stall' })
  endStage1Round(s, { stage: 1, hand: null, ghost: null, action: null, outcome: 'lose', reason: 'stall' }, fx)
}

function endStage1Round(s: GameState, round: RoundLog, fx: Effect[]): void {
  s.stage1.callAt = null
  s.rounds.push(round)
  fx.push({ type: 'round', round })

  if (round.outcome === 'win') {
    s.origin = 1
    go(s, 'stage1-win', fx)
    return
  }
  s.stage1.played += 1
  s.floor = STAGE1_FLOORS[s.stage1.played]
  fx.push({ type: 'floor', floor: s.floor })
  if (round.outcome === 'lose') {
    s.stage1.losses += 1
    s.doorStage = doorStageForStage1Losses(s.stage1.losses)
    fx.push({ type: 'door', stage: s.doorStage })
  }
  if (s.stage1.played >= STAGE1_ROUNDS) go(s, 'stage1-no-win', fx)
}

// §7.1 2단계
function tryJudgeStage2(s: GameState, fx: Effect[]): void {
  if (!s.stage2.beat) return
  const hand = currentHand(s)
  if (hand === null) return
  s.stage2.beat = null
  const row = judgeRound(hand)
  const st = s.stage2

  if (row.outcome === 'win') {
    record(s, { stage: 2, hand, ghost: row.ghost, action: row.action, outcome: 'win' }, fx)
    s.origin = 2
    go(s, 'stage2-win', fx)
    return
  }
  if (row.outcome === 'draw') {
    st.drawStreak += 1
    if (st.drawStreak <= STAGE2_DRAW_LIMIT) {
      record(s, { stage: 2, hand, ghost: row.ghost, action: row.action, outcome: 'draw' }, fx)
      st.nextBeatAt = s.t + beatIntervalMs(st.drawStreak)
      return
    }
    // 세 번째 연속 보: 귀신이 판정승으로 가져간다
    record(s, { stage: 2, hand, ghost: row.ghost, action: row.action, outcome: 'lose', reason: 'draw-limit' }, fx)
    stage2Lose(s, fx)
    return
  }
  record(s, { stage: 2, hand, ghost: row.ghost, action: row.action, outcome: 'lose' }, fx)
  stage2Lose(s, fx)
}

function beatMiss(s: GameState, fx: Effect[]): void {
  s.stage2.beat = null
  s.stage2.misses += 1
  fx.push({ type: 'beat-miss', count: s.stage2.misses })
  record(s, { stage: 2, hand: null, ghost: null, action: null, outcome: 'lose', reason: 'beat-miss' }, fx)
  // §7.1: 첫 번째는 경고와 함께 패, 두 번째는 사망
  if (s.stage2.misses >= BEAT_MISS_DEATH) go(s, 'beat-miss-twice', fx)
  else stage2Lose(s, fx)
}

function stage2Lose(s: GameState, fx: Effect[]): void {
  s.stage2.losses += 1
  s.stage2.drawStreak = 0
  s.redLight = s.stage2.losses
  fx.push({ type: 'red-light', level: s.redLight })
  go(s, 'stage2-lose', fx)
}

function record(s: GameState, round: RoundLog, fx: Effect[]): void {
  s.rounds.push(round)
  fx.push({ type: 'round', round })
}

// §7.2 질문
function onAnswer(s: GameState, choice: 'truth' | 'lie', fx: Effect[]): void {
  if (s.scene !== 'question' || !s.question) return
  if (s.question.kind === 'any') {
    go(s, 'answer-third', fx)
    return
  }
  if (choice === 'truth') {
    s.answers += 1
    go(s, 'answer-truth', fx)
  } else {
    go(s, 'answer-lie', fx)
  }
}

// §9.3 11번
function onHoldButton(s: GameState, inside: boolean): void {
  s.holdButtonInside = inside
  if (s.scene !== 'no11') return
  const hd = s.hold
  if (inside === hd.inside) return
  hd.inside = inside
  if (inside) {
    // 무시할 만큼 짧은 이탈은 버틴 것으로 센다
    if (hd.outsideSince !== null && !hd.dropCounted) hd.heldMs += s.t - hd.outsideSince
    hd.outsideSince = null
  } else {
    hd.outsideSince = s.t
    hd.dropCounted = false
    hd.awayBangs = 0
  }
}
