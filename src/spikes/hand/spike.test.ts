// 손 스파이크: 가짜 손 분류와 귀신 손 규칙(PRD §5)
import { describe, expect, it } from 'vitest'
import { FIST_DEG, GHOST_SCISSORS_CURL_MS, GHOST_SCISSORS_TREMBLE_MS, GESTURE_DEBOUNCE_MS, RECORD_SETTLE_MS } from './config'
import { evaluate, METHODS, transitionEnds } from './evalClip'
import { curlFor, poseRightHand, project } from './fakeHand'
import { GhostController } from './ghostRule'
import { classify, flexAngles, type Gesture, type ScissorsKind } from './landmarks'
import { RECORD_STEPS, type RecordedClip, type RecordedFrame } from './recording'

const ASPECT = 640 / 480
const fakeLms = (g: Gesture, kind?: ScissorsKind, roll = 0) =>
  project(poseRightHand(curlFor(g, kind)), [0.5, 0.75], 1.75, ASPECT, roll)

describe('가짜 손 → 손 모양', () => {
  it.each([0, 0.4, -0.4])('기울기 %s rad에서도 보·바위·가위 두 가지를 읽는다', (roll) => {
    expect(classify(fakeLms('paper', undefined, roll), ASPECT)).toEqual({ gesture: 'paper', scissors: null })
    expect(classify(fakeLms('rock', undefined, roll), ASPECT)).toEqual({ gesture: 'rock', scissors: null })
    expect(classify(fakeLms('scissors', 'index-middle', roll), ASPECT)).toEqual({ gesture: 'scissors', scissors: 'index-middle' })
    expect(classify(fakeLms('scissors', 'thumb-index', roll), ASPECT)).toEqual({ gesture: 'scissors', scissors: 'thumb-index' })
  })

  it('편 손은 관절 각도가 거의 0, 주먹은 크다', () => {
    const open = flexAngles(fakeLms('paper'), ASPECT)
    const fist = flexAngles(fakeLms('rock'), ASPECT)
    expect(Math.max(...open.index, ...open.middle)).toBeLessThan(5)
    expect(fist.index[1]).toBeGreaterThan(60)
  })
})

describe('귀신 손 규칙 (PRD §5)', () => {
  const mine = (g: Gesture, k?: ScissorsKind) => flexAngles(fakeLms(g, k), ASPECT)

  it('판: 보 = 따라 함, 바위 = 혼자 폄, 가위 = 떨리다 주먹', () => {
    const c = new GhostController()
    expect(c.update(0, 'round', 'paper', 'paper', null, mine('paper')).action).toBe('mirror')
    const rock = c.update(100, 'round', 'rock', 'rock', null, mine('rock'))
    expect(rock.action).toBe('open')
    expect(c.update(2000, 'round', 'rock', 'rock', null, mine('rock')).base.index).toEqual([0, 0, 0])

    const s0 = c.update(3000, 'round', 'scissors', 'scissors', 'index-middle', mine('scissors'))
    expect(s0.action).toBe('scissors-fail')
    // 떨리는 동안: 검지·중지는 반쯤, 떨림이 있다
    const mid = c.update(3000 + GHOST_SCISSORS_TREMBLE_MS / 2, 'round', 'scissors', 'scissors', 'index-middle', mine('scissors'))
    expect(mid.base.index[0]).toBeLessThan(FIST_DEG.index[0])
    expect(Math.abs(mid.tremble.index[0]) + Math.abs(mid.tremble.middle[1])).toBeGreaterThan(0)
    // 끝나면 주먹, 떨림 없음
    const end = c.update(3000 + GHOST_SCISSORS_TREMBLE_MS + GHOST_SCISSORS_CURL_MS + 50, 'round', 'scissors', 'scissors', 'index-middle', mine('scissors'))
    expect(end.base.index).toEqual([...FIST_DEG.index])
    expect(end.base.middle).toEqual([...FIST_DEG.middle])
    expect(end.tremble.index.every((x) => Math.abs(x) < 1e-6)).toBe(true)
  })

  it('판: 귀신 손은 가위를 만들지 않는다 — 확정 전 가위 모양은 따라 하지 않고 직전 모양을 잡는다', () => {
    const c = new GhostController()
    const open = c.update(0, 'round', 'paper', 'paper', null, mine('paper'))
    const waiting = c.update(100, 'round', 'paper', 'scissors', 'index-middle', mine('scissors'))
    expect(waiting.action).toBe('mirror')
    expect(waiting.base.ring).toEqual(open.base.ring)
  })

  it('대기: 가위면 즉시 멈칫(위치 멈춤), 가위를 풀면 다시 따라 한다', () => {
    const c = new GhostController()
    c.update(0, 'idle', 'paper', 'paper', null, mine('paper'))
    const h = c.update(50, 'idle', 'paper', 'scissors', 'index-middle', mine('scissors'))
    expect(h.action).toBe('hesitate')
    expect(h.freezePose).toBe(true)
    expect(h.base.ring).toEqual(mine('paper').ring) // 가위를 따라 하지 않았다
    expect(c.update(500, 'idle', 'scissors', 'none', null, mine('paper')).action).toBe('hesitate')
    expect(c.update(600, 'idle', 'paper', 'paper', null, mine('paper')).action).toBe('mirror')
  })

  it('엄지 가위면 엄지·검지가 떨린다', () => {
    const c = new GhostController()
    const s = c.update(100, 'round', 'scissors', 'scissors', 'thumb-index', mine('scissors', 'thumb-index'))
    const t = c.update(300, 'round', 'scissors', 'scissors', 'thumb-index', mine('scissors', 'thumb-index'))
    expect(s.action).toBe('scissors-fail')
    expect(Math.abs(t.tremble.thumb[1]) + Math.abs(t.tremble.index[1])).toBeGreaterThan(0)
    expect(t.tremble.middle.every((x) => x === 0)).toBe(true)
  })
})

describe('녹화 평가', () => {
  it('자세마다 넘긴 녹화는 지금 규칙으로 모든 자세 100%, 넘긴 뒤 손을 바꾸기 전 시간은 평가에서 빠진다', () => {
    const frames: RecordedFrame[] = []
    const per = 2500 // 자세마다 길이는 자유
    let t = 0
    // 첫 Space 전 1초(라벨 없음): 엉뚱한 자세여도 점수에 안 든다
    for (; t < 1000; t += 1000 / 30) frames.push({ t, step: null, sinceStepMs: t, landmarks: fakeLms('paper'), handedness: 'right' })
    RECORD_STEPS.forEach((s, step) => {
      for (let u = 0; u < per; u += 1000 / 30) {
        // 연희처럼 Space를 먼저 누르고 1.2초 뒤에 손을 바꾼다
        const prev = RECORD_STEPS[step - 1] ?? s
        const g = u < 1200 ? prev : s
        frames.push({ t: t + u, step, sinceStepMs: u, landmarks: fakeLms(g.gesture, g.scissors ?? undefined), handedness: 'right' })
      }
      t += per
    })
    const clip: RecordedClip = { version: 3, engine: 'fake', aspect: ASPECT, hz: 30, steps: RECORD_STEPS, settleMs: RECORD_SETTLE_MS, frames }
    const rows = evaluate(clip, METHODS['규칙·영상 좌표'])
    expect(rows.map((r) => [r.label, r.view, r.frameRate]).filter((x) => x[2] !== 1)).toEqual([])
    // 손 바꾼 시점을 찾고, 확정은 그 뒤 300ms 남짓(첫 자세는 넘기기 전부터 같은 손이라 0)
    expect(transitionEnds(clip).slice(1).every((e) => e >= 1200 && e < 1200 + 1000 / 30)).toBe(true)
    expect(rows.slice(1).every((r) => r.commitMs !== null && r.commitMs >= GESTURE_DEBOUNCE_MS - 1 && r.commitMs < GESTURE_DEBOUNCE_MS + 1000 / 15)).toBe(true)
    // 점이 없으면 놓침으로 센다
    expect(evaluate(clip, METHODS['규칙·실제 3D']).every((r) => r.lost === r.frames && r.frameRate === 0)).toBe(true)
  })
})
