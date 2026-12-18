// 장면 전환 표 — PRD §3(원작 번호 → 장면), §4(장면 흐름), §4.1(버튼 패널), §16(엔딩)을 데이터로 옮긴 한 곳.
// 표에 없는 전환은 일어나지 않는다: transition()이 실행 중 막는다(예외).
// 엔딩은 끝 상태다: 엔딩에서 나가는 줄이 표에 없다.

export const ENDINGS = ['end-absent', 'end-home', 'end-escape', 'end-swapped', 'end-death', 'end-jumpscare'] as const
export type EndingId = (typeof ENDINGS)[number]

export const SCENES = [
  'warning', // 경고 화면 (게임 밖, §13)
  'calibration', // 캘리브레이션 (게임 밖, §12.4)
  'corridor', // 복도
  'boarding', // 탑승 ~ 혼자 움직이기 전: 층 버튼이 눌리는 창 (§4.1)
  'panel-ride', // 숨은 분기: 누른 층으로 평범하게 가서 문이 열림 (§4.1)
  'ascend', // 문 닫힘 → 혼자 움직임, 의식 진입 (원작 머리말)
  'stage1', // 1단계 가위바위보 (원작 1번, §6)
  'no13', // 최고층에서 내리지 못함 (원작 13번)
  'stage2', // 2단계 가위바위보 (원작 6번, §7)
  'question', // 귀신 질문 (§7.2)
  'realization', // 깨달음 독백 (§7.2, 1·2패 뒤 진실 대답 다음)
  'no3', // 유리창 질문 (원작 3번, §9.1)
  'no10', // 계단 귀가 (원작 10번, §9.2)
  'no11', // 열림 버튼 버티기 (원작 11번, §9.3)
  'no99', // 뒤바뀜 (원작 99번, §9.4)
  ...ENDINGS,
] as const
export type SceneId = (typeof SCENES)[number]

export const TRIGGERS = [
  'warning-ack', // 경고 화면 확인
  'calibrated', // 바위·보·가위 확정 (§12.4)
  'presented', // 장면 연출이 끝남(서술·이동·답 쓰기 등)
  'panel-pressed', // 혼자 움직이기 전에 층 버튼 누름 (§4.1)
  'panel-window-closed', // 층 버튼 창이 닫혀 혼자 움직이기 시작 (§4.1)
  'stage1-win', // 1단계 묶고 이김 (§6)
  'stage1-no-win', // 1단계 3판 무승 → 최고층 (§6)
  'stage2-win', // 2단계 묶고 이김 (§7.1)
  'stage2-lose', // 2단계 패(비김 제한·첫 미응답 포함) → 질문 (§7.1)
  'beat-miss-twice', // 2단계 박자 미응답 2회 (§7.1·§12.2)
  'hand-lost-scare', // 1·2단계 손 소실 5초 (§12.1)
  'answer-truth', // 1·2번째 질문 진실 (§7.2)
  'answer-lie', // 1·2번째 질문 거짓 (§7.2)
  'answer-third', // 3번째 질문에 대답 (§7.2)
  'question-timeout', // 질문 10초 초과 (§7.2)
  'to-stairs', // 3번 끝, 1단계에서 왔음 (§3)
  'to-hold-button', // 3번 끝, 2단계에서 왔음 (§3)
  'hold-complete', // 11번 끝까지 버팀 (§9.3)
  'hold-fail-limit', // 11번 유효 이탈 3회 (§9.3)
] as const
export type TriggerId = (typeof TRIGGERS)[number]

export interface TransitionRow {
  from: SceneId
  on: TriggerId
  to: SceneId
}

/** 장면 전환 표. 순서는 §4 흐름 순서 */
export const TRANSITIONS: readonly TransitionRow[] = [
  { from: 'warning', on: 'warning-ack', to: 'calibration' },
  { from: 'calibration', on: 'calibrated', to: 'corridor' },
  { from: 'corridor', on: 'presented', to: 'boarding' },
  // §4.1 숨은 분기: 혼자 움직이기 전에만. ascend 뒤에는 panel-pressed 줄이 없다
  { from: 'boarding', on: 'panel-pressed', to: 'panel-ride' },
  { from: 'panel-ride', on: 'presented', to: 'end-absent' },
  { from: 'boarding', on: 'panel-window-closed', to: 'ascend' },
  { from: 'ascend', on: 'presented', to: 'stage1' },
  // 1단계 (원작 1번)
  { from: 'stage1', on: 'stage1-win', to: 'no3' },
  { from: 'stage1', on: 'stage1-no-win', to: 'no13' },
  { from: 'stage1', on: 'hand-lost-scare', to: 'end-jumpscare' },
  // 13번 → 2단계 (원작 6번)
  { from: 'no13', on: 'presented', to: 'stage2' },
  { from: 'stage2', on: 'stage2-win', to: 'no3' },
  { from: 'stage2', on: 'stage2-lose', to: 'question' },
  { from: 'stage2', on: 'beat-miss-twice', to: 'end-death' },
  { from: 'stage2', on: 'hand-lost-scare', to: 'end-jumpscare' },
  { from: 'question', on: 'answer-truth', to: 'realization' },
  { from: 'question', on: 'answer-lie', to: 'end-death' },
  { from: 'question', on: 'question-timeout', to: 'end-death' },
  { from: 'question', on: 'answer-third', to: 'no99' },
  { from: 'realization', on: 'presented', to: 'stage2' },
  // 3번 → 10번 / 11번
  { from: 'no3', on: 'to-stairs', to: 'no10' },
  { from: 'no3', on: 'to-hold-button', to: 'no11' },
  { from: 'no10', on: 'presented', to: 'end-home' },
  { from: 'no11', on: 'hold-complete', to: 'end-escape' },
  { from: 'no11', on: 'hold-fail-limit', to: 'no99' },
  // 99번
  { from: 'no99', on: 'presented', to: 'end-swapped' },
]

export function isEnding(scene: SceneId): scene is EndingId {
  return (ENDINGS as readonly string[]).includes(scene)
}

/** 표에서 다음 장면을 찾는다. 없으면 null */
export function findTransition(from: SceneId, on: TriggerId): SceneId | null {
  return TRANSITIONS.find((r) => r.from === from && r.on === on)?.to ?? null
}

/** 표에 있는 전환만 한다. 없는 전환을 부르면 예외(엔진 버그) */
export function transition(from: SceneId, on: TriggerId): SceneId {
  const to = findTransition(from, on)
  if (to === null) throw new Error(`전환 표에 없음: ${from} --${on}-->`)
  return to
}
