// 게임 진행 엔진 — 판정 표(rules.ts)·장면 전환 표(transitions.ts)·조정값(config.ts)을 읽는 순수 함수.
// step(상태, 닫힌 동시각 사건 묶음) → { 상태, 신호 }. 시간은 사건의 t(밀리초)로만 받는다.
// 화면은 상태를 읽어 그리고, 신호(effects)로 연출을 건다. 판정에 난수를 쓰지 않는다(PRD §2-4).
import {
  BIND_HIDE_S, DEAD_ABS_CAP_S, DEAD_REACT_S, HAND_LOST_SCARE_S, HAND_LOST_SCRATCH_S, HAND_LOST_WARN_S, HOLD_DROP_IGNORE_MS, HOLD_FAIL_LIMIT,
  HOLD_AWAY_BANG_S, HOLD_TIME_BY_ANSWERS_S, HOLD_TRANSITION_GRACE_S, PANEL_PRESS_HOLD_MS, PANEL_WINDOW_S, QUESTION_TIMEOUT_S,
  STAGE1_FLOORS, STAGE1_HOLD_S, STAGE1_ROUNDS, STAGE1_STALL_LOSE_S, STAGE1_STALL_WARN_S, STAGE2_BEAT_S, STAGE2_BEAT_SPEEDUP, STAGE2_DRAW_LIMIT,
} from './config'
import {
  BEAT_MISS_DEATH, doorStageForStage1Losses, judgeRound, questionAfterLoss,
  type DuelDoorStage, type GhostAction, type GhostQuestion, type Gesture, type Outcome, type PlayerHand, type ScissorsKind,
} from './rules'
import { findTransition, isEnding, transition, type EndingId, type SceneId, type TriggerId } from './transitions'

const S = 1000

// ---------- 사건(입력) ----------

export type GameEvent =
  /** 입력이 없어도 활성 시계를 전진시킨다. 같은 t의 입력과 함께 보낸다. */
  | { type: 'tick'; t: number }
  /** 경고 화면 확인 */
  | { type: 'warning-ack'; t: number }
  /** 캘리브레이션 끝: 그 사람의 가위 종류 (§12.4) */
  | { type: 'calibrated'; t: number; scissors: ScissorsKind }
  /** 지금 장면의 연출이 끝남(서술·이동·답 쓰기 등) */
  | { type: 'presented'; t: number }
  /**
   * gesture는 디바운스를 마친 수, candidate는 현재 후보 수. 둘 다 모양이 없으면 null.
   * candidate 생략은 gesture와 같은 수라는 뜻이다.
   * exit = 손이 사라질 때 빠져나간 가장자리(§8: 아래로 빠지면 주머니 동작)
   */
  | { type: 'hand'; t: number; present: boolean; gesture: Gesture | null; candidate?: Gesture | null; exit?: 'bottom' | 'other' }
  /** 검지 끝이 들어가 있는 층 버튼(없으면 null) (§4.1) */
  | { type: 'panel'; t: number; floor: number | null }
  /** 1단계 수 고르기가 실제로 시작됨 (§6) */
  | { type: 'round-call'; t: number }
  /** 질문·선택지·시계가 함께 보이고 응답할 수 있게 됨 (§7.2) */
  | { type: 'question-ready'; t: number }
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
  | { type: 'door'; stage: DuelDoorStage }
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
    candidate: Gesture | null
    /** 감시 중 손이 사라진 절대 시각. 판 사이에는 null이다. */
    lostSince: number | null
    /** t까지의 소실 시간. 질문·독백 동안 멈추고 새 대결에서 0. */
    lostMs: number
    lostWarned: boolean
    lostScratched: boolean
    /** 아래 가장자리로 빠진 시각(주머니 동작 중) (§8) */
    pocketSince: number | null
  }
  bound: boolean
  floor: number
  doorStage: DuelDoorStage
  redLight: number
  rounds: RoundLog[]
  panel: { floor: number | null; since: number; pressedFloor: number | null }
  /** callAt = 수 고르기 시작 시각. stallWarned = 5초 재촉 시각을 처리했나. */
  stage1: { played: number; losses: number; callAt: number | null; stallWarned: boolean; held: PlayerHand | null; heldSince: number | null }
  stage2: {
    losses: number
    drawStreak: number
    misses: number
    nextBeatAt: number | null
    beat: { at: number; handSeenAt: number | null } | null
  }
  question: GhostQuestion | null
  questionReadyAt: number | null
  /** 1·2번째 질문에 진실로 대답한 횟수 → 11번 버티는 시간 (§9.3) */
  answers: number
  /** 3번에 어느 단계에서 왔나 (§3) */
  origin: 1 | 2 | null
  /** 입력 층이 마지막으로 보낸 열림 버튼 안/밖(장면 무관) */
  holdButtonInside: boolean
  hold: {
    requiredMs: number
    heldMs: number
    /** 접촉의 절대 마감. 잠정 이탈 동안 보존하고 유효 이탈이 확정되면 비운다. */
    completeAt: number | null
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
    hand: { present: false, gesture: null, candidate: null, lostSince: null, lostMs: 0, lostWarned: false, lostScratched: false, pocketSince: null },
    bound: false,
    floor: STAGE1_FLOORS[0],
    doorStage: 0,
    redLight: 0,
    rounds: [],
    panel: { floor: null, since: t, pressedFloor: null },
    stage1: { played: 0, losses: 0, callAt: null, stallWarned: false, held: null, heldSince: null },
    stage2: { losses: 0, drawStreak: 0, misses: 0, nextBeatAt: null, beat: null },
    question: null,
    questionReadyAt: null,
    answers: 0,
    origin: null,
    holdButtonInside: false,
    hold: { requiredMs: 0, heldMs: 0, completeAt: null, inside: false, outsideSince: null, dropCounted: false, awayBangs: 0, drops: 0 },
  }
}

export interface StepResult {
  state: GameState
  effects: Effect[]
}

/** 1단계 입력 창 또는 2단계 박자 대기·반응. */
function tracksLostHand(s: GameState): boolean {
  return s.scene === 'stage2' || s.scene === 'stage1' && s.stage1.callAt !== null
}

/** 박자 간격: 연속 비김마다 배율을 곱한다 (§7, (제안) §19-5) */
export function beatIntervalMs(drawStreak: number): number {
  return Math.round(STAGE2_BEAT_S * S * STAGE2_BEAT_SPEEDUP ** drawStreak)
}

/**
 * 한 시각의 모든 입력을 모은 뒤 한 번 호출한다. 같은 종류 표본은 배열에서 마지막 것,
 * 선택은 처음 것을 쓴다. 단일 사건도 닫힌 묶음이다. 호출자가 확정한 시각을 다시 열지 않는다.
 */
export function step(prev: GameState, input: GameEvent | readonly GameEvent[]): StepResult {
  const events = 'type' in input ? [input] : input
  if (events.length === 0) return { state: prev, effects: [] }
  const t = events[0].t
  if (!Number.isFinite(t) || t < prev.t) throw new Error(`잘못된 시각: ${prev.t} → ${t}`)
  if (events.some(event => event.t !== t)) throw new Error('한 시각의 사건만 함께 확정할 수 있다')
  if (prev.ending) return { state: prev, effects: [] } // 엔딩은 끝 상태 (§4)
  const s = structuredClone(prev)
  const fx: Effect[] = []
  advance(s, t, fx, [])
  const scene = s.scene
  const roundWasOpen = s.stage1.callAt !== null
  advance(s, t, fx, BEFORE_INPUT_TIMERS)
  if (!s.ending) handleInputs(s, events, scene, roundWasOpen, fx)
  advance(s, t, fx)
  return { state: s, effects: fx }
}

/** 시간순 재생. 연속된 동시각 사건은 한 묶음으로 확정한다. */
export function run(events: readonly GameEvent[], start: GameState = createGame()): StepResult {
  let state = start
  const effects: Effect[] = []
  for (let i = 0; i < events.length;) {
    let end = i + 1
    while (end < events.length && events[end].t === events[i].t) end++
    const r = step(state, events.slice(i, end))
    state = r.state
    effects.push(...r.effects)
    i = end
  }
  return { state, effects }
}

// ---------- 장면 전환 ----------

function go(s: GameState, on: TriggerId, fx: Effect[]): void {
  const from = s.scene
  const to = transition(from, on)
  if (tracksLostHand(s)) stopHandWatch(s, fx)
  if (from === 'question') s.questionReadyAt = null
  s.scene = to
  s.sceneSince = s.t
  fx.push({ type: 'scene', from, to, on })
  if (isEnding(to)) {
    s.ending = to
    return
  }
  enter(s)
}

/** 바깥 사건이 부른 전환: 표에 없으면 아무 일도 없다 */
function tryGo(s: GameState, on: TriggerId, fx: Effect[]): void {
  if (findTransition(s.scene, on) !== null) go(s, on, fx)
}

function enter(s: GameState): void {
  switch (s.scene) {
    case 'boarding':
      s.panel = { floor: null, since: s.t, pressedFloor: null }
      break
    case 'stage1':
      s.stage1.callAt = null
      break
    case 'stage2':
      startHandWatch(s)
      s.stage2.beat = null
      s.stage2.nextBeatAt = s.t + beatIntervalMs(s.stage2.drawStreak)
      break
    case 'question':
      s.question = questionAfterLoss(s.stage2.losses)
      break
    case 'no11': {
      const requiredMs = HOLD_TIME_BY_ANSWERS_S[s.answers] * S
      s.hold = {
        requiredMs,
        heldMs: 0,
        completeAt: s.holdButtonInside ? s.t + requiredMs : null,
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
}

// ---------- 시간 ----------

type TimerKind =
  | 'panel-close' | 'panel-press' | 'lost-warn' | 'lost-scratch' | 'lost-scare' | 'beat' | 'beat-miss' | 'question-timeout'
  | 'hold-complete' | 'hold-drop' | 'hold-away-bang' | 'stage1-stall-warn' | 'stage1-stall-lose' | 'stage1-hold'

// 같은 t에서 직전 상태로 이미 채운 조건, 최신 입력, 나머지 마감 순 (플레이 설계 #clock).
const BEFORE_INPUT_TIMERS: readonly TimerKind[] = [
  'hold-complete', 'panel-close', 'panel-press', 'stage1-hold', 'hold-drop', 'hold-away-bang',
]
const TIMER_ORDER: readonly TimerKind[] = [
  ...BEFORE_INPUT_TIMERS, 'beat-miss', 'stage1-stall-lose', 'lost-scare',
  'lost-scratch', 'lost-warn', 'stage1-stall-warn', 'beat', 'question-timeout',
]

function timers(s: GameState): { kind: TimerKind; at: number }[] {
  const out: { kind: TimerKind; at: number }[] = []
  const h = s.hand
  if (h.lostSince !== null) {
    if (!h.lostWarned) out.push({ kind: 'lost-warn', at: h.lostSince + HAND_LOST_WARN_S * S })
    if (!h.lostScratched) out.push({ kind: 'lost-scratch', at: h.lostSince + HAND_LOST_SCRATCH_S * S })
    out.push({ kind: 'lost-scare', at: h.lostSince + HAND_LOST_SCARE_S * S })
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
      const { callAt, stallWarned, held, heldSince } = s.stage1
      if (callAt === null) break
      if (!stallWarned) out.push({ kind: 'stage1-stall-warn', at: callAt + STAGE1_STALL_WARN_S * S })
      out.push({ kind: 'stage1-stall-lose', at: callAt + STAGE1_STALL_LOSE_S * S })
      if (heldSince !== null && held === currentHand(s)) {
        out.push({ kind: 'stage1-hold', at: Math.max(s.t, heldSince + STAGE1_HOLD_S * S) })
      }
      break
    }
    case 'question':
      if (s.questionReadyAt !== null) out.push({ kind: 'question-timeout', at: s.questionReadyAt + QUESTION_TIMEOUT_S * S })
      break
    case 'no11': {
      const hd = s.hold
      if (hd.inside && hd.completeAt !== null) out.push({ kind: 'hold-complete', at: hd.completeAt })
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

/** 앞선 마감은 모두 처리하고, t의 마감은 이 단계에서 허용된 것만 처리한다. */
function advance(s: GameState, t: number, fx: Effect[], allowedAtT = TIMER_ORDER): void {
  for (;;) {
    if (s.ending) return
    const due = timers(s)
      .filter(({ at, kind }) => at < t || at === t && allowedAtT.includes(kind))
      .sort((a, b) => a.at - b.at || TIMER_ORDER.indexOf(a.kind) - TIMER_ORDER.indexOf(b.kind))[0]
    if (!due) break
    flow(s, Math.max(due.at, s.t))
    fire(s, due.kind, fx)
  }
  flow(s, t)
}

/** 중간 프레임 수와 무관하도록 고정된 시작점·마감으로 경과를 계산한다. */
function flow(s: GameState, to: number): void {
  if (s.hand.lostSince !== null) s.hand.lostMs = to - s.hand.lostSince
  if (s.scene === 'no11' && s.hold.inside && s.hold.completeAt !== null) {
    s.hold.heldMs = s.hold.requiredMs - (s.hold.completeAt - to)
  }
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
      s.hold.heldMs = s.hold.requiredMs
      go(s, 'hold-complete', fx)
      break
    case 'hold-drop':
      s.hold.dropCounted = true
      s.hold.completeAt = null
      holdDrop(s, fx)
      break
    case 'hold-away-bang':
      s.hold.awayBangs += 1
      fx.push({ type: 'glass-bang', source: 'hold-away' })
      holdDrop(s, fx)
      break
    case 'stage1-stall-warn':
      s.stage1.stallWarned = true
      if (!s.hand.lostWarned) fx.push({ type: 'glass-bang', source: 'stage1-stall' })
      break
    case 'stage1-stall-lose':
      if (!judgeStage1(s, fx)) stage1Stall(s, fx)
      break
    case 'stage1-hold':
      judgeStage1(s, fx)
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

const INPUT_ORDER: readonly GameEvent['type'][] = [
  'round-call', 'hand', 'panel', 'hold-button', 'warning-ack', 'calibrated', 'presented', 'question-ready', 'answer',
]

function handleInputs(s: GameState, events: readonly GameEvent[], scene: SceneId, roundWasOpen: boolean, fx: Effect[]): void {
  const inputs = new Map<GameEvent['type'], GameEvent>()
  for (const event of events) {
    if (event.type === 'hand' || event.type === 'panel' || event.type === 'hold-button' || !inputs.has(event.type)) {
      inputs.set(event.type, event)
    }
  }
  // 2단계 감시가 열리는 정각의 손 표본도 새 대결에 속한다.
  const opensStage2 = inputs.has('presented') && findTransition(s.scene, 'presented') === 'stage2'
  for (const type of INPUT_ORDER) {
    const event = inputs.get(type)
    if (!event || s.ending || type === 'hand' && opensStage2) continue
    // 물리 손 상태는 계속 갱신하되, 새 장면·새 판에 직전 창의 선택이 넘어가지 않게 한다.
    if (type !== 'hand' && (s.scene !== scene || type === 'round-call' && roundWasOpen)) continue
    handle(s, event, fx)
    if (type === 'presented' && opensStage2) {
      const hand = inputs.get('hand')
      if (hand) handle(s, hand, fx)
    }
  }
}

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
      onHand(s, ev, fx)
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
      startHandWatch(s)
      updateStage1Hold(s)
      return
    case 'question-ready':
      if (s.scene === 'question') s.questionReadyAt ??= s.t
      return
    case 'answer':
      onAnswer(s, ev.choice, fx)
      return
    case 'hold-button':
      onHoldButton(s, ev.inside)
      return
  }
}

function startHandWatch(s: GameState): void {
  s.hand.lostMs = 0
  s.hand.lostSince = s.hand.present ? null : s.t
}

function stopHandWatch(s: GameState, fx: Effect[]): void {
  if (s.hand.lostWarned) fx.push({ type: 'hand-lost-warning', on: false })
  s.hand.lostSince = null
  s.hand.lostWarned = false
  s.hand.lostScratched = false
  s.hand.pocketSince = null
}

function onHand(s: GameState, event: Extract<GameEvent, { type: 'hand' }>, fx: Effect[]): void {
  const { present, gesture, candidate = gesture, exit } = event
  const h = s.hand
  const wasPresent = h.present
  const watching = tracksLostHand(s)
  h.present = present
  h.gesture = present ? gesture : null
  h.candidate = present ? candidate : null

  if (wasPresent && !present && watching) {
    h.lostSince = s.t
    h.pocketSince = exit === 'bottom' && !s.bound ? s.t : null
  }
  if (!wasPresent && present && watching) {
    // §12.1: 손 복귀 → 경고 해제, 타이머 초기화
    // §8: 같은 감시 구간에서 하단 이탈과 복귀를 마쳐야 한다.
    if (h.pocketSince !== null && s.t >= h.pocketSince + BIND_HIDE_S * S) {
      s.bound = true
      fx.push({ type: 'bound' })
    }
    stopHandWatch(s, fx)
    startHandWatch(s)
    if (s.scene === 'stage2' && s.stage2.beat && s.stage2.beat.handSeenAt === null) s.stage2.beat.handSeenAt = s.t
  }

  if (s.scene === 'stage1') updateStage1Hold(s)
  else if (s.scene === 'stage2') tryJudgeStage2(s, fx)
}

/** 판정할 수 있는 내 손: 손이 있고, 묶였거나 모양이 확정됨. 묶은 뒤에는 모양 인식을 쓰지 않는다 (§8) */
function currentHand(s: GameState): PlayerHand | null {
  if (!s.hand.present) return null
  return s.bound ? 'scissors-bound' : s.hand.gesture
}

// §6 1단계
function updateStage1Hold(s: GameState) {
  if (s.stage1.callAt === null) return
  const candidate = s.bound && s.hand.present ? 'scissors-bound' : s.hand.candidate
  if (candidate === s.stage1.held) return
  s.stage1.held = candidate
  s.stage1.heldSince = candidate === null ? null : s.t
}

function judgeStage1(s: GameState, fx: Effect[]): boolean {
  const hand = currentHand(s)
  if (hand === null) return false
  const row = judgeRound(hand)
  endStage1Round(s, { stage: 1, hand, ghost: row.ghost, action: row.action, outcome: row.outcome }, fx)
  return true
}

/** 판이 열린 뒤 STAGE1_STALL_LOSE_S 동안 확정 모양이 없으면 그 판은 패 (§6) */
function stage1Stall(s: GameState, fx: Effect[]): void {
  fx.push({ type: 'glass-bang', source: 'stage1-stall' })
  endStage1Round(s, { stage: 1, hand: null, ghost: null, action: null, outcome: 'lose', reason: 'stall' }, fx)
}

function endStage1Round(s: GameState, round: RoundLog, fx: Effect[]): void {
  s.stage1.callAt = null
  s.stage1.held = null
  s.stage1.heldSince = null
  stopHandWatch(s, fx)
  s.hand.lostMs = 0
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
  if (s.scene !== 'question' || s.questionReadyAt === null || !s.question) return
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
    // 짧은 이탈의 마감은 유지하되, 밖에 있는 동안 지났으면 복귀 순간에 완료한다.
    hd.completeAt = hd.completeAt === null
      ? s.t + Math.max(0, hd.requiredMs - hd.heldMs)
      : Math.max(s.t, hd.completeAt)
    hd.outsideSince = null
  } else {
    hd.outsideSince = s.t
    hd.dropCounted = false
    hd.awayBangs = 0
  }
}
