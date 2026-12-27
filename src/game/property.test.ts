// 불변식: 고정 시드의 무작위 사건열로 엔진을 흔들어, 어떤 입력에서도 성립해야 하는 성질을 본다.
// 난수는 테스트 입력을 만드는 데만 쓴다(시드 고정, 판정 코드에는 없다).
import { describe, expect, it } from 'vitest'
import { createGame, run, step, type GameEvent, type GameState } from './engine'
import type { Gesture } from './rules'
import { findTransition, isEnding, SCENES } from './transitions'

/** mulberry32 — 시드 고정 의사난수 */
function prng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1)
const GESTURES: (Gesture | null)[] = ['rock', 'paper', 'scissors', null]

/** 시작 흐름은 앞쪽에 많이 두어 깊은 장면까지 닿게 한다 */
function randomEvents(seed: number, n = 400): GameEvent[] {
  const r = prng(seed)
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]
  let t = 0
  const out: GameEvent[] = []
  let hand: Extract<GameEvent, { type: 'hand' }> | undefined
  for (let i = 0; i < n; i++) {
    const next = t + Math.floor(r() * 1800)
    // A held pose still produces camera observations during the final stable interval.
    if (hand) for (let frame = t + 100; frame < next; frame += 100) out.push({ ...hand, t: frame })
    t = next
    const k = r()
    let ev: GameEvent
    // Include intentional contact attempts among the random poses and scene inputs.
    if (k > .95) {
      for (const [move, count] of [['paper', 5], ['rock', 8], ['scissors', 32]] as const) {
        for (let frame = 0; frame < count; frame++) {
          hand = { type: 'hand', present: true, t, gesture: move, touching: move === 'paper' }
          out.push(hand)
          t += 100
        }
      }
      continue
    }
    if (k < 0.12) ev = { type: 'presented', t }
    else if (k < 0.15) ev = { type: 'warning-ack', t }
    else if (k < 0.18) ev = { type: 'calibrated', t, scissors: pick(['thumb-index', 'index-middle'] as const) }
    else if (k < 0.45) ev = { type: 'hand', t, present: r() < 0.8, gesture: pick(GESTURES), touching: r() < .65 }
    else if (k < 0.49) ev = { type: 'question-ready', t }
    else if (k < 0.55) ev = { type: 'round-call', t }
    else if (k < 0.62) ev = { type: 'answer', t, choice: r() < 0.85 ? 'truth' : 'lie' }
    else if (k < 0.72) ev = { type: 'hold-button', t, inside: r() < 0.75 }
    else if (k < 0.76) ev = { type: 'panel', t, floor: r() < 0.5 ? null : 1 + Math.floor(r() * 12) }
    else ev = { type: 'tick', t }
    if (ev.type === 'hand') hand = ev
    out.push(ev)
  }
  return out
}

/** 사건 사이에 tick을 끼워 넣는다(화면 프레임이 촘촘한 경우) */
function withTicks(events: GameEvent[], everyMs: number): GameEvent[] {
  const out: GameEvent[] = []
  let last = 0
  for (const ev of events) {
    for (let t = last + everyMs; t < ev.t; t += everyMs) out.push({ type: 'tick', t })
    out.push(ev)
    last = ev.t
  }
  return out
}

/** 시각만 다른 상태를 비교하려고 t를 뺀다 */
function core(s: GameState): Omit<GameState, 't'> {
  const { t: _t, ...rest } = s
  void _t
  return rest
}

describe('불변식 (시드 300개 × 사건 400개)', () => {
  it('§4 관측된 모든 장면 변화가 전환 표에 있고, 엔딩 뒤에는 아무 변화가 없다', () => {
    const reached = new Set<string>()
    for (const seed of SEEDS) {
      let s = createGame()
      for (const ev of randomEvents(seed)) {
        const before = s
        const r = step(s, ev)
        s = r.state
        if (before.ending) {
          if (s !== before || r.effects.length) throw new Error(`seed ${seed}: 엔딩 뒤 상태 변경`)
          continue
        }
        let cur = before.scene
        for (const e of r.effects) {
          if (e.type !== 'scene') continue
          expect(e.from).toBe(cur)
          expect(findTransition(e.from, e.on), `${seed}: ${e.from} --${e.on}-->`).toBe(e.to)
          cur = e.to
          reached.add(e.to)
        }
        if (s.scene !== cur || (s.ending !== null) !== isEnding(s.scene)) {
          throw new Error(`seed ${seed}: 전환 신호 ${cur}, 장면 ${s.scene}, 엔딩 ${s.ending}`)
        }
      }
    }
    // 무작위가 얕은 장면에만 머물지 않았는지(모수 0 방지): 시작 장면 말고 모든 장면·엔딩에 닿았다
    expect([...reached].sort()).toEqual(SCENES.filter((x) => x !== 'warning').sort())
  })

  it('§3 1단계에서 온 사람만 10번, 2단계에서 온 사람만 11번', () => {
    let tens = 0
    let elevens = 0
    for (const seed of SEEDS) {
      let s = createGame()
      for (const ev of randomEvents(seed)) {
        const r = step(s, ev)
        for (const e of r.effects) {
          if (e.type !== 'scene') continue
          if (e.to === 'no10') {
            tens++
            expect(r.state.origin).toBe(1)
          }
          if (e.to === 'no11') {
            elevens++
            expect(r.state.origin).toBe(2)
          }
        }
        s = r.state
      }
    }
    expect(tens).toBeGreaterThan(0)
    expect(elevens).toBeGreaterThan(0)
  })

  it('결정성: 같은 사건열은 같은 상태·신호', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const ev = randomEvents(seed)
      expect(run(ev)).toEqual(run(ev))
    }
  })

  it('프레임 무관: 사건 사이에 tick을 33ms마다 끼워도 결과가 같다', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const ev = randomEvents(seed)
      const a = run(ev)
      const b = run(withTicks(ev, 33))
      expect(core(b.state), `seed ${seed}`).toEqual(core(a.state))
      expect(b.effects).toEqual(a.effects)
    }
  })

  it('상태 값 범위: 문 0~3, 붉은 빛 0~3, 대답 0~2, 11번 이탈 0~3', () => {
    for (const seed of SEEDS) {
      const { state: s } = run(randomEvents(seed))
      expect(s.doorStage).toBeGreaterThanOrEqual(0)
      expect(s.doorStage).toBeLessThanOrEqual(3)
      expect(s.redLight).toBeLessThanOrEqual(3)
      expect(s.answers).toBeLessThanOrEqual(2)
      expect(s.hold.drops).toBeLessThanOrEqual(3)
    }
  })
})
