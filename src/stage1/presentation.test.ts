import { describe, expect, it } from 'vitest'
import { StagePlayer, WALK, type SoundCue } from './presentation'

function game(visit = { boarded: false, choseHand: false, heardSecond: false }) {
  let wall = 0
  const cues: SoundCue[] = []
  const player = new StagePlayer(() => {}, cue => cues.push(cue),
    visit, () => wall)
  const at = (t: number) => {
    expect(t).toBeGreaterThanOrEqual(wall)
    wall = t
    player.tick()
  }
  const hand = (gesture: 'rock' | 'paper' | 'scissors' | null, present = true, exit?: 'bottom') => {
    player.observeHand({ type: 'hand', gesture, candidate: gesture, present, exit })
  }
  const close = () => at(wall + 1)
  const boot = () => {
    player.send({ type: 'warning-ack' })
    close()
    player.send({ type: 'calibrated', scissors: 'index-middle' })
    close()
    return wall
  }
  const openRound = () => {
    const call = boot() + WALK.noticeHold + WALK.noticePullback
    at(call)
    player.callLift()
    const landing = call + 4160
    at(landing)
    close()
    at(landing + 5000)
    close()
    const facingMirror = player.entered + WALK.turn
    at(facingMirror - 1)
    expect(player.phase).toBe('turn')
    at(facingMirror)
    close()
    expect(player.view).toBe('stage1')
    expect(player.phaseSince).toBe(facingMirror)
    const i = player.phaseSince + 1500
    at(i)
    close()
    expect(player.phase).toBe('input')
    return i
  }
  const reveal = (gesture: 'rock' | 'paper' | 'scissors', touch = false) => {
    if (touch) {
      player.observeHand({ type: 'hand', present: true, gesture: 'paper', touching: true })
      at(wall + 301)
    }
    const fist = wall
    hand('rock')
    at(fist + 3200)
    hand(gesture)
    close()
    expect(player.phase).toBe('throw')
    expect(player.round).toBeNull()
    at(fist + 3650)
    hand(gesture)
    at(fist + 3700)
    close()
    expect(player.phase).toBe('result')
    return player.phaseSince
  }
  return { player, cues, at, close, hand, boot, openRound, reveal, wall: () => wall }
}

describe('04A 판정과 표시', () => {
  it('두 수를 판정 후 함께 공개하고, R 뒤 M에서 층과 두 문을 움직인다', () => {
    const { player, at, hand, openRound, cues, reveal } = game()
    openRound()
    const r = reveal('scissors')
    expect(player.history).toMatchObject([{ hand: 'scissors', ghost: 'rock', outcome: 'lose' }])
    expect(player.doorStage).toBe(0)
    expect(cues.filter(c => c === 'answer')).toHaveLength(1)
    hand('paper')
    const m = r + 1550
    at(m)
    expect(player.doorStage).toBe(1)
    for (const [i, ms] of [0, 350, 560, 770, 980].entries()) {
      at(m + ms)
      expect(player.floorDisplay).toBe(`${i+1}F`)
      expect(player.state.duel).toBeNull()
    }
    expect(cues.filter(c => c === 'clunk')).toHaveLength(4)
    at(m + 1600)
    expect(player.thought).toBe('…뺨에 바람이 스쳤어.')
    at(m + 3900)
    expect(player.phase).toBe('ready')
    expect(player.history).toHaveLength(1)
  })

  it('추론 중인 표본을 기다린 뒤 보!의 마지막 150ms를 촬영 시각으로 판정한다', () => {
    const { player, at, close, hand, openRound } = game()
    const fist = openRound() + 1
    hand('rock')
    at(fist + 3200)
    hand('rock')
    at(fist + 3550)
    player.beginCapture()
    at(fist + 3710)
    expect(player.history).toHaveLength(0)
    hand('scissors')
    close()
    close()
    // Only one scissors observation arrived, even though its processing took 160ms.
    expect(player.history).toHaveLength(0)
    expect(player.state.duel?.attempt).toBe(2)
  })

  it('중단 때 미완료 유지와 묶기만 취소하고, 15초 중단 뒤 남은 소실 시간을 잇는다', () => {
    const { player, at, close, hand, openRound, wall } = game()
    const i = openRound()
    hand('rock')
    close()
    at(i + 1000)
    hand(null, false, 'bottom')
    close()
    at(i + 5800)
    player.suspend()
    expect(player.state.hand.pocketSince).toBeNull()
    expect(player.state.selection.heldSince).toBeNull()
    expect(player.state.hand.lostSince).toBe(i + 1000)
    at(wall() + 15000)
    expect(player.now()).toBe(i + 5800)
    hand(null, false)
    player.prepareResume()
    at(wall() + 999)
    expect(player.paused).toBe(true)
    at(wall() + 1)
    expect(player.paused).toBe(false)
    at(wall() + 199)
    expect(player.view).toBe('stage1')
    at(wall() + 1)
    close()
    expect(player.view).toBe('end-jumpscare')
  })

  it('첫 방문과 재방문 모두 13번에서 계속을 기다리고, 복귀 끝의 표본으로 대결한다', () => {
    const visit = { boarded: false, choseHand: false, heardSecond: false }
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(visit.heardSecond).toBe(attempt > 0)
      const { player, at, close, hand, openRound, reveal } = game(visit)
      openRound()
      hand('paper')
      for (let round = 1; round <= 3; round++) {
        const r = reveal('paper')
        const m = r + 1550
        at(m)
        if (round < 3) {
          at(m + 2200)
          at(m + 3100)
          close()
        } else at(m + 1200)
      }
      expect(player.view).toBe('no13')
      expect(player.doorStage).toBe(0)
      const arrival = player.entered
      at(arrival + 5200)
      expect(player.phase).toBe('instruction')
      hand(null, false)
      at(arrival + 15200)
      expect(player.phase).toBe('instruction')
      expect(player.state.hand.lostSince).toBeNull()
      expect(player.state.selection.callAt).toBeNull()
      expect(player.floorDisplay).toBe('1930819F')
      expect(player.history).toHaveLength(3)
      player.continueSecond()
      player.continueSecond()
      at(arrival + 16799)
      expect(player.state.selection.callAt).toBeNull()
      at(arrival + 16800)
      hand('rock')
      close()
      expect(player.view).toBe('stage2')
      expect(player.floorDisplay).toBe('1930819F')
      expect(player.state.selection.callAt).toBe(arrival + 16800)
      const r = reveal('rock')
      at(r + 1550)
      expect(player.history.at(-1)).toMatchObject({ stage: 2, hand: 'rock', outcome: 'lose' })
      expect(player.view).toBe('question')
      expect(player.state.questionReadyAt).toBeNull()
    }
  })
})

describe('13번 이후 화면과 판정 경계', () => {
  function second() {
    const play = game()
    const { player, close } = play
    player.state.scene = player.view = 'no13'
    player.send({ type: 'presented' })
    player.send({ type: 'round-call' })
    close()
    expect(player.view).toBe('stage2')
    return play
  }

  it('세 번 연속 보로 비겨 다시 준비하고, 실제 패배 뒤에만 질문을 연다', () => {
    const { player, at, hand, close, reveal } = second()
    for (let n = 0; n < 3; n++) {
      expect(player.inputSeconds).toBe(5)
      expect(player.history).toHaveLength(n)
      const r = reveal('paper')
      expect(player.round).toMatchObject({ outcome: 'draw', hand: 'paper', ghost: 'paper' })
      expect(player.mirrorFill).toBe(0)
      at(r + 1550)
      expect(player.phase).toBe('ready')
      at(r + 2450)
      close()
      expect(player.phase).toBe('input')
      expect(player.state.question).toBeNull()
    }
    const loss = reveal('rock')
    expect(player.mirrorFill).toBe(1)
    at(loss + 1550)
    hand(null, false, 'bottom')
    at(30000)
    close()
    expect(player.view).toBe('question')
    expect(player.state.questionReadyAt).toBeNull()
    player.send({ type: 'question-ready' })
    close()
    at(40001)
    player.answer('truth')
    player.answer('lie')
    close()
    expect(player.state.answers).toBe(1)
    expect(player.phase).toBe('reflect')
    expect(player.mirrorFill).toBe(1)
    at(42401)
    expect(player.phase).toBe('refocus')
    at(43400)
    expect(player.state.hand.lostSince).toBeNull()
    expect(player.state.selection.callAt).toBeNull()
    at(43401)
    close()
    expect(player.state.hand.lostSince).toBe(43401)
    expect(player.state.selection.callAt).toBe(43401)
    expect(player.state.bound).toBe(false)
    at(48401)
    close()
    expect(player.route?.on).toBe('hand-lost-scare')
    expect(player.history).toHaveLength(4)
    expect(player.mirrorFill).toBe(1)
  })

  it('소실 5초 정각에는 판 기록 없이 공격으로 전환한다', () => {
    const { player, at, close, cues } = second()
    at(3000)
    close()
    at(4000)
    close()
    at(5000)
    player.observeHand({ type: 'hand', gesture: null, candidate: 'paper', present: true })
    close()
    expect(cues).toContain('scratch')
    expect(player.view).toBe('end-jumpscare')
    expect(player.history).toHaveLength(0)
  })

  function arrive() {
    const play = second()
    const { player, at } = play
    const r = play.reveal('scissors', true)
    expect(player.state.origin).toBe(2)
    at(r + 1550)
    expect(player.view).toBe('no3')
    at(r + 1550 + WALK.doorOpen + WALK.exit)
    expect(player.phase).toBe('glass')
    return play
  }

  it('조합 글자 단위로 120자, 답 한 번 뒤 1.5초 동안 출발 불가, 3초 읽고 4초 귀로 뒤 H', () => {
    const { player, at, close, wall } = arrive()
    const t = wall()
    player.askGlass('  ')
    player.askGlass('꿈'.repeat(121))
    expect(player.phase).toBe('glass')
    player.askGlass('집'.normalize('NFD').repeat(120))
    player.askGlass('강아지')
    expect(player.glassAnswer).toBe('돌아갈 수 있다. 반드시.')
    player.leaveGlass()
    at(t + 1499)
    expect(player.phase).toBe('writing')
    at(t + 1500)
    expect(player.phase).toBe('read')
    at(t + 4500)
    expect(player.phase).toBe('walk-back')
    at(t + 7350)
    expect(player.actualDoor).toBe(false)
    player.send({ type: 'hold-button', inside: true })
    at(t + 8499)
    expect(player.view).toBe('no3')
    at(t + 8500)
    close()
    expect(player.view).toBe('no11')
    expect(player.state.hold).toMatchObject({ heldMs: 0, requiredMs: 20000, inside: true })
    expect(player.state.answers).toBe(0)
  })

  it('빈칸 15초 뒤 예고를 수정으로 지우며 초안 45초와 10초 경고 뒤에 제출 없이 떠난다', () => {
    const { player, at, wall } = arrive()
    const t = wall()
    at(t + 15000)
    expect(player.secondsLeft).toBe(10)
    player.editGlass(true)
    at(t + 59999)
    expect(player.secondsLeft).toBe(0)
    at(t + 60000)
    expect(player.secondsLeft).toBe(10)
    at(t + 70000)
    expect(player.phase).toBe('walk-back')
    expect(player.glassAnswer).toBe('')
  })
})
