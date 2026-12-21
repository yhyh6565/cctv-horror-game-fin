// 판정 규칙 표 — PRD §5(귀신 손), §7.1(2단계 판정), §7.2(귀신 질문), §10(문 단계)을 데이터로 옮긴 한 곳.
// 판정에 난수를 쓰지 않는다(PRD §2-4). 이 표 하나가 1단계·2단계의 모든 판을 정한다.

/** 인식된 손 모양(입력 층이 디바운스까지 마친 값) */
export type Gesture = 'rock' | 'paper' | 'scissors'
/** 가위 두 종류(§5). 캘리브레이션에서 그 사람이 낸 것을 기억한다 */
export type ScissorsKind = 'thumb-index' | 'index-middle'
/** 판에서 내 손: 손가락을 묶은 뒤에는 모양 인식을 쓰지 않고 늘 '묶인 가위'다(§8) */
export type PlayerHand = Gesture | 'scissors-bound'
/** 귀신 손이 하는 일(화면에 보이는 동작) */
export type GhostAction = 'mirror' | 'open' | 'scissors-fail' | 'bound-open' | 'hesitate'
export type Outcome = 'win' | 'draw' | 'lose'

export interface GhostRuleRow {
  /** 귀신 손이 실제로 낸 모양 */
  ghost: Gesture
  action: GhostAction
  /** 플레이어 쪽 결과 */
  outcome: Outcome
}

/**
 * PRD §5 표: "거울 속 손은 내 손을 따라 한다. 이길 수 있으면 따라 하지 않고 이기는 손을 낸다. 가위는 만들지 못한다."
 * | 보 → 따라 함(비김) | 바위 → 혼자 폄(패) | 가위 → 펴다 말려 주먹(패) | 묶은 가위 → 주먹도 가위도 못 내 보(승) |
 */
export const GHOST_RULE: Readonly<Record<PlayerHand, GhostRuleRow>> = {
  paper: { ghost: 'paper', action: 'mirror', outcome: 'draw' },
  rock: { ghost: 'paper', action: 'open', outcome: 'lose' },
  scissors: { ghost: 'rock', action: 'scissors-fail', outcome: 'lose' },
  'scissors-bound': { ghost: 'paper', action: 'bound-open', outcome: 'win' },
}

/**
 * 가위바위보를 하지 않는 대기 시간(§5): 가위를 하면 거울 속 손만 멈칫한다. 나머지는 따라 한다
 * (바위도 따라 한다 — 손 스파이크 동작 통과 판, PRD §19-12).
 * 묶은 손은 판과 같은 이유로 주먹도 가위도 못 내 펴진다(§5 묶은 것이 이기는 이유).
 */
export const GHOST_IDLE: Readonly<Record<PlayerHand, GhostAction>> = {
  paper: 'mirror',
  rock: 'mirror',
  scissors: 'hesitate',
  'scissors-bound': 'bound-open',
}

export function judgeRound(hand: PlayerHand): GhostRuleRow {
  return GHOST_RULE[hand]
}

/** 2단계 박자 미응답(§7.1): 첫 번째는 경고와 함께 패, 이 횟수째는 사망 */
export const BEAT_MISS_DEATH = 2

/** 귀신 질문(§7.2): n패 뒤 n번째 질문 */
export interface GhostQuestion {
  id: 'name' | 'birthday' | 'scared'
  /** 몇 번째 패 뒤에 오나 */
  afterLoss: 1 | 2 | 3
  text: string
  /** truth-lie = 진실이면 통과, 거짓이면 사망. any = 무엇을 고르든 대답하면 99번 */
  kind: 'truth-lie' | 'any'
}

export const GHOST_QUESTIONS: readonly GhostQuestion[] = [
  { id: 'name', afterLoss: 1, text: '이름이 뭐야?', kind: 'truth-lie' },
  { id: 'birthday', afterLoss: 2, text: '생일이 언제야?', kind: 'truth-lie' },
  { id: 'scared', afterLoss: 3, text: '지금 무서워?', kind: 'any' },
]

export function questionAfterLoss(losses: number): GhostQuestion {
  const q = GHOST_QUESTIONS.find((x) => x.afterLoss === losses)
  if (!q) throw new Error(`§7.2: ${losses}패 뒤 질문 없음`)
  return q
}

export type DuelDoorStage = 0 | 1 | 2 | 3
/** 실제 문·거울 문은 §10의 0~3단계를 함께 쓰고 13번에서도 마지막 폭을 유지한다. */
export function doorStageForStage1Losses(losses: number): DuelDoorStage {
  return Math.max(0, Math.min(losses, 3)) as DuelDoorStage
}
