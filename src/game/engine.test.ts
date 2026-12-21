import { describe, expect, it } from 'vitest'
import { beatIntervalMs, createGame, step } from './engine'
import { Play } from './testPlay'

const S = 1000

describe('§4 시작 흐름', () => {
  it('§4 경고 → 캘리브레이션 → 복도 → 탑승 → 혼자 움직임 → 1단계, 가위 종류 기억', () => {
    const p = new Play()
    p.send({ type: 'warning-ack' }).send({ type: 'calibrated', scissors: 'thumb-index' }).presented()
    expect(p.scene).toBe('boarding')
    p.wait(5 * S)
    expect(p.scene).toBe('ascend')
    p.presented()
    expect(p.scenes()).toEqual(['calibration', 'corridor', 'boarding', 'ascend', 'stage1'])
    expect(p.state.scissors).toBe('thumb-index')
  })

  it('§4 맞지 않는 장면의 사건은 아무 일도 하지 않는다', () => {
    const p = new Play()
    p.send({ type: 'calibrated', scissors: 'index-middle' }).presented().send({ type: 'round-call' }).send({ type: 'answer', choice: 'truth' })
    expect(p.scene).toBe('warning')
    expect(p.effects).toEqual([])
  })

  it('시간이 거꾸로 가면 예외', () => {
    const s = step(createGame(), { type: 'tick', t: 100 }).state
    expect(() => step(s, { type: 'tick', t: 50 })).toThrow()
  })
})

describe('§4.1 버튼 패널 숨은 분기', () => {
  it('§4.1 혼자 움직이기 전에 층 버튼에 500ms 머물면 누른 층으로 가서 불참 엔딩', () => {
    const p = new Play().toBoarding()
    p.wait(1 * S).send({ type: 'panel', floor: 7 }).wait(499)
    expect(p.scene).toBe('boarding')
    p.wait(1)
    expect(p.scene).toBe('panel-ride')
    expect(p.state.panel.pressedFloor).toBe(7)
    p.presented()
    expect(p.state.ending).toBe('end-absent')
  })

  it('§4.1 500ms 전에 손끝이 나가면 눌리지 않는다', () => {
    const p = new Play().toBoarding()
    p.send({ type: 'panel', floor: 3 }).wait(400).send({ type: 'panel', floor: null }).wait(400)
    expect(p.scene).toBe('boarding')
  })

  it('§4.1 다른 버튼으로 옮기면 누름 시간이 처음부터', () => {
    const p = new Play().toBoarding()
    p.send({ type: 'panel', floor: 3 }).wait(300).send({ type: 'panel', floor: 4 }).wait(300)
    expect(p.scene).toBe('boarding')
    p.wait(200)
    expect(p.state.panel.pressedFloor).toBe(4)
  })

  it('§4.1 창이 닫히는 순간과 누름이 겹치면 움직이기가 먼저(버튼 반응 없음)', () => {
    const p = new Play().toBoarding()
    p.wait(4.5 * S).send({ type: 'panel', floor: 3 }).wait(0.5 * S)
    expect(p.scene).toBe('ascend')
  })

  it('§4.1 움직이기 시작한 뒤에는 눌려도 전환이 없다', () => {
    const p = new Play().toBoarding().wait(5 * S)
    expect(p.scene).toBe('ascend')
    p.send({ type: 'panel', floor: 3 }).wait(2 * S)
    expect(p.scene).toBe('ascend')
    p.presented().send({ type: 'panel', floor: 3 }).wait(1 * S)
    expect(p.scene).toBe('stage1')
  })
})

describe('§6 1단계', () => {
  it('§6 비김: 층은 오르고 문은 그대로', () => {
    const p = new Play().toStage1().round1('paper')
    expect(p.state.floor).toBe(5)
    expect(p.state.doorStage).toBe(0)
    expect(p.scene).toBe('stage1')
  })

  it('§6·§10 패: 층이 오르고 거울 속 문이 한 단계 열린다 (바위·가위)', () => {
    const p = new Play().toStage1().round1('rock')
    expect([p.state.floor, p.state.doorStage]).toEqual([5, 1])
    p.round1('scissors')
    expect([p.state.floor, p.state.doorStage]).toEqual([9, 2])
  })

  it('§6 3판 무승 → 최고층 → 13번, 13번에서도 마지막 문 단계 유지 (§10)', () => {
    const p = new Play().toStage1().round1('rock').round1('paper').round1('scissors')
    expect(p.scene).toBe('no13')
    expect(p.state.floor).toBe(12)
    expect(p.state.doorStage).toBe(2)
    expect(p.effects.filter((e) => e.type === 'door').map((e) => (e.type === 'door' ? e.stage : -1))).toEqual([1, 2])
  })

  it('§6 3패: 문 1·2·3단계 뒤 13번에서 3단계 유지', () => {
    const p = new Play().toStage1().round1('rock')
    p.round1('rock')
    p.round1('rock')
    expect(p.effects.filter((e) => e.type === 'door').map((e) => (e.type === 'door' ? e.stage : -1))).toEqual([1, 2, 3])
  })

  it('§6 묶고 이기면 즉시 3번 → 10번 → 귀가 엔딩', () => {
    const p = new Play().toStage1().round1('paper').send({ type: 'round-call' }).pocket(2.5 * S).wait(3 * S)
    expect(p.scene).toBe('no3')
    expect(p.state.origin).toBe(1)
    p.presented()
    expect(p.scene).toBe('no10')
    p.presented()
    expect(p.state.ending).toBe('end-home')
  })

  it('§6 손가락 묶기는 첫 입력 창에서도 쓸 수 있다', () => {
    const p = new Play().toStage1().send({ type: 'round-call' }).pocket(3 * S).wait(3 * S)
    expect(p.scene).toBe('no3')
    expect(p.state.rounds).toEqual([{ stage: 1, hand: 'scissors-bound', ghost: 'paper', action: 'bound-open', outcome: 'win' }])
  })

  it('§6 판 신호 뒤 손 모양을 3초 유지할 때 판정한다', () => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' }).wait(1 * S)
    expect(p.state.rounds).toHaveLength(0)
    p.show('rock').wait(2999)
    expect(p.state.rounds).toHaveLength(0)
    p.wait(1)
    expect(p.state.rounds.map((r) => r.outcome)).toEqual(['lose'])
  })

  it('§6 판이 열린 뒤 확정 모양 없이 5초: 거울 속 손이 유리를 쾅(벌 없음)', () => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' }).wait(4999)
    expect(p.effects.some((e) => e.type === 'glass-bang')).toBe(false)
    p.wait(1)
    expect(p.effects.at(-1)).toEqual({ type: 'glass-bang', source: 'stage1-stall' })
    expect([p.scene, p.state.rounds.length, p.state.floor, p.state.doorStage]).toEqual(['stage1', 0, 1, 0])
    p.show('paper').wait(3 * S)
    expect(p.state.rounds.at(-1)).toMatchObject({ hand: 'paper', outcome: 'draw' })
  })

  it('§6 10초: 한 번 더 쾅 치고 그 판은 패(층 오름·문 한 단계)', () => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' }).wait(9999)
    expect(p.state.rounds).toHaveLength(0)
    p.wait(1)
    expect(p.effects.filter((e) => e.type === 'glass-bang')).toHaveLength(2)
    expect(p.state.rounds).toEqual([{ stage: 1, hand: null, ghost: null, action: null, outcome: 'lose', reason: 'stall' }])
    expect([p.state.floor, p.state.doorStage]).toEqual([5, 1])
  })

  it('§6 멈춤 시간은 판마다 새로 센다, 3판 모두 멈추면 13번', () => {
    const p = new Play().toStage1().show(null)
    for (let i = 0; i < 3; i++) p.send({ type: 'round-call' }).wait(10 * S)
    expect(p.scene).toBe('no13')
    expect(p.effects.filter((e) => e.type === 'glass-bang')).toHaveLength(6)
  })

  it('§6 10초 마감 순간에 확정된 모양은 정상 판정(쾅·패 없음)', () => {
    const p = new Play().toStage1().show(null).send({ type: 'round-call' })
    p.sendAt(p.t + 10 * S, { type: 'hand', present: true, gesture: 'paper' })
    expect(p.state.rounds).toEqual([{ stage: 1, hand: 'paper', ghost: 'paper', action: 'mirror', outcome: 'draw' }])
    expect(p.effects.filter((e) => e.type === 'glass-bang')).toHaveLength(1)
  })

  it('§12.5 판 신호 때 손이 없으면 손 소실 5초 점프스케어가 5초 쾅보다 먼저', () => {
    const p = new Play().toStage1().show('paper').send({ type: 'round-call' }).hide().wait(5 * S)
    expect(p.state.ending).toBe('end-jumpscare')
    expect(p.effects.some((e) => e.type === 'glass-bang')).toBe(false)
  })

  it('§19-12 3판째 판 멈춤 패와 손 소실 5초가 같은 순간이면 판 멈춤 패(→ 13번)가 먼저', () => {
    const p = new Play().toStage1().round1('paper').round1('paper').show(null).send({ type: 'round-call' })
    p.wait(5 * S).hide().wait(5 * S)
    expect(p.state.rounds.at(-1)).toMatchObject({ reason: 'stall' })
    expect(p.scene).toBe('no13')
  })

  it('§6 판이 열리기 전에는 멈춤을 세지 않는다', () => {
    const p = new Play().toStage1().show(null).wait(30 * S)
    expect(p.effects.some((e) => e.type === 'glass-bang')).toBe(false)
    expect(p.scene).toBe('stage1')
  })

  it('§5 라운드 기록: 판마다 내 손과 거울 속 손을 남긴다', () => {
    const p = new Play().toStage1().round1('rock').round1('paper')
    expect(p.state.rounds.map((r) => [r.hand, r.ghost])).toEqual([['rock', 'paper'], ['paper', 'paper']])
  })
})

describe('§8 손가락 묶기', () => {
  it('§8 아래로 빠져 BIND_HIDE_S(2.5초) 뒤 돌아오면 묶인다', () => {
    const p = new Play().toStage1().send({ type: 'round-call' }).pocket(2.5 * S)
    expect(p.state.bound).toBe(true)
    expect(p.effects.some((e) => e.type === 'bound')).toBe(true)
  })

  it('§8 그 전에 돌아오면 묶이지 않는다', () => {
    const p = new Play().toStage1().send({ type: 'round-call' }).pocket(2.4 * S)
    expect(p.state.bound).toBe(false)
  })

  it('§8 다른 방향으로 사라지면 일반 손 소실이고 묶이지 않는다', () => {
    const p = new Play().toStage1().show('paper').send({ type: 'round-call' }).hide('other').wait(2.8 * S).show('scissors')
    expect(p.state.bound).toBe(false)
  })

  it('§8 묶은 뒤에는 모양 인식을 쓰지 않는다(바위로 읽혀도 묶인 가위), 묶음은 되돌리지 않는다', () => {
    const p = new Play().toStage1().send({ type: 'round-call' }).pocket(2.5 * S, 'rock').hide('bottom').wait(0.5 * S).show('paper')
    expect(p.state.bound).toBe(true)
    p.wait(3 * S)
    expect(p.scene).toBe('no3')
  })

  it('§8·§12.1 주머니 동작 중에도 손 소실 타이머가 돈다(5초면 점프스케어)', () => {
    const p = new Play().toStage1().show('paper').send({ type: 'round-call' }).hide('bottom').wait(5 * S)
    expect(p.state.ending).toBe('end-jumpscare')
  })

  it('§8 묶기는 1·2단계 밖(탑승 중)에서는 일어나지 않는다', () => {
    const p = new Play().toBoarding().show('paper').hide('bottom').wait(3 * S).show('scissors')
    expect(p.state.bound).toBe(false)
  })
})

describe('§12.1 손 소실', () => {
  it('§12.1 3초 경고, 5초 점프스케어 → 엔딩', () => {
    const p = new Play().toStage1().show('paper').send({ type: 'round-call' }).hide()
    p.wait(2999)
    expect(p.state.hand.lostWarned).toBe(false)
    p.wait(1)
    expect(p.effects.at(-1)).toEqual({ type: 'hand-lost-warning', on: true })
    p.wait(1999)
    expect(p.scene).toBe('stage1')
    p.wait(1)
    expect(p.state.ending).toBe('end-jumpscare')
  })

  it('§11.1 공격 ①·§12.1 손 소실 4초(5초 직전)에 손톱 긁기 신호, 복귀하면 다시 센다', () => {
    const p = new Play().toStage1().show('paper').send({ type: 'round-call' }).hide().wait(3999)
    expect(p.effects.some((e) => e.type === 'hand-lost-scratch')).toBe(false)
    p.wait(1)
    expect(p.effects.at(-1)).toEqual({ type: 'hand-lost-scratch' })
    p.show('paper').hide().wait(4 * S)
    expect(p.effects.filter((e) => e.type === 'hand-lost-scratch')).toHaveLength(2)
    expect(p.scene).toBe('stage1')
  })

  it('§12.1 손 복귀 → 경고 해제, 타이머 초기화', () => {
    const p = new Play().toStage1().show('paper').send({ type: 'round-call' }).hide().wait(4 * S).show('paper')
    expect(p.effects.at(-1)).toEqual({ type: 'hand-lost-warning', on: false })
    p.hide().wait(4.9 * S)
    expect(p.scene).toBe('stage1')
  })

  it('§12.1 1단계 준비에는 소실을 세지 않고 수 고르기가 열리면 시작한다', () => {
    const p = new Play().toStage1().wait(5 * S)
    expect(p.state.ending).toBe(null)
    p.send({ type: 'round-call' }).wait(5 * S)
    expect(p.state.ending).toBe('end-jumpscare')
  })

  it('§12.1 인트로·탑승에서는 꺼져 있다', () => {
    const p = new Play().toBoarding().wait(5 * S).wait(20 * S)
    expect(p.scene).toBe('ascend')
  })

  it('§12.1 2단계 질문·독백에서는 멈추고, 새 대결부터 소실만 다시 센다', () => {
    const p = new Play().toStage2()
    const beatAt = p.state.stage2.nextBeatAt!
    // 박자 0.5초 전에 숨김 → 상한 4초에 미응답(손 없는 시간 4.5초) → 질문
    p.sendAt(beatAt - 500, { type: 'hand', present: false, gesture: null }).sendAt(beatAt + 4 * S, { type: 'tick' })
    expect(p.scene).toBe('question')
    expect(p.state.hand.lostMs).toBe(4500)
    p.readyQuestion().wait(9 * S).send({ type: 'answer', choice: 'truth' }).wait(30 * S)
    expect(p.scene).toBe('realization')
    expect(p.state.hand.lostMs).toBe(4500)
    const rounds = p.state.rounds.slice()
    p.presented()
    expect(p.state.hand).toMatchObject({ lostMs: 0, lostWarned: false, lostScratched: false })
    expect(p.state.stage2.misses).toBe(1)
    expect(p.state.rounds).toEqual(rounds)
    p.wait(4999)
    expect(p.state.ending).toBe(null)
    p.wait(1)
    expect(p.state.ending).toBe('end-jumpscare')
  })
})

describe('§7 2단계', () => {
  it('§7·§10 13번 진입: 마지막 문 폭 유지, 연출 뒤 2단계, 첫 박자는 박자 간격 뒤', () => {
    const p = new Play().toStage2()
    expect(p.state.doorStage).toBe(0)
    expect(p.state.stage2.nextBeatAt).toBe(p.state.sceneSince + 3 * S)
  })

  it('§7.1 패 → 붉은 빛 한 단계 + 1번째 질문', () => {
    const p = new Play().toStage2().show('rock').toNextBeat()
    expect(p.scene).toBe('question')
    expect(p.state.redLight).toBe(1)
    expect(p.state.question?.id).toBe('name')
  })

  it('§7.1 비김 → 바로 다시, 박자가 빨라진다(×0.8)', () => {
    const p = new Play().toStage2().show('paper').toNextBeat()
    expect(p.scene).toBe('stage2')
    expect(p.state.stage2.nextBeatAt).toBe(p.t + beatIntervalMs(1))
    expect(beatIntervalMs(1)).toBeCloseTo(2400)
    p.toNextBeat()
    expect(p.state.stage2.nextBeatAt! - p.t).toBeCloseTo(1920)
  })

  it('§7.1 연속 비김은 2번까지, 세 번째 연속 보는 귀신의 판정승(패)', () => {
    const p = new Play().toStage2().show('paper').toNextBeat().toNextBeat()
    expect(p.state.stage2.drawStreak).toBe(2)
    p.toNextBeat()
    expect(p.scene).toBe('question')
    expect(p.state.rounds.at(-1)).toMatchObject({ outcome: 'lose', reason: 'draw-limit', hand: 'paper' })
  })

  it('§7.1 패 뒤에는 연속 비김을 다시 센다', () => {
    const p = new Play().toStage2().show('paper').toNextBeat().toNextBeat().show('rock').toNextBeat()
    p.readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
    expect(p.state.stage2.drawStreak).toBe(0)
    p.show('paper').toNextBeat().toNextBeat()
    expect(p.scene).toBe('stage2')
  })

  it('§7.1 묶고 이기면 3번 → 11번', () => {
    const p = new Play().toStage2().pocket(2.5 * S).toNextBeat()
    expect(p.scene).toBe('no3')
    expect(p.state.origin).toBe(2)
    p.presented()
    expect(p.scene).toBe('no11')
  })

  it('§12.2 박자 반응: 손이 감지된 시점부터 1.5초 안에 모양이 나오면 판정', () => {
    const p = new Play().toStage2()
    const beatAt = p.state.stage2.nextBeatAt!
    p.sendAt(beatAt - 1 * S, { type: 'hand', present: false, gesture: null })
    p.sendAt(beatAt + 2 * S, { type: 'hand', present: true, gesture: null }).wait(1499).show('rock')
    expect(p.scene).toBe('question')
    expect(p.state.stage2.misses).toBe(0)
  })

  it('§12.2 손이 감지된 뒤 1.5초 안에 모양이 안 나오면 미응답', () => {
    const p = new Play().toStage2()
    const beatAt = p.state.stage2.nextBeatAt!
    p.sendAt(beatAt - 1 * S, { type: 'hand', present: false, gesture: null })
    p.sendAt(beatAt + 2 * S, { type: 'hand', present: true, gesture: null }).wait(1500)
    expect(p.state.stage2.misses).toBe(1)
  })

  it('§12.2 절대 상한: 박자 뒤 4.0초까지 손이 끝내 감지되지 않으면 미응답', () => {
    const p = new Play().toStage2()
    const beatAt = p.state.stage2.nextBeatAt!
    // 손 소실 5초보다 상한이 먼저 오도록 박자 0.5초 전에 숨긴다
    p.sendAt(beatAt - 500, { type: 'hand', present: false, gesture: null })
    p.sendAt(beatAt + 3999, { type: 'tick' })
    expect(p.state.stage2.misses).toBe(0)
    p.wait(1)
    expect(p.state.stage2.misses).toBe(1)
    expect(p.scene).toBe('question')
  })

  it('§12.2·§7.1 미응답 1회 = 경고 + 패(질문), 2회 = 사망', () => {
    const p = new Play().toStage2().show(null).toNextBeat().wait(1500)
    expect(p.effects).toContainEqual({ type: 'beat-miss', count: 1 })
    expect(p.scene).toBe('question')
    expect(p.state.redLight).toBe(1)
    p.readyQuestion().send({ type: 'answer', choice: 'truth' }).presented().toNextBeat().wait(1500)
    expect(p.state.ending).toBe('end-death')
  })

  it('§8 2단계 주머니 동작 중에 박자가 오면 일반 박자 판정(돌아와 묶였으면 승)', () => {
    const p = new Play().toStage2()
    const beatAt = p.state.stage2.nextBeatAt!
    p.sendAt(beatAt - 1 * S, { type: 'hand', present: false, gesture: null, exit: 'bottom' })
    p.sendAt(beatAt + 1.5 * S, { type: 'hand', present: true, gesture: 'scissors' })
    expect(p.state.bound).toBe(true)
    expect(p.scene).toBe('no3')
  })
})

describe('§19-12 같은 시각 마감', () => {
  it('§19-12 박자 미응답 상한과 손 소실 5초가 같은 순간이면 미응답(패 → 질문)이 먼저', () => {
    const p = new Play().toStage2()
    const beatAt = p.state.stage2.nextBeatAt!
    p.sendAt(beatAt - 1 * S, { type: 'hand', present: false, gesture: null }).sendAt(beatAt + 4 * S, { type: 'tick' })
    expect(p.state.stage2.misses).toBe(1)
    expect(p.scene).toBe('question')
  })
})

describe('§7.2 귀신 질문', () => {
  it('§7.2 1·2번째 질문 진실 → 깨달음 독백 → 2단계', () => {
    const p = new Play().toStage2().show('rock').toNextBeat().readyQuestion().send({ type: 'answer', choice: 'truth' })
    expect(p.scene).toBe('realization')
    p.presented()
    expect(p.scene).toBe('stage2')
    expect(p.state.answers).toBe(1)
  })

  it('§7.2 거짓 대답 → 사망', () => {
    const p = new Play().toStage2().show('rock').toNextBeat().readyQuestion().send({ type: 'answer', choice: 'lie' })
    expect(p.state.ending).toBe('end-death')
  })

  it('§7.2 2번째 질문 거짓 → 사망', () => {
    const p = new Play().toStage2().show('rock').toNextBeat().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented().toNextBeat()
    expect(p.state.question?.id).toBe('birthday')
    p.readyQuestion().send({ type: 'answer', choice: 'lie' })
    expect(p.state.ending).toBe('end-death')
  })

  it('§7.2 응답 제한 10초를 넘기면 사망', () => {
    const p = new Play().toStage2().show('rock').toNextBeat().readyQuestion().wait(9999)
    expect(p.scene).toBe('question')
    p.wait(1)
    expect(p.state.ending).toBe('end-death')
  })

  it('§7.2 마감 순간(정확히 10초)에 온 대답은 늦지 않았다 (§19-12)', () => {
    const p = new Play().toStage2().show('rock').toNextBeat()
    p.readyQuestion().sendAt(p.t + 10 * S, { type: 'answer', choice: 'truth' })
    expect(p.scene).toBe('realization')
  })

  it('§7.2 3패 뒤 세 번째 질문에 무엇을 고르든 대답하면 99번 → 뒤바뀜 엔딩', () => {
    for (const choice of ['truth', 'lie'] as const) {
      const p = threeLosses()
      expect(p.state.question?.id).toBe('scared')
      p.readyQuestion().send({ type: 'answer', choice })
      expect(p.scene).toBe('no99')
      p.presented()
      expect(p.state.ending).toBe('end-swapped')
    }
  })

  it('§7.2 세 번째 질문에 대답 안 하면 시간 초과 사망', () => {
    const p = threeLosses().readyQuestion().wait(10 * S)
    expect(p.state.ending).toBe('end-death')
  })
})

/** 2단계 3패(진실 대답 2회) → 세 번째 질문 */
function threeLosses(): Play {
  const p = new Play().toStage2().show('rock')
  p.toNextBeat().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
  p.toNextBeat().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
  p.toNextBeat()
  return p
}

/** 2단계에서 대답 n번 뒤 묶고 이겨 11번까지 */
function toHold(answers: 0 | 1 | 2): Play {
  const p = new Play().toStage2().show('rock')
  for (let i = 0; i < answers; i++) p.toNextBeat().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
  p.pocket(2.5 * S).toNextBeat().presented()
  if (p.scene !== 'no11') throw new Error(p.scene)
  return p
}

describe('§9.3 11번 열림 버튼 버티기', () => {
  it('§9.3 버티는 시간: 대답 0회 20초 / 1회 35초 / 2회 50초 → 탈출 엔딩', () => {
    for (const [answers, sec] of [[0, 20], [1, 35], [2, 50]] as const) {
      const p = toHold(answers).send({ type: 'hold-button', inside: true }).wait(sec * S - 1)
      expect(p.scene, `${answers}`).toBe('no11')
      p.wait(1)
      expect(p.state.ending, `${answers}`).toBe('end-escape')
    }
  })

  it('§9.3 500ms 미만 이탈은 무시(버틴 것으로 센다)', () => {
    const p = toHold(0).send({ type: 'hold-button', inside: true }).wait(5 * S)
    p.send({ type: 'hold-button', inside: false }).wait(499).send({ type: 'hold-button', inside: true })
    expect(p.state.hold.drops).toBe(0)
    p.wait(20 * S - 5 * S - 499)
    expect(p.state.ending).toBe('end-escape')
  })

  it('§9.3 유효 이탈 1회 = 버티는 시간 멈춤 + 스팅, 돌아오면 재개', () => {
    const p = toHold(0).send({ type: 'hold-button', inside: true }).wait(5 * S)
    p.send({ type: 'hold-button', inside: false }).wait(3 * S)
    expect(p.effects).toContainEqual({ type: 'hold-drop', count: 1 })
    expect(p.state.hold.heldMs).toBe(5 * S)
    p.send({ type: 'hold-button', inside: true }).wait(15 * S - 1)
    expect(p.scene).toBe('no11')
    p.wait(1)
    expect(p.state.ending).toBe('end-escape')
  })

  it('§9.3 유효 이탈 누적 3회 = 99번 → 뒤바뀜 엔딩', () => {
    const p = toHold(1).send({ type: 'hold-button', inside: true })
    for (let i = 0; i < 2; i++) p.wait(2 * S).send({ type: 'hold-button', inside: false }).wait(600).send({ type: 'hold-button', inside: true })
    expect(p.state.hold.drops).toBe(2)
    p.wait(2 * S).send({ type: 'hold-button', inside: false }).wait(500)
    expect(p.scene).toBe('no99')
    p.presented()
    expect(p.state.ending).toBe('end-swapped')
  })

  it('§9.3 장면 전환 직후 1.0초 그레이스: 그 안의 이탈 시간은 세지 않는다', () => {
    const p = toHold(0).send({ type: 'hold-button', inside: true }).wait(200).send({ type: 'hold-button', inside: false })
    p.wait(1299)
    expect(p.state.hold.drops).toBe(0)
    p.wait(1)
    expect(p.state.hold.drops).toBe(1)
  })

  it('§9.3 처음부터 손끝을 안 대면 그레이스 1.0초 뒤부터 5초마다 쾅 + 유효 이탈, 3회면 99번', () => {
    const p = toHold(0)
    const entry = p.state.sceneSince
    p.sendAt(entry + 5999, { type: 'tick' })
    expect(p.state.hold.drops).toBe(0)
    p.wait(1)
    expect(p.state.hold.drops).toBe(1)
    expect(p.effects.slice(-2)).toEqual([{ type: 'glass-bang', source: 'hold-away' }, { type: 'hold-drop', count: 1 }])
    p.sendAt(entry + 11 * S, { type: 'tick' })
    expect(p.state.hold.drops).toBe(2)
    p.sendAt(entry + 16 * S, { type: 'tick' })
    expect(p.scene).toBe('no99')
  })

  it('§9.3 처음 대기 전 쾅 뒤에 손끝을 대면 그 뒤로는 일반 판정', () => {
    const p = toHold(0)
    p.sendAt(p.state.sceneSince + 7 * S, { type: 'hold-button', inside: true })
    expect(p.state.hold.drops).toBe(1)
    expect(p.state.hold.heldMs).toBe(0)
    p.wait(20 * S)
    expect(p.state.ending).toBe('end-escape')
  })

  it('§9.3 손끝을 뗀 채: 500ms에 유효 이탈 1, 5초·10초마다 쾅 + 1씩 → 3회면 99번', () => {
    const p = toHold(2).send({ type: 'hold-button', inside: true }).wait(5 * S).send({ type: 'hold-button', inside: false })
    p.wait(500)
    expect(p.state.hold.drops).toBe(1)
    p.wait(4499)
    expect(p.state.hold.drops).toBe(1)
    p.wait(1)
    expect(p.state.hold.drops).toBe(2)
    expect(p.effects).toContainEqual({ type: 'glass-bang', source: 'hold-away' })
    p.wait(5 * S)
    expect(p.scene).toBe('no99')
  })

  it('§9.3 돌아온 뒤 다시 떼면 500ms 유효 이탈부터 다시 센다', () => {
    const p = toHold(2).send({ type: 'hold-button', inside: true }).wait(2 * S)
    p.send({ type: 'hold-button', inside: false }).wait(5 * S) // 유효 이탈 + 쾅 = 2
    expect(p.state.hold.drops).toBe(2)
    p.send({ type: 'hold-button', inside: true }).wait(1 * S).send({ type: 'hold-button', inside: false })
    p.wait(500)
    expect(p.state.hold.drops).toBe(3) // 새 이탈의 500ms 유효 이탈로 3회 → 99번
    expect(p.scene).toBe('no99')
  })

  it('§9.3 돌아온 뒤 새 이탈의 첫 쾅은 떠난 때부터 5초(앞 이탈의 쾅 수를 잇지 않는다)', () => {
    const p = toHold(2)
    const entry = p.state.sceneSince
    p.sendAt(entry + 6 * S, { type: 'tick' }) // 처음부터 안 댐: 6초에 쾅 1
    expect(p.state.hold.drops).toBe(1)
    p.send({ type: 'hold-button', inside: true }).wait(1 * S).send({ type: 'hold-button', inside: false })
    p.wait(500)
    expect(p.state.hold.drops).toBe(2) // 손을 댄 뒤의 이탈이라 500ms 유효 이탈을 센다
    p.wait(4499)
    expect(p.scene).toBe('no11')
    p.wait(1)
    expect(p.effects.filter((e) => e.type === 'glass-bang')).toHaveLength(2)
    expect(p.scene).toBe('no99')
  })

  it('§9.3 11번 전에 버튼에 댄 손끝은 11번 시작부터 버팀으로 센다', () => {
    const p = new Play().toStage2().pocket(2.5 * S).toNextBeat()
    expect(p.scene).toBe('no3')
    p.send({ type: 'hold-button', inside: true }).presented()
    expect(p.scene).toBe('no11')
    p.wait(20 * S)
    expect(p.state.ending).toBe('end-escape')
    expect(p.state.hold.drops).toBe(0)
  })

  it('§12.1 11번에서는 손 소실 타이머가 꺼져 있다', () => {
    const p = toHold(0).hide().send({ type: 'hold-button', inside: true }).wait(19 * S)
    expect(p.scene).toBe('no11')
  })
})

describe('§16 엔딩 6개 경로', () => {
  it('§16 불참 · 귀가 · 탈출 · 뒤바뀜(질문·이탈) · 사망(거짓·초과·미응답) · 점프스케어', () => {
    const endings = {
      absent: new Play().toBoarding().send({ type: 'panel', floor: 2 }).wait(500).presented(),
      home: new Play().toStage1().send({ type: 'round-call' }).pocket(2.5 * S).wait(3 * S).presented().presented(),
      escape: toHold(2).send({ type: 'hold-button', inside: true }).wait(50 * S),
      swappedByAnswer: threeLosses().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented(),
      deathByLie: new Play().toStage2().show('rock').toNextBeat().readyQuestion().send({ type: 'answer', choice: 'lie' }),
      deathByTimeout: new Play().toStage2().show('rock').toNextBeat().readyQuestion().wait(10 * S),
      jumpscare: new Play().toStage1().send({ type: 'round-call' }).wait(5 * S),
    }
    expect(Object.fromEntries(Object.entries(endings).map(([k, p]) => [k, p.state.ending]))).toEqual({
      absent: 'end-absent',
      home: 'end-home',
      escape: 'end-escape',
      swappedByAnswer: 'end-swapped',
      deathByLie: 'end-death',
      deathByTimeout: 'end-death',
      jumpscare: 'end-jumpscare',
    })
  })

  it('§4 엔딩은 끝 상태: 뒤의 어떤 사건도 상태를 바꾸지 않는다', () => {
    const p = new Play().toStage1().send({ type: 'round-call' }).wait(5 * S)
    const frozen = p.state
    const after = p
      .wait(10 * S)
      .presented()
      .show('rock')
      .send({ type: 'round-call' })
      .send({ type: 'answer', choice: 'truth' })
      .send({ type: 'hold-button', inside: true })
    expect(after.state).toBe(frozen)
  })

  it('§16 retry: 새 게임은 깨끗한 처음 상태', () => {
    expect(createGame(123)).toMatchObject({ scene: 'warning', t: 123, bound: false, rounds: [], answers: 0, ending: null })
  })
})
