import { DOOR, DOOR_MOVE_S, DOOR_STAGES, NORMAL_DOOR_MOVE_S } from '../components/space/layout'
import { answerFor, GLASS_LIMIT, lengthOfQuestion } from './answerPool'
import { QUESTION_TIMEOUT_S, STAGE1_FLOORS, STAGE1_STALL_LOSE_S } from '../game/config'
import { choiceSeconds, createGame, step, type Effect, type GameEvent, type RoundLog } from '../game/engine'
import type { DuelDoorStage } from '../game/rules'
import type { SceneId } from '../game/transitions'

// Visual comparison only. Neither variant changes the scene or the clock.
export const CRACK_STUDY = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('crack')
export const WALK = { noticeApproach: 1550, noticeHold: 3420, noticePullback: 680, approach: 1100, doorOpen: 1260, board: 1800, turn: 1450, exit: 1900, scare: 2000 } as const
export const GLASS = {
  empty: 15000, writing: 45000, warning: 10000, reveal: 1500, read: 3000,
  walkBack: 4000, turnBack: 800, align: NORMAL_DOOR_MOVE_S * 1000,
}
const BOARD_AT = WALK.approach + WALK.doorOpen + WALK.board
const FIRST_LOSS_ROOM_MS = DOOR_MOVE_S * 1000 + 2300
const TIMING = {
  ride: 2300, sameFloor: 600, firstReady: 1500, ready: 900,
  pulse: 450, result: 1550, firstFloor: 350, floorStep: 210,
  room: [2200, FIRST_LOSS_ROOM_MS, 3000],
  finalRoom: [1200, FIRST_LOSS_ROOM_MS, 2400, 5000],
  at13: 5200, thought13: 1200, return13: 1600,
  reflect: 2400, refocus: 1000, prepareResume: 1000, absentRead: NORMAL_DOOR_MOVE_S * 1000 + 2200,
}

// Display samples only. The route, floor targets and door stages come from the engine.
const RUSH = [
  [900, 13], [1380, 14], [1770, 15], [2090, 17], [2360, 21], [2590, 29],
  [2790, 45], [2960, 77], [3110, 141], [3240, 269], [3350, 525], [3450, 1037],
  [3540, 4821], [3620, 12547], [3690, 32917], [3750, 118603], [3810, 590426], [3870, 1930819],
] as const
const TOP = RUSH[RUSH.length - 1][1]

export type SoundCue = 'strain' | 'crack' | 'answer' | 'reverse-scratch' | 'win' | 'mist' | 'clunk' | 'ding' | 'door-open' | 'lift' | 'lift-stop' | 'pulse' | 'bang' | 'tap' | 'scratch' | 'scare'
  | 'door-slit' | 'door-strain' | 'door-drone' | 'silence' | 'quiet-glass' | 'door-close'
const DOOR_SOUNDS = ['silence', 'door-slit', 'door-strain', 'door-drone'] as const
type Phase = 'ready' | 'input' | 'locked' | 'throw' | 'result' | 'change'
  | 'turn' | 'arrival' | 'instruction' | 'return' | 'boundary'
  | 'ask' | 'reflect' | 'refocus' | 'walk' | 'glass' | 'writing' | 'read' | 'walk-back'
type Input = GameEvent extends infer E ? E extends GameEvent ? Omit<E, 't'> : never : never
type Route = Extract<Effect, { type: 'scene' }>

interface RoomChange {
  round: number
  at: number
  outcome: RoundLog['outcome']
  fromFloor: number
  floor: number
  door: DuelDoorStage
  firstLoss: boolean
  thirdLoss: boolean
}

export interface Visit {
  boarded: boolean
  choseHand: boolean
  heardSecond: boolean
  reflections?: number
}

export class StagePlayer {
  state = createGame()
  view: SceneId = 'warning'
  entered = 0
  calledLiftAt: number | null = null
  actualDoor = false
  doorChangedAt = 0
  doorFrom: number | undefined
  duel = false
  doorStage: DuelDoorStage = 0
  displayedFloor = this.state.floor
  mirrorFill = 0
  bangAt = -Infinity
  glassAnswer = ''
  hasDraft = false
  secondsLeft = 0
  private answerLocked = false
  phase: Phase = 'ready'
  phaseSince = 0
  history: RoundLog[] = []
  round: RoundLog | null = null
  inputSeconds = STAGE1_STALL_LOSE_S
  floorChangedAt: number | undefined
  /** Latched at M and retained until the next room change. */
  roomChange: RoomChange | null = null
  route: Route | null = null
  paused = false
  resumeAt: number | null = null
  latestHand: Extract<Input, { type: 'hand' }> | null = null

  private captureAt: number | null = null
  private start = 0
  private time = 0
  private frozenAt = 0
  private closedAt = -1
  private pending = new Map<number, GameEvent[]>()
  private deadline = Infinity
  private opening = false
  private rideAt = 0
  private rideStarted = false
  reach = 0
  lastBeatAt = -Infinity
  private target: { floor: number; door: DuelDoorStage; route: Route | null } | null = null

  readonly visit: Visit
  private readonly changed: () => void
  private readonly sound: (cue: SoundCue) => void
  private readonly wall: () => number

  constructor(changed: () => void, sound: (cue: SoundCue) => void, visit: Visit,
    wall: () => number = () => performance.now()) {
    this.changed = changed
    this.sound = sound
    this.visit = visit
    this.wall = wall
    this.start = wall()
  }

  now = () => this.paused ? this.frozenAt : this.wall() - this.start
  seconds = () => this.now() / 1000

  get downAmount() { return this.view === 'end-jumpscare' ? 1 : 0 }

  get choiceLimit() { return choiceSeconds(this.view) }

  continueSecond() {
    if (this.paused || this.phase !== 'instruction') return
    this.visit.heardSecond = true
    this.setPhase('return', Math.floor(this.now()), TIMING.return13)
  }

  get stoppedAtTop() { return this.phase === 'arrival' && this.displayedFloor === TOP }

  get thought() {
    if (this.phase === 'change' && this.roomChange?.firstLoss && this.time >= this.phaseSince + DOOR_MOVE_S * 1000)
      return '…뺨에 바람이 스쳤어.'
    if (this.phase === 'arrival' && this.time - this.phaseSince >= TIMING.thought13)
      return this.stoppedAtTop ? '최고층' : '끝층인데, 왜 아직도 올라가지.'
    return null
  }

  get canSkipReflection() {
    return this.phase === 'reflect' && (this.visit.reflections ?? 0) >= this.state.answers
  }

  refocus() {
    if (this.paused || this.phase !== 'reflect') return
    this.visit.reflections = Math.max(this.state.answers, this.visit.reflections ?? 0)
    this.setPhase('refocus', Math.floor(this.now()), TIMING.refocus)
  }

  answer(choice: 'truth' | 'lie') {
    if (this.paused || this.phase !== 'ask' || this.answerLocked) return
    this.answerLocked = true
    this.send({ type: 'answer', choice })
  }

  editGlass(hasDraft: boolean) {
    if (this.paused || this.phase !== 'glass' || this.opening) return
    this.hasDraft = hasDraft
    this.secondsLeft = 0
    this.deadline = this.now() + (hasDraft ? GLASS.writing : GLASS.empty) + GLASS.warning
    this.changed()
  }

  askGlass(text: string) {
    if (this.paused || this.phase !== 'glass' || this.opening || !text.trim() || lengthOfQuestion(text) > GLASS_LIMIT) return
    this.glassAnswer = answerFor(text)
    this.sound('mist')
    this.setPhase('writing', Math.floor(this.now()), GLASS.reveal)
  }

  leaveGlass() {
    if (this.paused || this.opening || (this.phase !== 'glass' && this.phase !== 'read')) return
    const t = Math.floor(this.now())
    if (this.state.origin === 1) this.queuePresented(t)
    else this.setPhase('walk-back', t, GLASS.walkBack)
  }

  get showsResult() {
    return this.round !== null && (this.phase === 'result' || this.phase === 'change')
  }

  get flutterSince() {
    if (this.phase === 'input' || this.phase === 'change' && !this.thought && !this.roomChange?.thirdLoss)
      return this.phaseSince / 1000
    return undefined
  }

  get floorDisplay() { return `${this.displayedFloor}F` }

  get mayRetryAbsent() { return this.time - this.entered >= TIMING.absentRead }
  get rideFloor() { return this.state.panel.pressedFloor ?? this.state.floor }
  get cameraNeeded() {
    return this.view !== 'warning' && this.phase !== 'boundary' && this.state.ending === null && this.state.origin !== 1 && this.state.panel.pressedFloor === null
  }

  throwBounce(t: number) {
    return Math.sin((t - this.phaseSince) * 2 * Math.PI / TIMING.pulse) * 0.018
  }

  get canCall() {
    return this.view === 'corridor' && this.time - this.entered >= WALK.noticeHold + WALK.noticePullback
  }

  callLift() {
    if (this.paused || !this.canCall || this.calledLiftAt !== null) return
    this.calledLiftAt = this.now()
    this.changed()
  }

  send(input: Input) {
    if (!this.paused) this.enqueue(input, Math.floor(this.now()))
  }

  beginCapture() {
    if (!this.paused && this.state.duel) this.captureAt = Math.floor(this.now())
  }

  observeHand(hand: Extract<Input, { type: 'hand' }>, reach = 0) {
    this.reach = reach
    this.latestHand = hand
    if (!this.paused) this.enqueue(hand, this.captureAt ?? Math.floor(this.now()))
    this.captureAt = null
  }

  private enqueue(input: Input, t: number) {
    if (t <= this.closedAt) return
    const group = this.pending.get(t)
    const event = { ...input, t } as GameEvent
    if (group) group.push(event)
    else this.pending.set(t, [event])
  }

  private flush(before: number) {
    for (const [t, events] of [...this.pending].sort(([a], [b]) => a - b)) {
      if (t >= before) break
      this.pending.delete(t)
      this.closedAt = t
      const result = step(this.state, events)
      this.state = result.state
      this.present(result.effects, t)
      if (result.effects.length || events.some(e => e.type === 'hand')) this.changed()
    }
  }

  suspend() {
    this.resumeAt = null
    if (this.paused) return
    this.frozenAt = this.captureAt ?? this.now()
    this.captureAt = null
    this.paused = true
    this.flush(Math.floor(this.frozenAt))
    // Retain completion events already requested by the UI. The old physical samples expire.
    for (const [t, events] of this.pending) {
      this.pending.set(t, events.filter(e => e.type !== 'hand' && e.type !== 'panel' && e.type !== 'hold-button'))
    }
    this.latestHand = null
    this.state.duel?.interrupt()
    this.state = { ...this.state,
      panel: { ...this.state.panel, floor: null },
      selection: { ...this.state.selection, held: null, heldSince: null },
      hand: { ...this.state.hand, gesture: null, candidate: null, pocketSince: null },
    }
    this.changed()
  }

  prepareResume() {
    if (!this.paused || this.resumeAt !== null) return
    this.resumeAt = this.wall() + TIMING.prepareResume
    this.changed()
  }

  tick() {
    if (this.paused) {
      if (this.resumeAt === null || this.wall() < this.resumeAt || this.cameraNeeded && !this.latestHand) return
      this.start = this.wall() - this.frozenAt
      this.paused = false
      this.resumeAt = null
      if (this.latestHand) this.send({ ...this.latestHand, exit: undefined })
      this.changed()
    }
    const t = this.captureAt ?? Math.floor(this.now())
    this.flush(t)
    if (t === this.time && t <= this.closedAt) return
    const previous = this.time
    this.time = t
    this.advance(t)
    if (this.phase === 'input') {
      const left = Math.max(0, Math.ceil(this.choiceLimit - (t - this.phaseSince) / 1000))
      if (left !== this.inputSeconds) {
        this.inputSeconds = left
        this.changed()
      }
    }
    if (this.phase === 'ask' && this.state.questionReadyAt !== null || this.phase === 'glass') {
      const end = this.phase === 'glass' ? this.deadline : this.state.questionReadyAt! + QUESTION_TIMEOUT_S * 1000
      const left = this.phase === 'glass' && end - t > GLASS.warning ? 0 : Math.max(0, Math.ceil((end - t) / 1000))
      if (this.secondsLeft !== left) {
        this.secondsLeft = left
        this.changed()
      }
    }
    if (this.crossedCaption(previous, t)) this.changed()
    if (this.view !== 'warning' && !this.state.ending && this.phase !== 'boundary') this.enqueue({ type: 'tick' }, t)
  }

  private crossedCaption(previous: number, t: number) {
    const at = this.view === 'corridor' ? this.entered + WALK.noticeHold + WALK.noticePullback
      : this.phase === 'arrival' ? this.phaseSince + TIMING.thought13
        : this.phase === 'change' && this.roomChange?.firstLoss ? this.phaseSince + DOOR_MOVE_S * 1000
          : this.phase === 'walk-back' ? this.phaseSince + GLASS.walkBack / 2
            : this.view === 'end-jumpscare' ? this.entered + WALK.scare
              : this.view === 'end-absent' ? this.entered + TIMING.absentRead : Infinity
    return previous < at && t >= at
  }

  private present(effects: Effect[], t: number) {
    const route = effects.find(e => e.type === 'scene') ?? null
    const decision = effects.find(e => e.type === 'round')?.round
    if (decision) {
      this.target = {
        floor: effects.find(e => e.type === 'floor')?.floor ?? this.displayedFloor,
        door: effects.find(e => e.type === 'door')?.stage ?? this.doorStage,
        route,
      }
      this.round = decision
      const reveal = effects.find(e => e.type === 'duel' && e.event.name === 'result')
      this.showResult(reveal?.type === 'duel' ? reveal.event.time : t)
    }
    for (const effect of effects) {
      switch (effect.type) {
        case 'scene':
          this.route = effect
          if (!decision) this.enter(effect.to, t)
          break
        case 'duel': {
          const event = effect.event
          if (event.name === 'beat') {
            this.lastBeatAt = event.time
            this.sound(event.index === 2 ? 'answer' : 'pulse')
          } else if (event.name === 'start') {
            this.lastBeatAt = -Infinity
            this.setPhase('throw', event.time)
          } else if (event.name === 'contact') this.sound('bang')
          else if (event.name === 'release') this.sound('strain')
          break
        }
        case 'glass-bang':
          this.bangAt = t
          this.sound('bang')
          break
        case 'hand-lost-warning':
          this.sound(effect.on ? 'tap' : 'quiet-glass')
          break
        case 'hand-lost-scratch':
          this.sound('scratch')
          break
      }
    }
  }

  private enter(view: SceneId, t: number) {
    this.view = view
    this.entered = t
    this.opening = false
    switch (view) {
      case 'boarding':
        this.visit.boarded = true
        this.actualDoor = false
        this.doorFrom = DOOR.width
        this.doorChangedAt = t
        this.sound('door-close')
        break
      case 'panel-ride':
        this.rideAt = Math.max(t, this.boardCloseAt)
        break
      case 'ascend':
        this.duel = true
        this.sound('lift')
        this.setPhase('turn', t, WALK.turn)
        break
      case 'stage1':
        this.prepareRound(t, TIMING.firstReady)
        break
      case 'no13':
        this.sound('lift')
        this.setPhase('arrival', t, TIMING.at13)
        break
      case 'stage2':
        this.round = null
        this.inputSeconds = this.choiceLimit
        this.setPhase('input', t)
        break
      case 'question':
        this.answerLocked = false
        this.secondsLeft = QUESTION_TIMEOUT_S
        this.setPhase('ask', t)
        break
      case 'realization':
        this.sound('answer')
        this.setPhase('reflect', t, TIMING.reflect)
        break
      case 'no10':
      case 'no3':
      case 'end-absent':
        if (view === 'no3' && this.state.origin === 2) this.displayedFloor = STAGE1_FLOORS[STAGE1_FLOORS.length - 1]
        this.doorFrom = this.duel ? DOOR_STAGES[this.doorStage].gap : 0
        this.duel = false
        this.actualDoor = true
        this.doorChangedAt = t
        this.sound('lift-stop')
        this.sound('door-open')
        if (view === 'no3' || view === 'no10') this.setPhase('walk', t, WALK.doorOpen + WALK.exit)
        else this.setPhase('boundary', t)
        break
      case 'no99':
      case 'end-home':
      case 'no11':
      case 'end-death':
        this.sound(view === 'no99' ? 'reverse-scratch' : 'silence')
        this.setPhase('boundary', t)
        break
      case 'end-jumpscare':
        this.sound('scare')
        if (CRACK_STUDY) this.sound('crack')
        this.setPhase('boundary', t)
        break
    }
    if (view === 'boarding') this.boardCloseAt = t + NORMAL_DOOR_MOVE_S * 1000
  }

  private boardCloseAt = 0

  private setPhase(phase: Phase, t: number, duration = Infinity) {
    this.phase = phase
    this.phaseSince = t
    this.deadline = t + duration
    this.changed()
  }

  private showResult(t: number) {
    if (!this.round) return
    this.history.push(this.round)
    if (this.round.stage === 2) this.mirrorFill = this.state.redLight
    if (this.round.outcome === 'win') this.sound('win')
    if (this.round.action === 'scissors-fail') this.sound('strain')
    this.setPhase('result', t, TIMING.result)
  }

  private queuePresented(t: number) {
    if (this.opening) return
    this.opening = true
    this.enqueue({ type: 'presented' }, t)
    if (this.view === 'no13' || this.view === 'realization') this.enqueue({ type: 'round-call' }, t)
  }

  private prepareRound(t: number, duration: number) {
    this.round = null
    this.target = null
    this.setPhase('ready', t, duration)
  }

  private beginRoom(t: number) {
    if (!this.round || !this.target) return
    const { floor, door, route } = this.target
    if (route?.to === 'no3' || route?.to === 'no10') {
      this.enter(route.to, t)
      return
    }
    if (this.round.stage === 2) {
      if (route?.to === 'question') this.enter('question', t)
      else this.prepareRound(t, TIMING.ready)
      return
    }
    const doorChanged = door !== this.doorStage
    const loss = doorChanged ? door : 0
    if (doorChanged) {
      this.doorFrom = DOOR_STAGES[this.doorStage].gap
      this.doorChangedAt = t
    }
    this.doorStage = door
    this.roomChange = {
      round: this.history.length, at: t, outcome: this.round.outcome, fromFloor: this.displayedFloor, floor, door,
      firstLoss: loss === 1, thirdLoss: loss === 3,
    }
    if (doorChanged) this.sound(DOOR_SOUNDS[door])
    this.setPhase('change', t, route?.to === 'no13' ? TIMING.finalRoom[loss] : TIMING.room[loss])
  }

  private passFloor(floor: number, t: number) {
    if (floor === this.displayedFloor) return
    this.displayedFloor = floor
    this.floorChangedAt = t
    this.sound(floor === TOP ? 'silence' : 'clunk')
    this.changed()
  }

  private advance(t: number) {
    if (this.view === 'corridor' && this.calledLiftAt !== null) {
      const elapsed = t - this.calledLiftAt
      if (!this.actualDoor && elapsed >= WALK.approach) {
        this.actualDoor = true
        this.doorFrom = 0
        this.doorChangedAt = this.calledLiftAt + WALK.approach
        this.sound('ding')
        this.sound('door-open')
        this.changed()
      }
      if (elapsed >= BOARD_AT) this.queuePresented(t)
    }
    if (this.view === 'panel-ride' && t >= this.rideAt) {
      if (!this.rideStarted) {
        this.rideStarted = true
        if (this.rideFloor !== 1) this.sound('lift')
      }
      const ratio = Math.min(1, (t - this.rideAt) / (this.rideFloor === 1 ? TIMING.sameFloor : TIMING.ride))
      const floor = Math.round(this.state.floor + (this.rideFloor - this.state.floor) * ratio)
      if (floor !== this.displayedFloor) {
        this.displayedFloor = floor
        this.changed()
      }
      if (ratio === 1) this.queuePresented(t)
    }
    const age = t - this.phaseSince
    if (this.phase === 'result' && this.round?.outcome === 'win') {
      const fill = Math.max(0, Math.round(this.state.redLight * (1 - age / TIMING.result) * 20) / 20)
      if (this.mirrorFill !== fill) {
        this.mirrorFill = fill
        this.changed()
      }
    }
    if (this.phase === 'walk-back' && this.actualDoor && age >= GLASS.walkBack - GLASS.align) {
      this.actualDoor = false
      this.doorFrom = DOOR.width
      this.doorChangedAt = this.phaseSince + GLASS.walkBack - GLASS.align
      this.sound('door-close')
      this.changed()
    }
    if (this.phase === 'change' && this.roomChange) {
      const { fromFloor, floor } = this.roomChange
      const steps = Math.max(0, 1 + Math.floor((age - TIMING.firstFloor) / TIMING.floorStep))
      this.passFloor(Math.min(floor, fromFloor + steps), t)
    } else if (this.phase === 'arrival') {
      for (let i = RUSH.length - 1; i >= 0; i--) {
        if (age < RUSH[i][0]) continue
        this.passFloor(RUSH[i][1], t)
        break
      }
    }
    if (t < this.deadline) return
    switch (this.phase) {
      case 'turn':
        this.queuePresented(t)
        break
      case 'ready':
        if (this.view !== 'stage1' && this.view !== 'stage2') return
        this.inputSeconds = this.choiceLimit
        this.visit.choseHand = true
        this.setPhase('input', t)
        this.enqueue({ type: 'round-call' }, t)
        break
      case 'result':
        this.beginRoom(t)
        break
      case 'change':
        if (this.target?.route?.to === 'no13') this.enter('no13', t)
        else this.prepareRound(t, TIMING.ready)
        break
      case 'arrival':
        this.setPhase('instruction', t)
        break
      case 'reflect':
        this.refocus()
        break
      case 'walk':
        if (this.view === 'no10') {
          this.queuePresented(t)
          break
        }
        this.setPhase('glass', t, GLASS.empty + GLASS.warning)
        this.secondsLeft = 0
        break
      case 'writing':
        this.setPhase('read', t, GLASS.read)
        break
      case 'glass':
      case 'read':
        this.leaveGlass()
        break
      case 'walk-back':
      case 'refocus':
      case 'return':
        this.queuePresented(t)
        break
    }
  }
}
