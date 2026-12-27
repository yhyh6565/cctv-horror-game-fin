import { describe, expect, it } from 'vitest'
import { createGame, step } from './engine'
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

  it('접촉 후 가위로 이기면 10번 계단에서 귀가한다', () => {
    const p = new Play().toStage1().catchAndWin()
    expect(p.state.rounds).toMatchObject([{ stage: 1, hand: 'scissors', ghost: 'paper', caught: true, outcome: 'win' }])
    expect(p.scene).toBe('no10')
    expect(p.presented().state.ending).toBe('end-home')
  })

  it('§12.5 판 신호 때 손이 없으면 손 소실 5초 점프스케어가 5초 쾅보다 먼저', () => {
    const p = new Play().toStage1().show('paper').send({ type: 'round-call' }).hide().wait(5 * S)
    expect(p.state.ending).toBe('end-jumpscare')
    expect(p.effects.some((e) => e.type === 'glass-bang')).toBe(false)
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

it('아래로 손을 숨겼다 돌아와도 붙잡힘이 생기지 않는다', () => {
  const p = new Play().toStage1().show('paper').send({ type: 'round-call' }).hide('bottom').wait(2500)
  p.show('scissors').finishChoice()
  expect(p.state.rounds).toMatchObject([{ hand: 'scissors', caught: false, outcome: 'lose' }])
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
    p.show('rock').finishChoice().hide()
    expect(p.scene).toBe('question')
    expect(p.state.hand.lostMs).toBe(0)
    p.readyQuestion().wait(9 * S).send({ type: 'answer', choice: 'truth' }).wait(30 * S)
    expect(p.scene).toBe('realization')
    expect(p.state.hand.lostMs).toBe(0)
    const rounds = p.state.rounds.slice()
    p.presented()
    expect(p.state.hand).toMatchObject({ lostMs: 0, lostWarned: false, lostScratched: false })
    expect(p.state.stage2.losses).toBe(1)
    expect(p.state.rounds).toEqual(rounds)
    p.wait(4999)
    expect(p.state.ending).toBe(null)
    p.wait(1)
    expect(p.state.ending).toBe('end-jumpscare')
  })
})

describe('§7 2단계', () => {
  it('§7·§10 13번 진입: 마지막 문 폭 유지, 연출 뒤 2단계, 선택 창에서만 감시', () => {
    const p = new Play().toStage2()
    expect(p.state.doorStage).toBe(0)
    expect(p.state.selection.callAt).toBe(p.state.sceneSince)
  })

  it('§7.1 패 → 붉은 빛 한 단계 + 1번째 질문', () => {
    const p = new Play().toStage2().show('rock').finishChoice()
    expect(p.scene).toBe('question')
    expect(p.state.redLight).toBe(1)
    expect(p.state.question?.id).toBe('name')
  })

  it('§7.1 비김 뒤에는 새 선택 창이 열리기 전까지 판정하지 않는다', () => {
    const p = new Play().toStage2().show('paper').finishChoice()
    expect(p.state.selection.callAt).toBeNull()
    p.hide().wait(12000)
    const rounds = () => p.state.rounds.filter(round => round.stage === 2)
    expect(rounds()).toHaveLength(1)
    expect(p.state.hand.lostSince).toBeNull()
    p.show('paper').finishChoice()
    expect(rounds()).toHaveLength(2)
  })

  it('§7 연속 보는 계속 비기고 다음 실제 패배에서 첫 질문이 열린다', () => {
    const p = new Play().toStage2()
    for (let n = 1; n <= 4; n++) {
      p.show('paper').finishChoice()
      const rounds = p.state.rounds.filter(round => round.stage === 2)
      expect(rounds).toHaveLength(n)
      expect(rounds.at(-1)).toMatchObject({ hand: 'paper', ghost: 'paper', outcome: 'draw' })
      expect(p.state).toMatchObject({ scene: 'stage2', stage2: { losses: 0 }, redLight: 0, question: null })
    }
    p.show('rock').finishChoice()
    expect(p.state).toMatchObject({ scene: 'question', stage2: { losses: 1 }, redLight: 1, question: { id: 'name' } })
    p.readyQuestion().send({ type: 'answer', choice: 'truth' }).presented().show('paper').finishChoice()
    expect(p.scene).toBe('stage2')
    expect(p.state.stage2.losses).toBe(1)
  })

  it('§7.1 묶고 이기면 3번 → 11번', () => {
    const p = new Play().toStage2().catchAndWin()
    expect(p.scene).toBe('no3')
    expect(p.state.origin).toBe(2)
    p.presented()
    expect(p.scene).toBe('no11')
  })

  it('§12.2 유효한 수가 없는 패는 매번 질문으로 이어진다', () => {
    const p = new Play().toStage2().show(null)
    for (let loss = 1; loss <= 3; loss++) {
      p.finishChoice()
      expect(p.state).toMatchObject({ scene: 'question', redLight: loss, question: { afterLoss: loss } })
      expect(p.state.rounds.at(-1)).toMatchObject({ reason: 'unreadable', hand: null, ghost: null })
      if (loss < 3) p.readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
    }
  })
})

describe('§7.2 귀신 질문', () => {
  it('§7.2 1·2번째 질문 진실 → 깨달음 독백 → 2단계', () => {
    const p = new Play().toStage2().show('rock').finishChoice().readyQuestion().send({ type: 'answer', choice: 'truth' })
    expect(p.scene).toBe('realization')
    p.presented()
    expect(p.scene).toBe('stage2')
    expect(p.state.answers).toBe(1)
  })

  it('§7.2 거짓 대답 → 사망', () => {
    const p = new Play().toStage2().show('rock').finishChoice().readyQuestion().send({ type: 'answer', choice: 'lie' })
    expect(p.state.ending).toBe('end-death')
  })

  it('§7.2 2번째 질문 거짓 → 사망', () => {
    const p = new Play().toStage2().show('rock').finishChoice().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented().finishChoice()
    expect(p.state.question?.id).toBe('birthday')
    p.readyQuestion().send({ type: 'answer', choice: 'lie' })
    expect(p.state.ending).toBe('end-death')
  })

  it('§7.2 응답 제한 10초를 넘기면 사망', () => {
    const p = new Play().toStage2().show('rock').finishChoice().readyQuestion().wait(9999)
    expect(p.scene).toBe('question')
    p.wait(1)
    expect(p.state.ending).toBe('end-death')
  })

  it('§7.2 마감 순간(정확히 10초)에 온 대답은 늦지 않았다 (§19-12)', () => {
    const p = new Play().toStage2().show('rock').finishChoice()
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
  p.finishChoice().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
  p.finishChoice().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
  p.finishChoice()
  return p
}

/** 2단계에서 대답 n번 뒤 묶고 이겨 11번까지 */
function toHold(answers: 0 | 1 | 2): Play {
  const p = new Play().toStage2().show('rock')
  for (let i = 0; i < answers; i++) p.finishChoice().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented()
  p.catchAndWin().presented()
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
    const p = new Play().toStage2().catchAndWin()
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
  it('§16 불참 · 귀가 · 탈출 · 뒤바뀜(질문·이탈) · 사망(거짓·초과) · 점프스케어', () => {
    const endings = {
      absent: new Play().toBoarding().send({ type: 'panel', floor: 2 }).wait(500).presented(),
      home: new Play().toStage1().catchAndWin().presented(),
      escape: toHold(2).send({ type: 'hold-button', inside: true }).wait(50 * S),
      swappedByAnswer: threeLosses().readyQuestion().send({ type: 'answer', choice: 'truth' }).presented(),
      deathByLie: new Play().toStage2().show('rock').finishChoice().readyQuestion().send({ type: 'answer', choice: 'lie' }),
      deathByTimeout: new Play().toStage2().show('rock').finishChoice().readyQuestion().wait(10 * S),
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
