import { describe, expect, it } from 'vitest'
import * as config from './config'
import { doorStageForStage1Losses, GHOST_IDLE, GHOST_QUESTIONS, GHOST_RULE, judgeRound, questionAfterLoss } from './rules'

describe('§5 귀신 손 규칙 표', () => {
  it('§5-보: 그대로 따라 한다 → 비김', () => {
    expect(judgeRound('paper')).toEqual({ ghost: 'paper', action: 'mirror', outcome: 'draw' })
  })
  it('§5-바위: 따라 하지 않고 손을 편다 → 패', () => {
    expect(judgeRound('rock')).toEqual({ ghost: 'paper', action: 'open', outcome: 'lose' })
  })
  it('§5-가위: 두 손가락이 펴지지 않아 주먹 → 패', () => {
    expect(judgeRound('scissors')).toEqual({ ghost: 'rock', action: 'scissors-fail', outcome: 'lose' })
  })
  it('§5-묶은 가위: 주먹도 가위도 못 내 보 → 승', () => {
    expect(judgeRound('scissors-bound')).toEqual({ ghost: 'paper', action: 'bound-open', outcome: 'win' })
  })
  it('§5 귀신은 가위를 내지 못한다(§2-3)', () => {
    for (const row of Object.values(GHOST_RULE)) expect(row.ghost).not.toBe('scissors')
  })
  it('§5 묶지 않고 이길 방법이 없다(§6)', () => {
    const wins = Object.entries(GHOST_RULE).filter(([, r]) => r.outcome === 'win').map(([h]) => h)
    expect(wins).toEqual(['scissors-bound'])
  })
  it('§5 결과는 실제 가위바위보와 맞다(귀신이 낸 손 기준)', () => {
    const beats: Record<string, string> = { rock: 'scissors', scissors: 'paper', paper: 'rock' }
    for (const [hand, row] of Object.entries(GHOST_RULE)) {
      const mine = hand === 'scissors-bound' ? 'scissors' : hand
      // 묶은 가위는 귀신 손이 보를 내어 가위에 진다
      const expected = mine === row.ghost ? 'draw' : beats[mine] === row.ghost ? 'win' : 'lose'
      expect(row.outcome, hand).toBe(expected)
    }
  })
  it('§5 대기: 가위를 하면 거울 속 손만 멈칫, 나머지는 따라 한다', () => {
    expect(GHOST_IDLE).toEqual({ paper: 'mirror', rock: 'mirror', scissors: 'hesitate', 'scissors-bound': 'bound-open' })
  })
})

describe('§7.2 귀신 질문 표', () => {
  it('§7.2 1패 이름, 2패 생일(진실/거짓), 3패 무서워(무엇이든)', () => {
    expect(GHOST_QUESTIONS.map((q) => [q.afterLoss, q.id, q.kind])).toEqual([
      [1, 'name', 'truth-lie'],
      [2, 'birthday', 'truth-lie'],
      [3, 'scared', 'any'],
    ])
    expect(questionAfterLoss(2).id).toBe('birthday')
    expect(() => questionAfterLoss(4)).toThrow()
  })
})

describe('§10 문 단계', () => {
  it('§10 두 문의 대결 단계는 0~3', () => {
    expect([0, 1, 2, 3].map(doorStageForStage1Losses)).toEqual([0, 1, 2, 3])
    expect(doorStageForStage1Losses(4)).toBe(3)
  })
})

describe('§15 조정값', () => {
  it('§15 PRD 표 값과 같다', () => {
    expect(config).toMatchObject({
      GESTURE_DEBOUNCE_MS: 300,
      HAND_LOST_WARN_S: 3.0,
      HAND_LOST_SCARE_S: 5.0,
      HAND_LOST_SCRATCH_S: 4.0,
      GHOST_FOLLOW_DELAY_S: 0.1,
      GHOST_DELAY_PER_LOSS_S: 0.03,
      GHOST_TREMOR_IGNORE_DEG: 3,
      GHOST_RING_LAG_S: 0.25,
      PALM_PRINT_FADE_S: 2.0,
      DEAD_REACT_S: 1.5,
      DEAD_ABS_CAP_S: 4.0,
      QUESTION_TIMEOUT_S: 10.0,
      STAGE1_ROUNDS: 3,
      STAGE1_HOLD_S: 3.0,
      STAGE1_STALL_WARN_S: 5.0,
      STAGE1_STALL_LOSE_S: 10.0,
      PANEL_WINDOW_S: 5.0,
      PANEL_PRESS_HOLD_MS: 500,
      STAGE2_DRAW_LIMIT: 2,
      STAGE2_BEAT_S: 3.0,
      STAGE2_BEAT_SPEEDUP: 0.8,
      BIND_HIDE_S: 2.5,
      HOLD_TIME_BY_ANSWERS_S: [20, 35, 50],
      HOLD_DROP_IGNORE_MS: 500,
      HOLD_TRANSITION_GRACE_S: 1.0,
      HOLD_AWAY_BANG_S: 5.0,
      HOLD_FAIL_LIMIT: 3,
      HAND_TRACKING_HZ: 30,
      CALIB_TRY_S: 4.0,
      CALIB_LOST_WARN: { windowS: 1.0, ratio: 0.2 },
      STAGE1_FLOORS: [1, 5, 9, 12],
    })
    expect(config.STAGE1_FLOORS).toHaveLength(config.STAGE1_ROUNDS + 1)
  })
})

describe('§2-4 난수 0%', () => {
  it('§2-4 판정 코드(src/game, 테스트 제외)에 Math.random이 없다', () => {
    const sources = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], { query: '?raw', import: 'default', eager: true })
    expect(Object.keys(sources)).toEqual(expect.arrayContaining(['./engine.ts', './rules.ts', './transitions.ts', './config.ts']))
    for (const [f, src] of Object.entries(sources)) expect(src, f).not.toMatch(/Math\.random/)
  })
})
