// 귀신 손 규칙 (PRD §5) — 내 손 모양 → 귀신 손이 하는 일. 판정은 하지 않고 보이는 동작만 정한다.
import {
  FIST_DEG, GHOST_HESITATE_TREMBLE_DEG, GHOST_OPEN_MS, GHOST_SCISSORS_CURL_MS,
  GHOST_SCISSORS_STUCK, GHOST_SCISSORS_TREMBLE_MS, GHOST_TREMBLE_DEG, GHOST_TREMBLE_HZ,
} from './config'
import { FINGERS, type FlexAngles, type Finger, type Gesture, type ScissorsKind } from './landmarks'

/** idle = 가위바위보를 하지 않는 대기 시간, round = 판 */
export type Mode = 'idle' | 'round'
export type GhostAction = 'mirror' | 'open' | 'scissors-fail' | 'hesitate'

/** PRD §5 표: 판에서 내 손 → 귀신 손. 보 = 따라 함(비김), 바위 = 혼자 폄(패), 가위 = 펴다 말려 주먹(패) */
export const ROUND_RESPONSE: Record<Exclude<Gesture, 'none'>, GhostAction> = {
  paper: 'mirror',
  rock: 'open',
  scissors: 'scissors-fail',
}

/** 대기 중: 가위를 하면 거울 속 손만 멈칫한다(PRD §5). 나머지는 따라 한다 */
export const IDLE_RESPONSE: Record<Exclude<Gesture, 'none'>, GhostAction> = {
  paper: 'mirror',
  rock: 'mirror',
  scissors: 'hesitate',
}

export const STUCK_FINGERS: Record<ScissorsKind, Finger[]> = {
  'index-middle': ['index', 'middle'],
  'thumb-index': ['thumb', 'index'],
}

export interface GhostOutput {
  action: GhostAction
  /** 평활해서 쓸 기본 각도 */
  base: FlexAngles
  /** 평활 없이 더할 떨림 각도 */
  tremble: FlexAngles
  /** true면 귀신 손의 위치·방향을 멈춘다(멈칫) */
  freezePose: boolean
}

const zeros = (): FlexAngles =>
  Object.fromEntries(FINGERS.map((f) => [f, [0, 0, 0]])) as unknown as FlexAngles
const clone = (a: FlexAngles): FlexAngles =>
  Object.fromEntries(FINGERS.map((f) => [f, [...a[f]]])) as unknown as FlexAngles
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export class GhostController {
  action: GhostAction = 'mirror'
  private since = 0
  private from: FlexAngles = zeros()
  private kind: ScissorsKind = 'index-middle'
  private last: FlexAngles = zeros()

  /**
   * @param gesture 디바운스를 지난 내 손 모양('none'이면 판에서는 직전 동작을 이어 간다)
   * @param raw 이번 프레임에 읽힌 손 모양(디바운스 전). 대기 중 멈칫은 이 값으로 바로 들어간다 —
   *   디바운스를 기다리면 그 사이 귀신 손이 가위를 따라 해 버린다(귀신은 가위를 못 낸다, PRD §2).
   *   나올 때는 두 값이 모두 가위가 아닐 때만 나온다.
   * @param mine 내 손 관절 각도(이번 프레임)
   */
  update(
    nowMs: number, mode: Mode, gesture: Gesture, raw: Gesture, scissors: ScissorsKind | null, mine: FlexAngles,
  ): GhostOutput {
    let next: GhostAction
    if (mode === 'round') {
      next = gesture === 'none' ? this.action : ROUND_RESPONSE[gesture]
    } else {
      const scissorsNow = raw === 'scissors' || (this.action === 'hesitate' && gesture === 'scissors')
      next = scissorsNow ? IDLE_RESPONSE.scissors : 'mirror'
    }
    return this.animate(nowMs, next, scissors, mine, mode === 'round' && raw !== 'paper' && raw !== 'none')
  }

  /** 게임에서는 엔진이 동작을 정하고 이 메서드는 자세만 보간한다. */
  animate(nowMs: number, next: GhostAction, scissors: ScissorsKind | null, mine: FlexAngles, holdMirror = false): GhostOutput {
    if (next !== this.action) {
      this.action = next
      this.since = nowMs
      this.from = clone(this.last)
      if (scissors) this.kind = scissors
    }
    const t = nowMs - this.since
    const tremble = zeros()
    let base: FlexAngles

    switch (this.action) {
      case 'mirror':
        // 판에서는 보(또는 모양 미인식)일 때만 따라 한다. 다른 모양이 디바운스를 기다리는 동안
        // 따라 하면 귀신 손이 가위·주먹을 먼저 내 버린다 → 직전 모양을 잡고 기다린다.
        base = holdMirror ? clone(this.last) : clone(mine)
        break
      case 'open': {
        const k = ease(t / GHOST_OPEN_MS)
        base = zeros()
        for (const f of FINGERS) for (let j = 0; j < 3; j++) base[f][j] = lerp(this.from[f][j], 0, k)
        break
      }
      case 'scissors-fail': {
        const stuck = STUCK_FINGERS[this.kind]
        const toFist = ease(t / 200)
        const curl = ease((t - GHOST_SCISSORS_TREMBLE_MS) / GHOST_SCISSORS_CURL_MS)
        const fade = 1 - curl
        base = zeros()
        for (const f of FINGERS) {
          for (let j = 0; j < 3; j++) {
            const full = FIST_DEG[f][j]
            if (stuck.includes(f)) {
              const half = full * GHOST_SCISSORS_STUCK
              base[f][j] = lerp(lerp(this.from[f][j], half, toFist), full, curl)
              const w = Math.sin((t / 1000) * 2 * Math.PI * GHOST_TREMBLE_HZ + j * 1.7 + (f === 'middle' ? 2.1 : 0))
              tremble[f][j] = w * GHOST_TREMBLE_DEG * fade
            } else {
              base[f][j] = lerp(this.from[f][j], full, toFist)
            }
          }
        }
        break
      }
      case 'hesitate': {
        base = clone(this.from)
        for (const f of FINGERS) {
          for (let j = 0; j < 3; j++) {
            tremble[f][j] = Math.sin((t / 1000) * 2 * Math.PI * GHOST_TREMBLE_HZ * 0.7 + j + f.length) * GHOST_HESITATE_TREMBLE_DEG
          }
        }
        break
      }
    }
    this.last = base
    return { action: this.action, base, tremble, freezePose: this.action === 'hesitate' }
  }
}
