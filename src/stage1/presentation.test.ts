import { describe, expect, it } from 'vitest'
import { StagePlayer, type SoundCue } from './presentation'

function game() {
  let wall = 0
  const cues: SoundCue[] = []
  const player = new StagePlayer(() => {}, cue => cues.push(cue),
    { boarded: false, choseHand: false, heardBeat: false, explored: false }, () => wall)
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
    const call = boot()
    player.callLift()
    const landing = call + 4160
    at(landing)
    close()
    at(landing + 5000)
    close()
    at(player.entered + 1450)
    player.skipExplanation()
    close()
    const i = player.phaseSince + 1500
    at(i)
    close()
    expect(player.phase).toBe('input')
    return i
  }
  const reveal = (k: number) => {
    at(k)
    close()
    expect(player.phase).toBe('locked')
    at(k + 650)
    at(k + 1100)
    at(k + 1550)
    expect(player.phase).toBe('result')
    return player.phaseSince
  }
  return { player, cues, at, close, hand, boot, openRound, reveal, wall: () => wall }
}

describe('04A 판정과 표시', () => {
  it('마감 tick이 먼저 와도 같은 시각의 안정 표본을 받아 K·R·M을 한 번씩 표시한다', () => {
    const { player, at, hand, openRound, reveal } = game()
    const i = openRound()
    hand(null)
    const k = i + 10000
    at(k)
    hand('paper')
    const r = reveal(k)
    expect(player.history).toHaveLength(1)
    expect(player.history[0]).toMatchObject({ hand: 'paper', outcome: 'draw' })
    expect(player.roomChange).toBeNull()
    expect(player.floorDisplay).toBe('1F')
    at(r + 1550)
    expect(player.roomChange).toMatchObject({ round: 1, at: r + 1550, floor: 5, door: 0 })
    expect(player.floorDisplay).toBe('5F')
  })

  it('첫 패 M부터 독백, 한 번의 탐색과 C 복귀 뒤 다음 판을 연다', () => {
    const { player, at, hand, openRound, reveal } = game()
    openRound()
    hand('rock')
    const r = reveal(player.now() + 3000)
    const m = r + 1550
    at(m)
    expect(player.doorStage).toBe(1)
    expect(player.canLook).toBe(false)
    at(m + 800)
    expect(player.canLook).toBe(true)
    at(m + 1600)
    expect(player.thought).toBe('…뺨에 바람이 스쳤어.')
    at(m + 2000)
    player.toggleLook()
    expect(player.look).toBe('active')
    at(m + 5000)
    expect(player.lookSoon).toBe(true)
    at(m + 6000)
    expect(player.look).toBe('returning')
    at(m + 6650)
    expect(player.look).toBe('idle')
    expect(player.canLook).toBe(false)
    at(m + 7550)
    expect(player.phase).toBe('input')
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
    expect(player.state.stage1.heldSince).toBeNull()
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

  it('13번 안내가 끝난 같은 묶음의 실제 표본을 첫 박자에서 쓴다', () => {
    const { player, at, close, hand, openRound, reveal } = game()
    openRound()
    hand('paper')
    for (let round = 1; round <= 3; round++) {
      const k = player.phaseSince + 3000 + (round === 1 ? 1 : 0)
      const r = reveal(k)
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
    at(arrival + 8200)
    hand('rock')
    close()
    expect(player.view).toBe('stage2')
    expect(player.floorDisplay).toBe('1930819F')
    at(arrival + 11200)
    close()
    expect(player.history.at(-1)).toMatchObject({ stage: 2, hand: 'rock', outcome: 'lose' })
    expect(player.view).toBe('question')
    expect(player.state.questionReadyAt).toBeNull()
  })
})
