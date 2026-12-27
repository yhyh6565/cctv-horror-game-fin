import { describe, expect, it } from 'vitest'
import { run, step, type GameEvent, type GameState } from './engine'
import { Play, type EventNoT } from './testPlay'

describe('YEO-2738 판정 경계', () => {
  it('준비 전부터 주먹이어도 판이 열린 뒤 400ms를 센다', () => {
    const p = new Play().toStage1().show('rock').wait(2500).send({ type: 'round-call' })
    expect(p.wait(399).state.duel?.phase).toBe('prepare')
    expect(p.wait(1).state.duel?.phase).toBe('beats')
    expect(p.state.rounds).toHaveLength(0)
  })

  it('세 번 비긴 뒤 13번에서도 두 문은 닫혀 있다', () => {
    const p = new Play().toStage1().round1('paper').round1('paper').round1('paper')
    expect(p.scene).toBe('no13')
    expect(p.state.doorStage).toBe(0)
  })

  it('질문에 들어간 뒤 아직 선택지가 열리기 전이면 10초가 지나도 기다린다', () => {
    const p = new Play().toStage2().show('rock').finishChoice().wait(12_000)
    expect(p.scene).toBe('question')
  })

  it('마감 정각의 표본을 tick 호출 순서에 무관하게 사용한다', () => {
    const p = new Play().toStage2().show('rock').wait(3200).show('rock').wait(400).show('rock')
    const t = p.t + 100
    const tick: GameEvent = { type: 'tick', t }
    const hand: GameEvent = { type: 'hand', t, present: true, gesture: 'rock' }
    const expected = run([hand], p.state)
    expect(expected.state.rounds.at(-1)).toMatchObject({ stage: 2, hand: 'rock', outcome: 'lose' })
    expect(run([tick, hand], p.state)).toEqual(expected)
    expect(run([hand, tick], p.state)).toEqual(expected)
  })

  it('11번 목표 완료 정각에 떨어져도 성공한다', () => {
    const p = new Play().toStage2().catchAndWin().presented()
      .send({ type: 'hold-button', inside: true })
    const t = p.t + p.state.hold.requiredMs
    const out = run([{ type: 'hold-button', t, inside: false }], p.state)
    expect(out.state.ending).toBe('end-escape')
    expect(out.state.hold.drops).toBe(0)
  })

  it('11번 이탈 500ms 정각의 복귀에도 1회를 센다', () => {
    const p = new Play().toStage2().catchAndWin().presented()
      .send({ type: 'hold-button', inside: true }).wait(1500)
      .send({ type: 'hold-button', inside: false })
    const out = run([{ type: 'hold-button', t: p.t + 500, inside: true }], p.state)
    expect(out.state.hold.drops).toBe(1)
    expect(out.state.hold.heldMs).toBe(1500)
  })
})

// 표본의 상대 순서는 유지하고, 같은 t의 tick 도착 순서와 중간 프레임만 바꾼다.
function atBoundary(state: GameState, t: number, ...inputs: EventNoT[]) {
  const events: GameEvent[] = inputs.map(input => ({ ...input, t }))
  const tick = { type: 'tick', t } as const
  const expected = run([...events, tick], state)
  expect(run([tick, ...events], state)).toEqual(expected)
  expect(run([...events.slice(0, 1), tick, ...events.slice(1)], state)).toEqual(expected)
  const types = [...new Set(events.map(event => event.type))].reverse()
  expect(run([tick, ...types.flatMap(type => events.filter(event => event.type === type))], state)).toEqual(expected)
  if (events.length) expect(step(state, events)).toEqual(expected)
  if (state.t < t - 1) {
    const mid = { type: 'tick', t: t - 1 } as const
    expect(run([mid, tick, ...events], state)).toEqual(expected)
    const first = step(state, mid)
    const last = step(first.state, [tick, ...events])
    expect({ state: last.state, effects: [...first.effects, ...last.effects] }).toEqual(expected)
  }
  return expected
}

describe('탑승과 1단계 입력 창', () => {
  it.each([
    [4499, 'panel-ride'],
    [4500, 'ascend'],
    [4501, 'ascend'],
  ])('탑승 %dms부터 누르고 500ms 정각에 놓음 → %s', (start, scene) => {
    const p = new Play().toBoarding().sendAt(start, { type: 'panel', floor: 7 })
    const { state, effects } = atBoundary(p.state, start + 500, { type: 'panel', floor: null })
    expect(state.scene).toBe(scene)
    expect(effects.filter(e => e.type === 'scene')).toHaveLength(1)
    expect(state.panel.pressedFloor).toBe(scene === 'panel-ride' ? 7 : null)
  })

  it.each([349, 350, 351])('보! 뒤 %dms에 바꾼 수와 마감 표본의 순서', offset => {
    const p = new Play().toStage1().show('rock').send({ type: 'round-call' }).wait(3200)
    p.show('rock').wait(offset).show('scissors')
    const { state, effects } = atBoundary(p.state, p.t + 500 - offset,
      { type: 'hand', present: true, gesture: 'scissors' })
    expect(state.rounds.length).toBe(offset <= 350 ? 1 : 0)
    expect(effects.filter(e => e.type === 'round')).toHaveLength(state.rounds.length)
    if (offset > 350) expect(state.duel?.attempt).toBe(2)
  })

  it.each([
    ['DDD', 0], ['LDD', 1], ['DLD', 1], ['DDL', 1],
    ['LLD', 2], ['LDL', 2], ['DLL', 2], ['LLL', 3],
  ])('%s의 마지막 문 단계는 13번과 2단계에서 %d', (route, losses) => {
    const p = new Play().toStage1()
    for (const outcome of route) p.round1(outcome === 'L' ? 'rock' : 'paper')
    expect(p.state).toMatchObject({ scene: 'no13', doorStage: losses })
    p.presented()
    expect(p.state).toMatchObject({ scene: 'stage2', doorStage: losses })
    expect(p.effects.filter(e => e.type === 'door')).toEqual(
      Array.from({ length: losses }, (_, i) => ({ type: 'door', stage: i + 1 })),
    )
  })

  it.each(['W', 'DW', 'LW', 'DDW', 'DLW', 'LDW', 'LLW'])('%s의 붙잡기 승으로 층과 문을 더 바꾸지 않는다', (route) => {
    const p = new Play().toStage1()
    for (const outcome of route.slice(0, -1)) p.round1(outcome === 'L' ? 'rock' : 'paper')
    const { floor, doorStage } = p.state
    p.catchAndWin()
    expect(p.state).toMatchObject({ scene: 'no10', origin: 1, floor, doorStage })
    expect(p.state.rounds.at(-1)).toMatchObject({ hand: 'scissors', caught: true, outcome: 'win' })
  })
})

describe('2단계 선택과 질문', () => {
  it.each([9999, 10000, 10001])('Q+%dms 응답에서 준비 전 클릭·중복 준비·두 번째 선택을 무시한다', (offset) => {
    const p = new Play().toStage2().show('rock').finishChoice().wait(11_000)
      .send({ type: 'answer', choice: 'lie' }).readyQuestion()
    const q = p.t
    expect(p.state.questionReadyAt).toBe(q)
    p.wait(2500).readyQuestion()
    const { state, effects } = atBoundary(p.state, q + offset,
      { type: 'answer', choice: 'truth' }, { type: 'answer', choice: 'lie' },
    )
    expect(state).toMatchObject(offset === 10001
      ? { scene: 'end-death', answers: 0 }
      : { scene: 'realization', answers: 1 })
    expect(effects.filter(e => e.type === 'scene')).toMatchObject([
      { on: offset === 10001 ? 'question-timeout' : 'answer-truth' },
    ])
  })


})

describe('11번 접촉, 이탈과 성공', () => {
  function atHold() {
    return new Play().toStage2().catchAndWin().presented()
      .send({ type: 'hold-button', inside: true })
  }

  it.each([499, 500, 501])('목표 직전 이탈 후 %dms에 복귀하는 경우', (offset) => {
    const p = atHold().wait(19_900).send({ type: 'hold-button', inside: false })
    const result = atBoundary(p.state, p.t + offset, { type: 'hold-button', inside: true })
    expect(result.state).toMatchObject(offset < 500
      ? { ending: 'end-escape', hold: { heldMs: 20_000, drops: 0 } }
      : { ending: null, hold: { heldMs: 19_900, drops: 1 } })
    expect(result.effects.filter(e => e.type === 'hold-drop')).toHaveLength(offset < 500 ? 0 : 1)
    if (offset >= 500) expect(atBoundary(result.state, p.t + offset + 100).state.ending).toBe('end-escape')
  })

  it.each([19999, 20000, 20001])('접촉 %dms 후 이탈과 목표 완료의 순서를 판정한다', (offset) => {
    const p = atHold()
    const result = atBoundary(p.state, p.t + offset, { type: 'hold-button', inside: false })
    expect(result.state).toMatchObject(offset < 20000
      ? { ending: null, hold: { heldMs: 19999, drops: 0, inside: false } }
      : { ending: 'end-escape', hold: { heldMs: 20000, drops: 0, inside: true } })
    expect(result.effects.filter(e => e.type === 'hold-drop')).toHaveLength(0)
  })

  it.each([0, 1])('이전 이탈 %d회에서 새 이탈 5초 정각에 복귀한다', (previousDrops) => {
    const p = atHold().wait(1500)
    if (previousDrops) p.send({ type: 'hold-button', inside: false }).wait(500).send({ type: 'hold-button', inside: true })
    p.send({ type: 'hold-button', inside: false }).wait(4999)
    const result = atBoundary(p.state, p.t + 1, { type: 'hold-button', inside: true })
    expect(result.state).toMatchObject({
      scene: previousDrops === 0 ? 'no11' : 'no99',
      hold: { drops: previousDrops + 2, inside: previousDrops === 0 },
    })
    expect(result.effects.filter(e => e.type === 'glass-bang' || e.type === 'hold-drop')).toEqual([
      { type: 'glass-bang', source: 'hold-away' }, { type: 'hold-drop', count: previousDrops + 2 },
    ])
  })

  it('정렬이 끝나는 t의 검지 표본이 오래된 접촉 상태를 대신한다', () => {
    const p = new Play().toStage2().catchAndWin()
    const r = atBoundary(p.state, p.t + 4000,
      { type: 'presented' }, { type: 'hold-button', inside: false }, { type: 'hold-button', inside: true },
    )
    expect(r.state).toMatchObject({ scene: 'no11', hold: { inside: true, heldMs: 0, drops: 0 } })
  })

  it('소수 시각의 프레임을 사이에 넣어도 버티기 마감과 누적값이 같다', () => {
    const p = atHold()
    const t = p.t
    const leave = { type: 'hold-button', t: t + 19_000.65, inside: false } as const
    const returnToButton = { type: 'hold-button', t: t + 19_100.15, inside: true } as const
    const end = { type: 'tick', t: t + 20_000 } as const
    const frames: GameEvent[] = Array.from({ length: 601 }, (_, i) => ({ type: 'tick', t: t + i * 33.3 }))
    const dense = [...frames, leave, returnToButton, end].sort((a, b) => a.t - b.t)
    const expected = run([leave, returnToButton, end], p.state)
    expect(expected.state).toMatchObject({ ending: 'end-escape', hold: { heldMs: 20_000, drops: 0 } })
    expect(run(dense, p.state)).toEqual(expected)
  })

  const originalDeadline = 79051.68

  function atHoldAfterTwoDrops() {
    return new Play().toStage2().show('rock').finishChoice()
      .readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
      .catchAndWin()
      .sendTogether(43051.68, { type: 'presented' }, { type: 'hold-button', inside: true })
      .sendAt(44551.68, { type: 'hold-button', inside: false })
      .sendAt(45051.68, { type: 'hold-button', inside: true })
      .sendAt(45551.68, { type: 'hold-button', inside: false })
      .sendAt(46051.68, { type: 'hold-button', inside: true })
  }

  it.each([-1, 0, 1])('짧은 소수 시각 이탈을 거쳐 원래 완료 시각 기준 %ims에 다시 이탈한다', (offset) => {
    const p = atHoldAfterTwoDrops()
    expect(p.state.hold).toMatchObject({ requiredMs: 35_000, drops: 2, completeAt: originalDeadline })
    const finalExit = originalDeadline + offset
    const attempts: GameEvent[] = [
      { type: 'hold-button', t: 46146.3, inside: false },
      { type: 'hold-button', t: 46338.92, inside: true },
      { type: 'hold-button', t: finalExit, inside: false },
      { type: 'tick', t: finalExit + 500 },
    ]
    const result = run(attempts, p.state)
    const frames: GameEvent[] = Array.from(
      { length: Math.floor((finalExit + 500 - p.t) / 17) },
      (_, i) => ({ type: 'tick', t: p.t + (i + 1) * 17 }),
    )
    expect(run([...attempts, ...frames].sort((a, b) => a.t - b.t), p.state)).toEqual(result)
    const continuous = run(attempts.slice(2), p.state)
    expect(result.effects).toEqual(continuous.effects)
    expect([result.state.scene, result.state.sceneSince]).toEqual([continuous.state.scene, continuous.state.sceneSince])
    const resumed = run(attempts.slice(0, 2), p.state)
    expect(resumed.state.hold.completeAt).toBe(originalDeadline)
    expect(atBoundary(resumed.state, finalExit, { type: 'hold-button', inside: false }).state.scene)
      .toBe(offset < 0 ? 'no11' : 'end-escape')
    expect(result.state).toMatchObject(offset < 0
      ? { scene: 'no99', sceneSince: finalExit + 500, hold: { drops: 3 } }
      : { scene: 'end-escape', sceneSince: originalDeadline, hold: { drops: 2, heldMs: 35_000 } })
  })

  it.each([0, 1])('잠정 이탈 중 원래 목표가 와도 그 시각부터 %ims 뒤 복귀에서 완료한다', (offset) => {
    const p = atHoldAfterTwoDrops().sendAt(originalDeadline - 100, { type: 'hold-button', inside: false })
    const returningAt = originalDeadline + offset
    const outside = atBoundary(p.state, returningAt)
    expect(outside.state).toMatchObject({ scene: 'no11', hold: { drops: 2, inside: false } })
    const result = atBoundary(p.state, returningAt, { type: 'hold-button', inside: true })
    expect(result.state).toMatchObject({ scene: 'end-escape', sceneSince: returningAt, hold: { drops: 2, heldMs: 35_000 } })
    expect(result.effects).toEqual([{ type: 'scene', from: 'no11', to: 'end-escape', on: 'hold-complete' }])
  })
})
