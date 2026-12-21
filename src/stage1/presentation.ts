import { DOOR, DOOR_MOVE_S, DOOR_STAGES, NORMAL_DOOR_MOVE_S } from '../components/space/layout'
import { HAND_LOST_SCARE_S, HAND_LOST_WARN_S, STAGE1_STALL_LOSE_S } from '../game/config'
import { createGame, step, type Effect, type GameEvent, type RoundLog } from '../game/engine'
import type { DuelDoorStage } from '../game/rules'
import type { SceneId } from '../game/transitions'

export const WALK = { approach: 1100, doorOpen: 1260, board: 1800, turn: 1450, exit: 1900, scare: 2000 } as const
const BOARD_AT = WALK.approach + WALK.doorOpen + WALK.board
const FIRST_LOSS_ROOM_MS = DOOR_MOVE_S * 1000 + 2300
const TIMING = {
  ride: 2300, sameFloor: 600, explanation: 6000, firstReady: 1500, ready: 900,
  locked: 650, beat: 450, result: 1550, lookOpens: 800,
  room: [2200, FIRST_LOSS_ROOM_MS, 3000],
  finalRoom: [1200, FIRST_LOSS_ROOM_MS, 2400, 5000],
  at13: 5200, settle13: 1200, instruction13: 3000, repeat13: 1000,
  lookAllowance: 4000, lookReturn: 650, lookWarning: 1000, prepareResume: 1000, absentRead: NORMAL_DOOR_MOVE_S * 1000 + 2200,
}

export const LOOK_RETURN_MS = TIMING.lookReturn
export type SoundCue = 'door-open' | 'lift' | 'lift-stop' | 'beat' | 'bang' | 'tap' | 'scratch' | 'scare'
  | 'door-slit' | 'door-strain' | 'door-drone' | 'silence' | 'quiet-glass' | 'door-close'
const DOOR_SOUNDS = ['silence', 'door-slit', 'door-strain', 'door-drone'] as const
type Phase = 'ready' | 'input' | 'locked' | 'throw' | 'result' | 'change'
  | 'turn' | 'explain' | 'arrival' | 'instruction' | 'beat-wait' | 'beat-react' | 'boundary'
type Look = 'idle' | 'active' | 'returning'
type Input = GameEvent extends infer E ? E extends GameEvent ? Omit<E, 't'> : never : never
type Route = Extract<Effect, { type: 'scene' }>

interface RoomChange {
  round: number
  at: number
  outcome: RoundLog['outcome']
  floor: number
  door: DuelDoorStage
  firstLoss: boolean
  thirdLoss: boolean
}

export interface Visit {
  boarded: boolean
  choseHand: boolean
  heardBeat: boolean
  explored: boolean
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
  beatAt = -Infinity
  phase: Phase = 'ready'
  phaseSince = 0
  history: RoundLog[] = []
  round: RoundLog | null = null
  inputSeconds = STAGE1_STALL_LOSE_S
  look: Look = 'idle'
  lookChangedAt = 0
  /** Latched at M and retained across exploration and 13. Shared with the room lighting. */
  roomChange: RoomChange | null = null
  route: Route | null = null
  paused = false
  resumeAt: number | null = null
  latestHand: Extract<Input, { type: 'hand' }> | null = null

  private start = 0
  private time = 0
  private frozenAt = 0
  private closedAt = -1
  private pending = new Map<number, GameEvent[]>()
  private deadline = Infinity
  private opening = false
  private lookUsed = false
  private lookUntil = Infinity
  private lookSoonShown = false
  private firstExplanation = false
  private rideAt = 0
  private rideStarted = false
  private beats = 0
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

  get canLook() {
    return !this.paused && !this.lookUsed && this.time >= this.lookOpensAt && this.now() < this.deadline
  }

  private get lookOpensAt() {
    if (this.phase === 'arrival') return this.phaseSince + TIMING.settle13
    if (this.phase !== 'change' || this.target?.route || !this.roomChange) return Infinity
    return this.phaseSince + (this.roomChange.outcome === 'draw' ? 0 : TIMING.lookOpens)
  }

  get lookSoon() { return this.lookSoonShown }
  get firstLook() { return !this.visit.explored }
  get thought() {
    if (this.phase === 'change' && this.roomChange?.firstLoss && this.time >= this.phaseSince + DOOR_MOVE_S * 1000)
      return '…뺨에 바람이 스쳤어.'
    if (this.phase === 'arrival' && this.time >= this.lookOpensAt) return '끝층인데, 왜 아직도 올라가지.'
    return null
  }

  get explanation() {
    if (this.phase === 'explain') return this.time - this.phaseSince < TIMING.explanation / 2
      ? '최고층에 닿기 전에 거울 속 손과 가위바위보를 합니다.' : `손이 ${HAND_LOST_WARN_S}초 사라지면 경고, ${HAND_LOST_SCARE_S}초면 끝입니다.`
    if (this.phase === 'instruction') return this.deadline - this.phaseSince === TIMING.repeat13 ? '박자에 맞춰 내기'
      : this.time - this.phaseSince < TIMING.instruction13 / 2 ? '이제 저쪽이 박자를 정합니다.'
        : '두드릴 때 든 수가 나갑니다. 두 번 놓치면 끝입니다.'
    return null
  }

  get mayReread() {
    return !this.firstExplanation && !this.opening && (this.phase === 'turn'
      || (this.view === 'ascend' || this.view === 'stage1') && this.phase === 'ready' && this.history.length === 0)
  }

  get showsResult() {
    return this.round !== null && (this.phase === 'result' || this.phase === 'change'
      || this.view === 'question' || this.view === 'stage2' && this.now() - this.beatAt < TIMING.locked)
  }

  get lightPhase() {
    if (this.view !== 'stage1') return null
    if (this.phase === 'input') return 'choosing'
    if (this.phase === 'change' && this.roomChange?.thirdLoss) return 'result'
    if (this.phase === 'change' && !this.thought && this.time >= this.lookOpensAt) return 'idle'
    return null
  }

  get floorDisplay() {
    return ['no13', 'stage2', 'question', 'realization'].includes(this.view) ? '1930819F' : `${this.displayedFloor}F`
  }

  get mayRetryAbsent() { return this.time - this.entered >= TIMING.absentRead }
  get rideFloor() { return this.state.panel.pressedFloor ?? this.state.floor }
  get cameraNeeded() {
    return this.view !== 'warning' && this.phase !== 'boundary' && this.state.ending === null && this.state.origin !== 1 && this.state.panel.pressedFloor === null
  }

  throwBounce(t: number) {
    return Math.sin((t - this.phaseSince) * 2 * Math.PI / TIMING.beat) * 0.018
  }

  toggleLook() {
    if (this.paused) return
    const t = this.now()
    if (this.look === 'active') this.returnLook(t)
    else if (this.canLook) {
      this.lookUsed = true
      this.visit.explored = true
      this.look = 'active'
      this.lookUntil = Math.max(this.deadline, t + TIMING.lookAllowance)
      this.changed()
    }
  }

  private returnLook(t: number) {
    this.look = 'returning'
    this.lookChangedAt = t
    this.lookSoonShown = false
    this.changed()
  }

  callLift() {
    if (this.paused || this.view !== 'corridor' || this.calledLiftAt !== null) return
    this.calledLiftAt = this.now()
    this.changed()
  }

  skipBoarding() {
    if (this.paused || !this.visit.boarded || this.view !== 'corridor' || this.calledLiftAt === null || this.opening) return
    this.calledLiftAt = this.now() - BOARD_AT
    if (!this.actualDoor) {
      this.actualDoor = true
      this.doorFrom = 0
      this.doorChangedAt = this.calledLiftAt + WALK.approach
    }
    this.queuePresented(Math.floor(this.now()))
  }

  skipExplanation() {
    if (!this.paused && this.phase === 'explain' && !this.opening) this.endExplanation(Math.floor(this.now()))
  }

  readExplanation() {
    if (this.paused || !this.mayReread) return
    this.firstExplanation = true
    if (this.phase !== 'turn') this.setPhase('explain', Math.floor(this.now()), TIMING.explanation)
    else this.changed()
  }

  send(input: Input) {
    if (!this.paused) this.enqueue(input, Math.floor(this.now()))
  }

  observeHand(hand: Extract<Input, { type: 'hand' }>) {
    this.latestHand = hand
    this.send(hand)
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
    this.frozenAt = this.now()
    this.paused = true
    this.flush(Math.floor(this.frozenAt))
    // Retain completion events already requested by the UI. The old physical samples expire.
    for (const [t, events] of this.pending) {
      this.pending.set(t, events.filter(e => e.type !== 'hand' && e.type !== 'panel' && e.type !== 'hold-button'))
    }
    this.latestHand = null
    this.state = { ...this.state,
      panel: { ...this.state.panel, floor: null },
      stage1: { ...this.state.stage1, held: null, heldSince: null },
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
    const t = Math.floor(this.now())
    this.flush(t)
    if (t === this.time && t <= this.closedAt) return
    const previous = this.time
    this.time = t
    this.advance(t)
    if (this.phase === 'input') {
      const left = Math.max(0, Math.ceil(STAGE1_STALL_LOSE_S - (t - this.phaseSince) / 1000))
      if (left !== this.inputSeconds) {
        this.inputSeconds = left
        this.changed()
      }
    }
    const lookOpens = this.lookOpensAt
    if (this.crossedCaption(previous, t) || previous < lookOpens && t >= lookOpens) this.changed()
    if (this.view !== 'warning' && !this.state.ending && this.phase !== 'boundary') this.enqueue({ type: 'tick' }, t)
  }

  private crossedCaption(previous: number, t: number) {
    const at = this.phase === 'explain' ? this.phaseSince + TIMING.explanation / 2
      : this.phase === 'instruction' ? this.phaseSince + TIMING.instruction13 / 2
        : this.phase === 'arrival' ? this.lookOpensAt
          : this.phase === 'change' ? this.phaseSince + (this.roomChange?.firstLoss ? DOOR_MOVE_S * 1000 : TIMING.lookOpens)
            : this.view === 'stage2' ? this.beatAt + TIMING.locked
              : this.view === 'no3' ? this.entered + WALK.doorOpen + WALK.exit
              : this.view === 'end-jumpscare' ? this.entered + WALK.scare
              : this.view === 'end-absent' ? this.entered + TIMING.absentRead : Infinity
    return previous < at && t >= at
  }

  private present(effects: Effect[], t: number) {
    const route = effects.find(e => e.type === 'scene') ?? null
    const decision = effects.find(e => e.type === 'round')?.round
    if (decision?.stage === 1) {
      this.target = {
        floor: effects.find(e => e.type === 'floor')?.floor ?? this.displayedFloor,
        door: effects.find(e => e.type === 'door')?.stage ?? this.doorStage,
        route,
      }
      this.round = decision
      if (decision.hand) {
        this.beats = 0
        this.setPhase('locked', t, TIMING.locked)
      } else this.showResult(t)
    }
    for (const effect of effects) {
      switch (effect.type) {
        case 'scene':
          this.route = effect
          if (decision?.stage !== 1) this.enter(effect.to, t)
          break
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
        case 'red-light':
          this.mirrorFill = effect.level
          break
        case 'beat':
          this.round = null
          this.beatAt = t
          this.setPhase('beat-react', t)
          this.sound('beat')
          break
      }
    }
    if (decision?.stage === 2) {
      this.round = decision
      this.history.push(decision)
      this.beatAt = t
      if (this.view === 'stage2') this.setPhase('beat-wait', t)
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
        this.firstExplanation = !this.visit.choseHand
        this.sound('lift')
        this.setPhase('turn', t, WALK.turn)
        break
      case 'stage1':
        this.prepareRound(t, TIMING.firstReady)
        break
      case 'no13':
        this.lookUsed = false
        this.sound('lift')
        this.setPhase('arrival', t, TIMING.at13)
        break
      case 'stage2':
        this.round = null
        this.setPhase('beat-wait', t)
        break
      case 'no3':
      case 'end-absent':
        this.doorFrom = this.duel ? DOOR_STAGES[this.doorStage].gap : 0
        this.duel = false
        this.actualDoor = true
        this.doorChangedAt = t
        this.sound('lift-stop')
        this.sound('door-open')
        this.setPhase('boundary', t)
        break
      case 'question':
      case 'end-death':
        this.setPhase('boundary', t)
        break
      case 'end-jumpscare':
        this.sound('scare')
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
    this.setPhase('result', t, TIMING.result)
  }

  private queuePresented(t: number) {
    if (this.opening) return
    this.opening = true
    this.enqueue({ type: 'presented' }, t)
  }

  private endExplanation(t: number) {
    if (this.view === 'stage1') this.prepareRound(t, TIMING.firstReady)
    else this.queuePresented(t)
  }

  private prepareRound(t: number, duration: number) {
    this.round = null
    this.target = null
    this.setPhase('ready', t, duration)
  }

  private beginRoom(t: number) {
    if (!this.round || !this.target) return
    const { floor, door, route } = this.target
    if (route?.to === 'no3') {
      this.enter('no3', t)
      return
    }
    const doorChanged = door !== this.doorStage
    const loss = doorChanged ? door : 0
    this.displayedFloor = floor
    if (doorChanged) {
      this.doorFrom = DOOR_STAGES[this.doorStage].gap
      this.doorChangedAt = t
    }
    this.doorStage = door
    this.lookUsed = false
    this.roomChange = {
      round: this.history.length, at: t, outcome: this.round.outcome, floor, door,
      firstLoss: loss === 1, thirdLoss: loss === 3,
    }
    this.sound(doorChanged ? DOOR_SOUNDS[door] : 'lift-stop')
    this.setPhase('change', t, route?.to === 'no13' ? TIMING.finalRoom[loss] : TIMING.room[loss])
  }

  private advance(t: number) {
    if (this.view === 'corridor' && this.calledLiftAt !== null) {
      const elapsed = t - this.calledLiftAt
      if (!this.actualDoor && elapsed >= WALK.approach) {
        this.actualDoor = true
        this.doorFrom = 0
        this.doorChangedAt = this.calledLiftAt + WALK.approach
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
    if (this.look === 'active') {
      if (t >= this.lookUntil) this.returnLook(t)
      else if (!this.lookSoonShown && t >= this.lookUntil - TIMING.lookWarning) {
        this.lookSoonShown = true
        this.changed()
      }
    }
    if (this.look === 'returning' && t - this.lookChangedAt >= LOOK_RETURN_MS) {
      this.look = 'idle'
      this.changed()
    }
    if (t < this.deadline || this.look !== 'idle') return
    switch (this.phase) {
      case 'turn':
        if (this.firstExplanation) this.setPhase('explain', t, TIMING.explanation)
        else this.queuePresented(t)
        break
      case 'explain':
        this.endExplanation(t)
        break
      case 'ready':
        if (this.view !== 'stage1') return
        this.inputSeconds = STAGE1_STALL_LOSE_S
        this.visit.choseHand = true
        this.setPhase('input', t)
        this.enqueue({ type: 'round-call' }, t)
        this.sound('beat')
        break
      case 'locked':
      case 'throw':
        this.sound('beat')
        if (++this.beats === 3) this.showResult(t)
        else this.setPhase('throw', t, TIMING.beat)
        break
      case 'result':
        this.beginRoom(t)
        break
      case 'change':
        if (this.target?.route?.to === 'no13') this.enter('no13', t)
        else this.prepareRound(t, TIMING.ready)
        break
      case 'arrival':
        this.setPhase('instruction', t, this.visit.heardBeat ? TIMING.repeat13 : TIMING.instruction13)
        break
      case 'instruction':
        this.visit.heardBeat = true
        this.queuePresented(t)
        break
    }
  }
}
