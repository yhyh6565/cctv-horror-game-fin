import { DUEL_TIMING as TIMING } from './config'
import { Duel, type Event as DuelEvent, type Result as DuelResult } from './duel'
// 게임 진행 엔진 — 판정 표(rules.ts)·장면 전환 표(transitions.ts)·조정값(config.ts)을 읽는 순수 함수.
// step(상태, 닫힌 동시각 사건 묶음) → { 상태, 신호 }. 시간은 사건의 t(밀리초)로만 받는다.
// 화면은 상태를 읽어 그리고, 신호(effects)로 연출을 건다. 판정에 난수를 쓰지 않는다(PRD §2-4).
import {
  HOLD_DROP_IGNORE_MS, HOLD_FAIL_LIMIT,
  HOLD_AWAY_BANG_S, HOLD_TIME_BY_ANSWERS_S, HOLD_TRANSITION_GRACE_S, PANEL_PRESS_HOLD_MS, PANEL_WINDOW_S, QUESTION_TIMEOUT_S,
  STAGE1_FLOORS, STAGE1_ROUNDS, STAGE1_STALL_LOSE_S, STAGE2_DEADLINE_S,
} from './config'
import {
  doorStageForStage1Losses, judgeRound, questionAfterLoss,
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
  | { type: 'hand'; t: number; present: boolean; gesture: Gesture | null; candidate?: Gesture | null; exit?: 'bottom' | 'other'; touching?: boolean; kind?: ScissorsKind | null }
  /** 검지 끝이 들어가 있는 층 버튼(없으면 null) (§4.1) */
  | { type: 'panel'; t: number; floor: number | null }
  /** 두 단계 모두 선택 구도가 준비된 시점 (§6·7) */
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
  /** 내 손. 시간 초과이면 null(쾅 친 주먹은 기록하지 않는다, §11.1) */
  hand: PlayerHand | null
  ghost: Gesture | null
  action: GhostAction | null
  outcome: Outcome
  caught?: boolean
  reason?: 'stall' | 'unreadable'
}

export type Effect =
  | { type: 'duel'; event: DuelEvent }
  | { type: 'scene'; from: SceneId; to: SceneId; on: TriggerId }
  | { type: 'round'; round: RoundLog }
  | { type: 'floor'; floor: number }
  | { type: 'door'; stage: DuelDoorStage }
  | { type: 'red-light'; level: number }
  | { type: 'hand-lost-warning'; on: boolean }
  /** 손 소실 5초 직전: 거울 속 손이 손톱으로 유리를 긁는다 (§11.1 공격 ①) */
  | { type: 'hand-lost-scratch' }
  | { type: 'bound' }
  | { type: 'hold-drop'; count: number }
  /** 거울 속 손이 유리를 쾅 친다: 1단계 판 멈춤 5·10초(§6), 11번 손끝을 뗀 채 5초마다(§9.3). 연출은 화면 몫 */
  | { type: 'glass-bang'; source: 'stage1-stall' | 'hold-away' }

// ---------- 상태 ----------

export interface GameState {
  duel: Duel | null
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
  selection: { callAt: number | null; stallWarned: boolean; held: PlayerHand | null; heldSince: number | null }
  stage1: { played: number; losses: number }
  stage2: { losses: number }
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
    duel: null,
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
    selection: { callAt: null, stallWarned: false, held: null, heldSince: null },
    stage1: { played: 0, losses: 0 },
    stage2: { losses: 0 },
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

function tracksLostHand(s: GameState): boolean {
  return s.selection.callAt !== null
}

export function choiceSeconds(scene: SceneId) {
  return scene === 'stage2' ? STAGE2_DEADLINE_S : STAGE1_STALL_LOSE_S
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
  const s: GameState = { ...structuredClone({ ...prev, duel: null }), duel: prev.duel?.copy() ?? null }
  const fx: Effect[] = []
  advance(s, t, fx, [])
  if (s.duel) {
    s.duel.advance(t, false)
    consumeDuel(s, fx)
  }
  const scene = s.scene
  const roundWasOpen = s.selection.callAt !== null
  advance(s, t, fx, BEFORE_INPUT_TIMERS)
  if (!s.ending) handleInputs(s, events, scene, roundWasOpen, fx)
  s.duel?.advance(t)
  consumeDuel(s, fx)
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
  if (tracksLostHand(s)) {
    stopHandWatch(s, fx)
    s.selection.callAt = null
    s.selection.held = null
    s.selection.heldSince = null
  }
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

type TimerKind = 'panel-close' | 'panel-press' | 'question-timeout' | 'hold-complete' | 'hold-drop' | 'hold-away-bang'

const BEFORE_INPUT_TIMERS: readonly TimerKind[] = ['hold-complete', 'panel-close', 'panel-press', 'hold-drop', 'hold-away-bang']
const TIMER_ORDER: readonly TimerKind[] = [...BEFORE_INPUT_TIMERS, 'question-timeout']

function timers(s: GameState): { kind: TimerKind; at: number }[] {
  const out: { kind: TimerKind; at: number }[] = []
  switch (s.scene) {
    case 'boarding':
      out.push({ kind: 'panel-close', at: s.sceneSince + PANEL_WINDOW_S * S })
      if (s.panel.floor !== null) out.push({ kind: 'panel-press', at: s.panel.since + PANEL_PRESS_HOLD_MS })
      break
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
  // The return from 13 or a reflection may share a timestamp with the next input window.
  if (inputs.has('presented') && findTransition(scene, 'presented') === 'stage2') {
    go(s, 'presented', fx)
    for (const type of ['round-call', 'hand'] as const) {
      const event = inputs.get(type)
      if (event) handle(s, event, fx)
    }
    return
  }
  for (const type of INPUT_ORDER) {
    const event = inputs.get(type)
    if (!event || s.ending) continue
    // 물리 손 상태는 계속 갱신하되, 새 장면·새 판에 직전 창의 선택이 넘어가지 않게 한다.
    if (type !== 'hand' && (s.scene !== scene || type === 'round-call' && roundWasOpen)) continue
    handle(s, event, fx)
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
      if (s.scene === 'no3') go(s, 'to-hold-button', fx)
      else tryGo(s, 'presented', fx)
      return
    case 'hand':
      onHand(s, ev)
      return
    case 'panel':
      if (s.scene !== 'boarding' || ev.floor === s.panel.floor) return
      s.panel.floor = ev.floor
      s.panel.since = s.t
      return
    case 'round-call':
      if ((s.scene !== 'stage1' && s.scene !== 'stage2') || s.selection.callAt !== null) return
      s.selection.callAt = s.t
      s.selection.stallWarned = false
      s.bound = false
      s.duel = new Duel(s.scene === 'stage1' ? 1 : 2, s.t)
      s.duel.sample(s.t, s.hand.present ? { move: s.hand.candidate ?? 'none', touching: false } : null)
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

function stopHandWatch(s: GameState, fx: Effect[]): void {
  if (s.hand.lostWarned) fx.push({ type: 'hand-lost-warning', on: false })
  s.hand.lostSince = null
  s.hand.lostWarned = false
  s.hand.lostScratched = false
  s.hand.pocketSince = null
}

function onHand(s: GameState, event: Extract<GameEvent, { type: 'hand' }>): void {
  const { present, gesture, candidate = gesture } = event
  s.hand.present = present
  s.hand.gesture = present ? gesture : null
  s.hand.candidate = present ? candidate : null
  s.duel?.sample(s.t, present ? { move: candidate ?? 'none', kind: event.kind, touching: !!event.touching } : null)
}

function consumeDuel(s: GameState, fx: Effect[]) {
  const duel = s.duel
  if (!duel) return
  const warned = s.hand.lostWarned
  s.hand.lostSince = duel.lostAt
  s.hand.lostMs = duel.lostAt === null ? 0 : duel.time - duel.lostAt
  s.hand.lostWarned = duel.lostAt !== null && s.hand.lostMs >= TIMING.warn
  s.hand.lostScratched = duel.lostAt !== null && s.hand.lostMs >= TIMING.scratch
  if (warned && duel.lostAt === null) fx.push({ type: 'hand-lost-warning', on: false })
  for (const event of duel.drain()) {
    if (event.name === 'tap' || event.name === 'scratch') {
      fx.push(event.name === 'tap' ? { type: 'hand-lost-warning', on: true } : { type: 'hand-lost-scratch' })
      continue
    }
    fx.push({ type: 'duel', event })
    if (event.name === 'result') {
      s.t = event.time
      s.duel = null
      if (event.result.reason === 'lost') go(s, 'hand-lost-scare', fx)
      else resolveChoice(s, event.result, fx)
    }
  }
}

function resolveChoice(s: GameState, result: DuelResult, fx: Effect[]): void {
  const hand = result.player
  const stage = s.scene === 'stage2' ? 2 : 1
  const round: RoundLog = {
    stage, hand, ghost: result.ghost, outcome: result.outcome, caught: result.caught,
    action: hand ? judgeRound(hand, result.caught).action : null,
    ...(!hand && { reason: 'unreadable' as const }),
  }
  s.selection.callAt = null
  s.selection.held = null
  s.selection.heldSince = null
  stopHandWatch(s, fx)
  if (stage === 1) s.hand.lostMs = 0
  s.rounds.push(round)
  fx.push({ type: 'round', round })
  if (round.outcome === 'win') {
    s.origin = stage
    go(s, stage === 1 ? 'stage1-win' : 'stage2-win', fx)
    return
  }
  if (stage === 2) {
    if (round.outcome === 'lose') stage2Lose(s, fx)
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

function stage2Lose(s: GameState, fx: Effect[]): void {
  s.stage2.losses += 1
  s.redLight = s.stage2.losses
  fx.push({ type: 'red-light', level: s.redLight })
  go(s, 'stage2-lose', fx)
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
