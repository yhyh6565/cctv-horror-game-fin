import { MathUtils } from 'three'
import { GHOST_DELAY_PER_LOSS_S, GHOST_FOLLOW_DELAY_S, GHOST_RING_LAG_S, GHOST_TREMOR_IGNORE_DEG } from '../game/config'
import { GHOST_IDLE, type PlayerHand, type ScissorsKind } from '../game/rules'
import { FIST_DEG } from '../spikes/hand/config'
import { GhostController, STUCK_FINGERS } from '../spikes/hand/ghostRule'
import type { HandWorld } from '../spikes/hand/handSpace'
import { FINGERS, type FlexAngles } from '../spikes/hand/landmarks'

export const PALM_OPEN = Object.fromEntries(FINGERS.map(finger => [finger, [0, 0, 0]])) as FlexAngles
export const FIST = FIST_DEG as FlexAngles
const TOUCH_MS = 260
export const release = (age: number) => MathUtils.smoothstep(age, TOUCH_MS, TOUCH_MS + 340)

export function caughtOnPen(kind: ScissorsKind, age: number) {
  const grip = MathUtils.smoothstep(age, 0, TOUCH_MS) * (1 - release(age))
  const angles = { ...PALM_OPEN }
  for (const finger of FINGERS) {
    const catches = STUCK_FINGERS[kind].includes(finger)
    const amount = catches ? .44 + .10 * Math.sin(age / 18) : .72
    angles[finger] = FIST[finger].map(v => v * amount * grip) as [number, number, number]
  }
  return angles
}

type Sample = { time: number; hand: HandWorld; flex: FlexAngles; own: PlayerHand | null }
export class FollowMotion {
  private queue: Sample[] = []
  private controller = new GhostController()

  read(sample: Sample, kind: ScissorsKind, losses: number) {
    const { time } = sample
    const due = time - 1000 * (GHOST_FOLLOW_DELAY_S + losses * GHOST_DELAY_PER_LOSS_S)
    const ringDue = due - 1000 * GHOST_RING_LAG_S
    const prior = this.queue.at(-1)
    const flex = { ...sample.flex }
    if (prior) {
      for (const f of FINGERS) {
        flex[f] = flex[f].map((angle, i) => Math.abs(prior.flex[f][i] - angle) < GHOST_TREMOR_IGNORE_DEG
          ? prior.flex[f][i] : angle) as [number, number, number]
      }
    }
    this.queue.push({ ...sample, flex })
    while (this.queue.length > 1 && this.queue[1].time <= ringDue) this.queue.shift()
    const delayed = this.queue.findLast(frame => frame.time <= due) ?? this.queue[0]
    const own = sample.own === 'scissors-bound' ? sample.own : delayed.own
    const action = own ? GHOST_IDLE[own] : 'mirror'
    const target = losses ? { ...delayed.flex, ring: this.queue[0].flex.ring } : delayed.flex
    const ghost = this.controller.animate(time, action === 'bound-open' ? 'open' : action, kind, target)
    // An isolated spasm in the ring finger. No contact sound or timing cue.
    const twitch = time % 3750
    if (twitch < 155 && action === 'mirror') ghost.tremble.ring[1] += Math.sin(twitch / 155 * Math.PI) * 19
    return { hand: delayed.hand, ghost }
  }
}
