import { describe, expect, it } from 'vitest'
import { run, step, type GameEvent, type GameState } from './engine'
import { Play, type EventNoT } from './testPlay'

describe('YEO-2738 판정 경계', () => {
  it('첫 준비에서 하단 이탈하고 돌아와도 묶이지 않는다', () => {
    const p = new Play().toStage1().pocket(2500)
    expect(p.state.bound).toBe(false)
  })

  it('첫 입력을 연 뒤 후보를 3초 동안 유지해야 수를 확정한다', () => {
    const p = new Play().toStage1().show('rock').send({ type: 'round-call' }).wait(2999)
    expect(p.state.rounds).toHaveLength(0)
    p.wait(1)
    expect(p.state.rounds).toMatchObject([{ hand: 'rock', outcome: 'lose' }])
  })

  it('세 번 비긴 뒤 13번에서도 두 문은 닫혀 있다', () => {
    const p = new Play().toStage1().round1('paper').round1('paper').round1('paper')
    expect(p.scene).toBe('no13')
    expect(p.state.doorStage).toBe(0)
  })

  it('질문에 들어간 뒤 아직 선택지가 열리기 전이면 10초가 지나도 기다린다', () => {
    const p = new Play().toStage2().show('rock').toNextBeat().wait(12_000)
    expect(p.scene).toBe('question')
  })

  it('박자 정각의 표본을 tick 호출 순서에 무관하게 사용한다', () => {
    const p = new Play().toStage2().show('paper')
    const t = p.state.stage2.nextBeatAt!
    const tick: GameEvent = { type: 'tick', t }
    const hand: GameEvent = { type: 'hand', t, present: true, gesture: 'rock' }
    const expected = run([hand], p.state)
    expect(expected.state.rounds.at(-1)).toMatchObject({ stage: 2, hand: 'rock', outcome: 'lose' })
    expect(run([tick, hand], p.state)).toEqual(expected)
    expect(run([hand, tick], p.state)).toEqual(expected)
  })

  it('11번 목표 완료 정각에 떨어져도 성공한다', () => {
    const p = new Play().toStage2().pocket(2500).toNextBeat().presented()
      .send({ type: 'hold-button', inside: true })
    const t = p.t + p.state.hold.requiredMs
    const out = run([{ type: 'hold-button', t, inside: false }], p.state)
    expect(out.state.ending).toBe('end-escape')
    expect(out.state.hold.drops).toBe(0)
  })

  it('11번 이탈 500ms 정각의 복귀에도 1회를 센다', () => {
    const p = new Play().toStage2().pocket(2500).toNextBeat().presented()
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

  it.each([2999, 3000, 3001])('새 수를 고르는 시각 %dms에 이전 수 유지가 끝났는지 판정한다', (offset) => {
    const p = new Play().toStage1().show('rock').send({ type: 'round-call' })
    const t = p.t + offset
    const { state, effects } = atBoundary(p.state, t, { type: 'hand', present: true, gesture: 'paper' })
    expect(state.rounds.map(r => r.hand)).toEqual(offset < 3000 ? [] : ['rock'])
    expect(effects.filter(e => e.type === 'round')).toHaveLength(offset < 3000 ? 0 : 1)
    if (offset < 3000) {
      const result = atBoundary(state, t + 3000)
      expect(result.state.rounds).toMatchObject([{ hand: 'paper', outcome: 'draw' }])
    }
  })

  it('가위 후보가 그대로면 새 가위 종류가 안정되는 순간 3초 유지를 인정한다', () => {
    const p = new Play().toStage1().send({ type: 'hand', present: true, gesture: null, candidate: 'scissors' })
      .send({ type: 'round-call' })
    const t = p.t
    p.sendAt(t + 300, { type: 'hand', present: true, gesture: 'scissors', candidate: 'scissors' })
    p.sendAt(t + 2999, { type: 'hand', present: true, gesture: null, candidate: 'scissors' }).wait(1)
    expect(p.state.rounds).toHaveLength(0)
    const result = atBoundary(p.state, t + 3299, { type: 'hand', present: true, gesture: 'scissors', candidate: 'scissors' })
    expect(result.state.rounds).toMatchObject([{ hand: 'scissors' }])
  })

  it.each([9999, 10000, 10001])('현재 수가 %dms에 안정되면 마감 포함 여부에 따라 한 판만 기록한다', (offset) => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' })
    const t = p.t
    const result = atBoundary(p.state, t + offset, { type: 'hand', present: true, gesture: 'paper' })
    const final = offset === 9999 ? atBoundary(result.state, t + 10_000) : result
    expect(final.state.rounds).toMatchObject(offset > 10_000
      ? [{ hand: null, outcome: 'lose', reason: 'stall' }]
      : [{ hand: 'paper', outcome: 'draw' }])
    expect(final.effects.filter(e => e.type === 'round')).toHaveLength(1)
  })

  it('5초 정각에 확정하면 재촉 쾅과 같은 창의 중복 호출을 버린다', () => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' }).wait(2000).show('rock')
    const { state, effects } = atBoundary(p.state, p.t + 3000, { type: 'round-call' })
    expect(state.stage1.callAt).toBeNull()
    expect(effects.map(e => e.type)).toEqual(['round', 'floor', 'door'])
  })

  it('미확정 후보로 10초에 닿으면 빈 패이며 같은 시각의 소실 종료보다 앞선다', () => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' })
    p.wait(5000).hide()
    const { state, effects } = atBoundary(p.state, p.t + 5000)
    expect(state).toMatchObject({ scene: 'stage1', ending: null, rounds: [{ hand: null, outcome: 'lose', reason: 'stall' }] })
    expect(effects.filter(e => e.type === 'round')).toHaveLength(1)
    expect(state.hand).toMatchObject({ lostSince: null, lostMs: 0, pocketSince: null })
    const q = new Play().toStage1().show(null).send({ type: 'round-call' }).wait(9800)
      .send({ type: 'hand', present: true, gesture: null, candidate: 'rock' })
    expect(atBoundary(q.state, q.t + 200).state.rounds).toMatchObject([{ hand: null, reason: 'stall' }])
  })

  it('재촉 쾅과 소실 경고가 동시에 오면 소실 동작만 낸다', () => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' }).wait(2000).hide()
    const { effects } = atBoundary(p.state, p.t + 3000)
    expect(effects).toEqual([{ type: 'hand-lost-warning', on: true }])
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

  it.each(['W', 'DW', 'LW', 'DDW', 'DLW', 'LDW', 'LLW'])('%s의 묶은 승으로 층과 문을 더 바꾸지 않는다', (route) => {
    const p = new Play().toStage1()
    for (const outcome of route.slice(0, -1)) p.round1(outcome === 'L' ? 'rock' : 'paper')
    const { floor, doorStage } = p.state
    p.send({ type: 'round-call' }).pocket(2500, null)
    const { state, effects } = atBoundary(p.state, p.t + 3000)
    expect(state).toMatchObject({ scene: 'no3', origin: 1, floor, doorStage })
    expect(state.rounds.at(-1)).toMatchObject({ hand: 'scissors-bound', outcome: 'win' })
    expect(effects.map(e => e.type)).toEqual(['glass-bang', 'round', 'scene'])
  })

  it.each([
    [2499, false, null], [2500, true, null], [4999, true, null],
    [5000, true, null], [5001, false, 'end-jumpscare'],
  ])('하단 이탈 %dms에 복귀하면 묶음 %s, 엔딩 %s', (offset, bound, ending) => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' }).wait(1).hide('bottom')
    const { state, effects } = atBoundary(p.state, p.t + offset, { type: 'hand', present: true, gesture: null })
    expect(state).toMatchObject({ bound, ending })
    expect(effects.filter(e => e.type === 'bound')).toHaveLength(bound ? 1 : 0)
  })

  it('판간 휴식에서 하단 후보가 없고 I+8 이탈도 마감 뒤에는 묶이지 않는다', () => {
    const p = new Play().toStage1().round1('paper').hide('bottom').wait(3000)
    expect(p.state.hand.pocketSince).toBeNull()
    p.send({ type: 'round-call' }).wait(1000).show(null).wait(7000).hide('bottom').wait(2000)
    expect(p.state.rounds.at(-1)).toMatchObject({ reason: 'stall' })
    expect(p.state.hand.pocketSince).toBeNull()
    p.wait(500).show(null)
    expect(p.state.bound).toBe(false)
    expect(p.effects.filter(e => e.type === 'bound')).toHaveLength(0)
  })
})

describe('2단계 박자와 질문', () => {
  describe.each(['no13', 'realization'] as const)('%s에서 2단계 시작', (scene) => {
    it.each([-1, 0, 1])('시작 기준 %ims 하단 이탈부터 복귀·첫 박자까지 판정한다', (offset) => {
      const p = new Play().toStage1().round1('paper').round1('paper').round1('paper')
      if (scene === 'realization') {
        p.presented().show('rock').toNextBeat().readyQuestion().send({ type: 'answer', choice: 'truth' })
      }
      expect(p.scene).toBe(scene)
      const start = 25_000
      const exit = { type: 'hand', present: false, gesture: null, exit: 'bottom' } as const
      let state = p.state
      if (offset < 0) state = atBoundary(state, start + offset, exit).state
      const opening = atBoundary(state, start, { type: 'presented' }, ...(offset === 0 ? [exit] : []))
      expect(opening.state.scene).toBe('stage2')
      state = offset > 0 ? atBoundary(opening.state, start + offset, exit).state : opening.state
      const returned = atBoundary(state, start + offset + 2500, { type: 'hand', present: true, gesture: 'rock' })
      expect(returned.effects.filter(e => e.type === 'bound')).toHaveLength(offset < 0 ? 0 : 1)
      const judged = atBoundary(returned.state, start + 3000)
      expect(judged.state.scene).toBe(offset < 0 ? 'question' : 'no3')
      expect(judged.state.rounds.at(-1)).toMatchObject(offset < 0
        ? { hand: 'rock', outcome: 'lose' }
        : { hand: 'scissors-bound', outcome: 'win' })
    })
  })

  it('박자 정각에는 마지막 손 표본만 쓰고 같은 묶음의 선택으로 새 질문을 열지 않는다', () => {
    const p = new Play().toStage2()
    const result = atBoundary(p.state, p.state.stage2.nextBeatAt!,
      { type: 'hand', present: true, gesture: 'paper' },
      { type: 'question-ready' },
      { type: 'answer', choice: 'truth' },
      { type: 'hand', present: true, gesture: 'rock' },
    )
    expect(result.state).toMatchObject({ scene: 'question', questionReadyAt: null, answers: 0 })
    expect(result.effects.filter(e => e.type === 'round')).toMatchObject([{ round: { hand: 'rock', outcome: 'lose' } }])
    expect(result.effects.filter(e => e.type === 'beat')).toHaveLength(1)
  })

  it.each([1499, 1500, 1501])('박자에 미확정, 재검출 뒤 %dms에 안정화', (offset) => {
    const p = new Play().toStage2().show(null).toNextBeat()
    const t = p.t
    p.wait(300).hide().wait(700).show(null)
    const r = atBoundary(p.state, t + offset, { type: 'hand', present: true, gesture: 'paper' })
    expect(r.state.rounds.at(-1)).toMatchObject(offset === 1501
      ? { hand: null, reason: 'beat-miss' }
      : { hand: 'paper', outcome: 'draw' })
    expect(r.effects.filter(e => e.type === 'round')).toHaveLength(1)
  })

  it.each([
    [3999, 5499, 'draw'], [4000, 5500, 'draw'], [4001, 5500, 'lose'], [4000, 5501, 'lose'],
  ])('최초 검출 B+%dms, 안정 B+%dms → %s', (seen, stable, outcome) => {
    const p = new Play().toStage2()
    const b = p.state.stage2.nextBeatAt!
    p.sendAt(b - 500, { type: 'hand', present: false, gesture: null })
    const first = atBoundary(p.state, b + seen, { type: 'hand', present: true, gesture: null })
    const last = atBoundary(first.state, b + stable, { type: 'hand', present: true, gesture: 'paper' })
    expect(last.state.rounds.at(-1)).toMatchObject(outcome === 'draw'
      ? { stage: 2, outcome, hand: 'paper' }
      : { stage: 2, outcome, reason: 'beat-miss' })
    expect(last.state.stage2.misses).toBe(outcome === 'draw' ? 0 : 1)
  })

  it.each([
    [1001, 'end-jumpscare'], [1000, 'question'], [999, 'question'],
  ])('B−%dms부터 계속 손이 없으면 먼저 닿은 마감으로 %s', (beforeBeat, scene) => {
    const p = new Play().toStage2()
    const b = p.state.stage2.nextBeatAt!
    p.sendAt(b - beforeBeat, { type: 'hand', present: false, gesture: null })
    const { state, effects } = atBoundary(p.state, b + 4000)
    expect(state.scene).toBe(scene)
    expect(effects.filter(e => e.type === 'scene')).toMatchObject([
      { on: scene === 'question' ? 'stage2-lose' : 'hand-lost-scare' },
    ])
    expect(effects.filter(e => e.type === 'beat-miss')).toHaveLength(scene === 'question' ? 1 : 0)
  })

  it.each([9999, 10000, 10001])('Q+%dms 응답에서 준비 전 클릭·중복 준비·두 번째 선택을 무시한다', (offset) => {
    const p = new Play().toStage2().show('rock').toNextBeat().wait(11_000)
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

  it.each([500, 1000])('박자 %dms 전 하단 이탈 뒤 첫 미응답이면 후보를 폐기하고 새 5초를 준다', (beforeBeat) => {
    const p = new Play().toStage2()
    const b = p.state.stage2.nextBeatAt!
    p.sendAt(b - beforeBeat, { type: 'hand', present: false, gesture: null, exit: 'bottom' })
      .sendAt(b + 4000, { type: 'tick' })
    expect(p.state).toMatchObject({ scene: 'question', hand: {
      lostMs: 4000 + beforeBeat, lostSince: null, lostWarned: false, lostScratched: false, pocketSince: null,
    } })
    p.readyQuestion().send({ type: 'answer', choice: 'truth' }).wait(20_000).presented()
    expect(p.state.hand.lostMs).toBe(0)
    expect(p.state.stage2).toMatchObject({ losses: 1, misses: 1, nextBeatAt: p.t + 3000 })
    expect(p.state.rounds.at(-1)).toMatchObject({ stage: 2, reason: 'beat-miss' })
    expect(atBoundary(p.state, p.t + 4999).state.scene).toBe('stage2')
    expect(atBoundary(p.state, p.t + 5000).state.ending).toBe('end-jumpscare')
    const returned = atBoundary(p.state, p.t + 5000, { type: 'hand', present: true, gesture: 'paper' })
    expect(returned.state).toMatchObject({ scene: 'stage2', bound: false, hand: { lostMs: 0 } })
  })

  it('패와 진실을 거쳐도 미응답 누적이 남아 두 번째 미응답은 질문 없이 사망한다', () => {
    const p = new Play().toStage2().show(null).toNextBeat().wait(1500)
      .readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
      .show('rock').toNextBeat().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
      .show(null).toNextBeat()
    const { state, effects } = atBoundary(p.state, p.t + 1500)
    expect(state).toMatchObject({ scene: 'end-death', answers: 2, redLight: 2, stage2: { losses: 2, misses: 2 } })
    expect(effects).toMatchObject([
      { type: 'beat-miss', count: 2 }, { type: 'round', round: { reason: 'beat-miss' } },
      { type: 'scene', on: 'beat-miss-twice' },
    ])
  })
})

describe('11번 접촉, 이탈과 성공', () => {
  function atHold() {
    return new Play().toStage2().pocket(2500).toNextBeat().presented()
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
    const p = new Play().toStage2().pocket(2500).toNextBeat()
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

  const originalDeadline = 59_051.68

  function atHoldAfterTwoDrops() {
    return new Play().toStage2().show('rock').toNextBeat()
      .readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
      .pocket(2500).toNextBeat()
      .sendTogether(23_051.68, { type: 'presented' }, { type: 'hold-button', inside: true })
      .sendAt(24_551.68, { type: 'hold-button', inside: false })
      .sendAt(25_051.68, { type: 'hold-button', inside: true })
      .sendAt(25_551.68, { type: 'hold-button', inside: false })
      .sendAt(26_051.68, { type: 'hold-button', inside: true })
  }

  it.each([-1, 0, 1])('짧은 소수 시각 이탈을 거쳐 원래 완료 시각 기준 %ims에 다시 이탈한다', (offset) => {
    const p = atHoldAfterTwoDrops()
    expect(p.state.hold).toMatchObject({ requiredMs: 35_000, drops: 2, completeAt: originalDeadline })
    const finalExit = originalDeadline + offset
    const attempts: GameEvent[] = [
      { type: 'hold-button', t: 26_146.30, inside: false },
      { type: 'hold-button', t: 26_338.92, inside: true },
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
