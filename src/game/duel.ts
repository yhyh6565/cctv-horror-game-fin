import { judgeRound } from './rules'
import { DUEL_TIMING as TIMING } from './config'
import type { Gesture, ScissorsKind } from '../spikes/hand/landmarks'

export type Round = 1 | 2
export type Move = Exclude<Gesture, 'none'>
export type Phase = 'prepare' | 'beats' | 'reading' | 'missing-at-beat' | 'result'
export interface Sample {
  move: Gesture
  kind?: ScissorsKind | null
  touching: boolean
}
export interface Result {
  time: number
  player: Move | null
  ghost: Move | null
  caught: boolean
  outcome: 'win' | 'draw' | 'lose'
  reason: 'table' | 'unreadable' | 'lost'
}
export type Event =
  | { name: 'beat'; time: number; index: number }
  | { name: 'start'; time: number; cause: 'fist' | 'deadline' | 'retry' | 'return' }
  | { name: 'contact' | 'release' | 'tap' | 'scratch' | 'retry'; time: number }
  | { name: 'result'; time: number; result: Result }

/** Call sample() for an observed frame, or advance() up to the input watermark. */
export class Duel {
  readonly round: Round
  readonly prepareAt: number
  phase: Phase = 'prepare'
  time = 0
  contactAt: number | null = null
  escapeAt: number | null = null
  lostAt: number | null = null
  beatStart: number | null = null
  beat = -1
  attempt = 1
  startedBy: 'fist' | 'deadline' | null = null
  result: Result | null = null
  present = false
  move: Gesture = 'none'
  private kind: ScissorsKind | null = null
  private beatOffsets: readonly number[] = TIMING.firstBeats
  private moveAt = 0
  private lastSampleAt = -Infinity
  private answerEnd = 0
  private caughtAtBeat = false
  private answerMove: Gesture = 'none'
  private answerSince = 0
  private interruptedAnswer = false
  private touching = false
  private released = false
  private tapped = false
  private scratched = false
  private events: Event[] = []

  constructor(round: Round, at = 0) {
    this.round = round
    this.time = at
    this.prepareAt = at + TIMING.round[round].prepare
  }

  copy() {
    const next = Object.assign(new Duel(this.round), this)
    next.events = [...this.events]
    return next
  }

  get recognized(): Gesture {
    return this.present && this.time - this.moveAt >= TIMING.stable ? this.move : 'none'
  }

  get showGuide() {
    return this.phase === 'beats' && this.beatOffsets === TIMING.firstBeats && this.beatStart !== null
      && this.time - this.beatStart < TIMING.firstGuide
  }

  drain() {
    return this.events.splice(0)
  }

  sample(time: number, sample: Sample | null) {
    this.advance(time, false)
    if (this.result) return
    const move = sample?.move ?? 'none'
    const kind = sample?.kind ?? null
    if (move !== this.move || kind !== this.kind || this.present !== !!sample) {
      this.moveAt = time
      this.move = move
      this.kind = kind
    }
    this.lastSampleAt = time
    this.present = !!sample
    this.touching = !!sample?.touching
    if (sample && (this.lostAt === null || time - this.lostAt < TIMING.lost)) {
      this.lostAt = null
      this.tapped = false
      this.scratched = false
    } else if (!sample) this.lostAt ??= time
    if (this.phase === 'reading') this.observeAnswer(time)
    this.advance(time)
  }

  /** Invalidate a candidate after device suspension while preserving this 판 and loss clock. */
  interrupt() {
    this.present = false
    this.lastSampleAt = -Infinity
    if (this.phase === 'reading') {
      this.interruptedAnswer = true
      this.answerMove = 'none'
    }
    this.move = 'none'
    this.kind = null
    this.touching = false
  }

  advance(time: number, inclusive = true) {
    if (this.result || time < this.time) return
    const target = time
    while (!this.result) {
      const lost = this.lostAt === null ? Infinity : this.lostAt + TIMING.lost
      const warn = this.lostAt === null || this.tapped ? Infinity : this.lostAt + TIMING.warn
      const scratch = this.lostAt === null || this.scratched ? Infinity : this.lostAt + TIMING.scratch
      const release = this.escapeAt === null || this.released ? Infinity : this.escapeAt
      const prepare = this.phase === 'prepare' && this.present ? this.prepareAt : Infinity
      const fist = prepare !== Infinity && this.move === 'rock' ? this.moveAt + TIMING.fist : Infinity
      const contact = this.phase === 'prepare' && this.present && this.move === 'paper' && this.touching && this.contactAt === null
        ? this.moveAt + TIMING.stable : Infinity
      const beat = this.phase === 'beats' && this.beatStart !== null ? this.beatStart + this.beatOffsets[this.beat + 1] : Infinity
      const answer = this.phase === 'reading' ? this.answerEnd : Infinity
      const returned = this.phase === 'missing-at-beat' && this.present ? this.time : Infinity
      const next = Math.max(this.time, Math.min(lost, warn, scratch, release, prepare, fist, contact, beat, answer, returned))
      if (next > target || (!inclusive && next === target)) break
      this.time = next

      if (lost <= next) {
        this.finish({ time: lost, player: null, ghost: null, caught: this.isCaught(lost), outcome: 'lose', reason: 'lost' })
        continue
      }
      if (warn <= next) {
        this.tapped = true
        this.events.push({ name: 'tap', time: next })
      }
      if (scratch <= next) {
        this.scratched = true
        this.events.push({ name: 'scratch', time: next })
      }
      // A stable palm touching at the deadline counts before the rhythm begins.
      if (contact <= next && contact <= this.prepareAt && next <= this.prepareAt) {
        this.contactAt = next
        this.escapeAt = next + TIMING.round[this.round].grip
        this.events.push({ name: 'contact', time: next })
      }
      if (Math.min(prepare, fist) <= next) this.start(next, fist < prepare ? 'fist' : 'deadline')
      else if (returned <= next) this.start(next, 'return')
      else if (beat <= next) {
        this.beat++
        this.events.push({ name: 'beat', index: this.beat, time: beat })
        if (this.beat === this.beatOffsets.length - 1) this.openAnswer(beat)
      } else if (answer <= next) this.reveal(answer)
      if (release <= next && !this.result) {
        this.released = true
        this.events.push({ name: 'release', time: next })
      }
    }
    if (!this.result) this.time = target
  }

  private isCaught(time: number) {
    return this.escapeAt !== null && time <= this.escapeAt
  }

  private start(time: number, cause: 'deadline' | 'fist' | 'retry' | 'return') {
    const first = cause === 'deadline' || cause === 'fist'
    if (first) this.startedBy = cause
    this.beatOffsets = first ? TIMING.firstBeats : TIMING.repeatBeats
    this.beatStart = time
    this.beat = -1
    this.phase = 'beats'
    this.events.push({ name: 'start', time, cause })
  }

  private openAnswer(time: number) {
    this.caughtAtBeat = this.isCaught(time)
    this.phase = 'reading'
    this.answerEnd = time + TIMING.answerWindow
    this.answerMove = 'none'
    this.interruptedAnswer = !this.present
    if (this.lastSampleAt === time) this.observeAnswer(time)
  }

  private observeAnswer(time: number) {
    if (!this.present) this.interruptedAnswer = true
    if (this.move !== this.answerMove) {
      this.answerMove = this.move
      this.answerSince = time
    }
  }

  private reveal(time: number) {
    const caught = this.caughtAtBeat
    const tail = time - TIMING.answerStable
    const player = this.answerMove
    if (player === 'none' || this.answerSince > tail || this.lastSampleAt <= tail) {
      if (this.interruptedAnswer) {
        this.phase = 'missing-at-beat'
        return
      }
      if (this.attempt === 1) {
        this.attempt = 2
        this.events.push({ name: 'retry', time })
        this.start(time, 'retry')
      } else this.finish({ time, player: null, ghost: null, caught, outcome: 'lose', reason: 'unreadable' })
      return
    }
    const { ghost, outcome } = judgeRound(player, caught)
    this.finish({ time, player, ghost, caught, outcome, reason: 'table' })
  }

  private finish(result: Result) {
    this.result = result
    this.phase = 'result'
    this.events.push({ name: 'result', time: result.time, result })
  }
}
