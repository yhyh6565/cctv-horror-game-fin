import { DUEL_TIMING as TIMING } from './config'
import { describe, expect, it } from 'vitest'
import { Duel, type Round, type Sample } from './duel'

const paper: Sample = { move: 'paper', touching: false }
const touch: Sample = { ...paper, touching: true }
const scissors: Sample = { move: 'scissors', kind: 'index-middle', touching: false }
const rock: Sample = { move: 'rock', touching: false }
const unknown: Sample = { move: 'none', touching: false }

// Feed one classified camera frame every 33 ms. The render clock closes the window.
function readWindow(duel: Duel, beat: number, sample: Sample | null) {
  for (let offset = 0; offset < 500; offset += 33) duel.sample(beat + offset, sample)
  duel.advance(beat + 500)
}

describe.each([1, 2] as const)('라운드 %i', (round: Round) => {
  const { prepare, grip } = TIMING.round[round]

  it.each([-1, 0, 1])('첫 보!가 탈출과 %+dms일 때', difference => {
    const duel = new Duel(round)
    const contact = 600
    const escape = contact + (round === 1 ? 5_200 : 4_700)
    const fist = contact + (round === 1 ? 2_000 : 1_500) + difference
    duel.sample(0, paper)
    duel.sample(contact, touch)
    expect(duel.escapeAt).toBe(escape)
    duel.sample(fist, rock)
    duel.advance(fist + TIMING.fist)
    duel.sample(fist + TIMING.fist + 1450, scissors)
    readWindow(duel, escape + difference, scissors)
    expect(duel.result).toEqual({
      time: escape + difference + 500, caught: difference <= 0, player: 'scissors',
      ghost: difference <= 0 ? 'paper' : 'rock', outcome: difference <= 0 ? 'win' : 'lose', reason: 'table',
    })
    duel.advance(99999)
    const events = duel.drain()
    expect(events.filter(e => e.name === 'result')).toHaveLength(1)
    expect(events.filter(e => e.name === 'release')).toHaveLength(1)
  })

  it.each([-1, 0, 1])('주먹이 마감과 %+dms일 때 한 번 시작', difference => {
    const duel = new Duel(round)
    duel.sample(0, paper)
    duel.sample(prepare - TIMING.fist + difference, rock)
    duel.advance(prepare + 4)
    duel.sample(prepare + 1300, scissors)
    readWindow(duel, prepare + Math.min(0, difference) + TIMING.firstBeats[2], scissors)
    const events = duel.drain()
    expect(events.filter(e => e.name === 'start')).toEqual([{
      name: 'start', cause: difference < 0 ? 'fist' : 'deadline', time: prepare + Math.min(0, difference),
    }])
    expect(events.filter(e => e.name === 'beat').map(e => e.index)).toEqual([0, 1, 2])
    expect(duel.result?.player).toBe('scissors')
  })

  it.each(['fist', 'deadline'] as const)('%s 준비 종료 뒤 안내·쉼·박자가 정해진 시각에 한 번씩 나옴', cause => {
    const duel = new Duel(round)
    const start = cause === 'fist' ? 400 : prepare
    duel.sample(0, cause === 'fist' ? rock : paper)
    duel.advance(start)
    expect(duel.drain()).toEqual([{ name: 'start', cause, time: start }])
    expect(duel.showGuide).toBe(true)
    duel.advance(start + 699)
    expect(duel.showGuide).toBe(true)
    duel.advance(start + 700)
    expect(duel.showGuide).toBe(false)
    duel.advance(start + 1399)
    expect(duel.showGuide).toBe(false)
    expect(duel.drain()).toEqual([])

    for (const [index, offset] of [1_400, 2_100, 2_800].entries()) {
      duel.advance(start + offset - 1)
      expect(duel.drain()).toEqual([])
      expect(duel.result).toBeNull()
      duel.advance(start + offset)
      const events = duel.drain()
      expect(events.filter(e => e.name === 'beat')).toEqual([{ name: 'beat', index, time: start + offset }])
    }
    expect(duel.result).toBeNull()
    readWindow(duel, start + 2_800, paper)
    expect(duel.result?.time).toBe(start + 3_300)
  })

  it('마감 직전 접촉 후 주먹 없이 자동 시작', () => {
    const duel = new Duel(round)
    duel.sample(0, paper)
    duel.sample(prepare - 1, touch)
    duel.advance(prepare)
    expect(duel.result).toBeNull()
    expect(duel.contactAt).toBe(prepare - 1)
    expect(duel.beatStart).toBe(prepare)
    duel.sample(prepare + 1500, scissors)
    readWindow(duel, prepare + TIMING.firstBeats[2], scissors)
    expect(duel.result?.outcome).toBe('win')
  })

  it.each([
    [paper, false, 'draw'], [paper, true, 'draw'], [rock, false, 'lose'], [rock, true, 'lose'],
  ] as const)('가위 외의 수에도 붙잡힘과 무관하게 승부표 적용 (%j, %s)', (finalMove, caught, outcome) => {
    const duel = new Duel(round)
    duel.sample(0, paper)
    if (caught) duel.sample(prepare - 300, touch)
    duel.advance(prepare)
    duel.sample(prepare + 1400, finalMove)
    readWindow(duel, prepare + TIMING.firstBeats[2], finalMove)
    expect(duel.result).toMatchObject({ player: finalMove.move, ghost: 'paper', caught, outcome })
  })

  it('장치 중단 뒤에도 같은 탈출 시각과 재시도 기회', () => {
    const duel = new Duel(round)
    duel.sample(0, paper)
    duel.sample(prepare, touch)
    const escape = duel.escapeAt
    const first = prepare + TIMING.firstBeats[2]
    duel.sample(first - 1, unknown)
    readWindow(duel, first, unknown)
    expect(duel.attempt).toBe(2)
    expect(duel.escapeAt).toBe(escape)
    expect(duel.escapeAt).toBe(prepare + grip)
    expect(duel.result).toBeNull()
    expect(duel.showGuide).toBe(false)
    duel.interrupt()
    const retry = first + 500
    duel.sample(retry + 1, unknown)
    duel.sample(retry + 1550, scissors)
    readWindow(duel, retry + TIMING.repeatBeats[2], scissors)
    expect(duel.result?.caught).toBe(false)
    expect(duel.result?.outcome).toBe('lose')
    expect(duel.drain().filter(e => e.name === 'beat').slice(3)).toEqual(
      [700, 1_400, 2_100].map((offset, index) => ({ name: 'beat', index, time: retry + offset })),
    )
  })

  it('손은 보이지만 두 번 수 미인식이면 한 번 패배', () => {
    const duel = new Duel(round)
    duel.sample(0, unknown)
    const first = prepare + TIMING.firstBeats[2]
    readWindow(duel, first, unknown)
    readWindow(duel, first + 500 + TIMING.repeatBeats[2], unknown)
    expect(duel.result).toMatchObject({ outcome: 'lose', reason: 'unreadable' })
    expect(duel.drain().filter(e => e.name === 'retry')).toHaveLength(1)
  })

  it('보!와 동시에 손 소실이 오면 미인식 기회를 차감하지 않음', () => {
    const duel = new Duel(round)
    duel.sample(0, paper)
    const reveal = prepare + TIMING.firstBeats[2]
    duel.advance(reveal, false)
    expect(duel.result).toBeNull()
    duel.sample(reveal, null)
    duel.advance(reveal + 500)
    expect(duel.phase).toBe('missing-at-beat')
    expect(duel.attempt).toBe(1)
    duel.sample(reveal + TIMING.lost - 1, paper)
    expect(duel.phase).toBe('beats')
    expect(duel.showGuide).toBe(false)
    readWindow(duel, reveal + TIMING.lost - 1 + TIMING.repeatBeats[2], paper)
    expect(duel.result).toMatchObject({ outcome: 'draw', reason: 'table' })
  })

  it('손 소실 5초 정각에는 복구해도 소실 패배', () => {
    const duel = new Duel(round)
    duel.sample(0, paper)
    duel.sample(30, null)
    duel.sample(30 + TIMING.lost, scissors)
    expect(duel.result).toMatchObject({ outcome: 'lose', reason: 'lost', time: 30 + TIMING.lost })
    expect(duel.drain().map(event => event.name)).toEqual(['tap', 'scratch', 'result'])
  })

  it('보! 전부터 같은 수여도 첫 구간 표본이 늦으면 유지 시간을 소급하지 않음', () => {
    const duel = new Duel(round)
    duel.sample(0, paper)
    duel.advance(prepare)
    const reveal = prepare + TIMING.firstBeats[2]
    duel.sample(reveal - TIMING.stable + 1, scissors)
    duel.sample(reveal + 351, scissors)
    duel.sample(reveal + 500, scissors)
    expect(duel.attempt).toBe(2)
    expect(duel.result).toBeNull()
  })
})

it.each([0, 175, 350, 351])('주먹에서 보! +%ims에 전환한 수는 마지막 150ms로 판정', offset => {
  const duel = new Duel(1)
  duel.sample(0, rock)
  const beat = 3200
  for (let ms = -33; ms < offset; ms += 33) duel.sample(beat + ms, rock)
  for (let ms = offset; ms < 500; ms += 33) duel.sample(beat + ms, scissors)
  duel.advance(beat + 499)
  expect(duel.result).toBeNull()
  expect(duel.attempt).toBe(1)
  duel.advance(beat + 500)
  if (offset <= 350) expect(duel.result).toMatchObject({ time: beat + 500, player: 'scissors', ghost: 'rock' })
  else expect(duel.attempt).toBe(2)
})

it('중간 수가 안정돼도 조기 확정하지 않고 끝 표본의 변화도 반영', () => {
  const duel = new Duel(1)
  duel.sample(0, rock)
  for (let t = 3200; t < 3700; t += 33) duel.sample(t, t < 3430 ? rock : scissors)
  duel.sample(3700, paper)
  expect(duel.result).toBeNull()
  expect(duel.drain().filter(e => e.name === 'retry')).toEqual([{ name: 'retry', time: 3700 }])
})

it('보! 정각 손이 잠시 사라져도 구간 끝에 보가 안정되면 첫 시도에 채택', () => {
  const duel = new Duel(2)
  duel.sample(0, rock)
  duel.sample(3200, null)
  for (let t = 3400; t < 3700; t += 33) duel.sample(t, paper)
  duel.advance(3700)
  expect(duel.result).toMatchObject({ player: 'paper', ghost: 'paper', outcome: 'draw' })
  expect(duel.attempt).toBe(1)
})

it('마지막 150ms에 표본이 없으면 앞선 수를 확정하지 않고 구간 뒤 표본은 다음 시도로 넘김', () => {
  const duel = new Duel(1)
  duel.sample(0, rock)
  for (let t = 3200; t < 3500; t += 33) duel.sample(t, scissors)
  duel.sample(3701, scissors)
  expect(duel.result).toBeNull()
  expect(duel.beatStart).toBe(3700)
  expect(duel.attempt).toBe(2)
})

it.each(['loss', 'device'] as const)('두 번째 판정 중 %s 복구가 두 번째 미인식 패배로 기록되지 않음', reason => {
  const duel = new Duel(1)
  duel.sample(0, touch)
  duel.sample(600, rock)
  const escape = duel.escapeAt
  readWindow(duel, 3800, unknown)
  const beat = 6400
  duel.sample(beat, scissors)
  duel.advance(beat + 400)
  if (reason === 'device') duel.interrupt()
  else duel.sample(beat + 400, null)
  duel.sample(beat + 499, scissors)
  duel.advance(beat + 500)
  expect(duel.attempt).toBe(2)
  expect(duel.result).toBeNull()
  expect(duel.escapeAt).toBe(escape)
  readWindow(duel, beat + 500 + 2100, paper)
  expect(duel.result).toMatchObject({ player: 'paper', ghost: 'paper', caught: false })
})
