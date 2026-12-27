// 조정값 설정 — PRD §15 표를 그대로 옮긴 한 곳. 값을 바꿀 때는 PRD §15를 먼저 고친다.
// "(제안)" = PRD에서 아직 확정 안 된 값(§19). 확정되면 표시를 지운다.

/** 손 모양 이벤트 디바운스(최소 300ms, 프로젝트 규칙). 입력 층이 쓴다 */
export const GESTURE_DEBOUNCE_MS = 300
/** 손 소실 경고 — `[시스템]` 문장의 3초와 같다 (§12.1) */
export const HAND_LOST_WARN_S = 3.0
/** 손 소실 점프스케어 — 경고 뒤 복구 창 2초 (§12.1) */
export const HAND_LOST_SCARE_S = 5.0
/** 손 소실 중 거울 속 손이 손톱으로 유리를 긁기 시작(5초 점프스케어 직전) (§11.1 공격 ①·§12.1) — (제안) §19-13 */
export const HAND_LOST_SCRATCH_S = 4.0
/** 귀신 질문 응답 제한 (§7.2) */
export const QUESTION_TIMEOUT_S = 10.0
/** 1단계 판 수 (§6) */
export const STAGE1_ROUNDS = 3
/** §12.5: 입력 창 안에서 같은 수를 유지해 확정하는 시간 */
export const CHOICE_HOLD_S = 3.0
/** 탑승 뒤 혼자 움직이기까지, 층 버튼이 눌리는 시간 (§4.1) — (제안) §19-11 */
export const PANEL_WINDOW_S = 5.0
/** 검지 끝이 버튼에 머물러야 눌리는 시간 (§4.1) — (제안) §19-11 */
export const PANEL_PRESS_HOLD_MS = 500
/** 1단계 판이 열린 뒤 확정 모양 없이 이만큼 지나면 거울 속 손이 유리를 쾅 친다(경고, 벌 없음) (§6) */
export const STAGE1_STALL_WARN_S = 5.0
/** 1단계 선택 마감 (§6) */
export const STAGE1_STALL_LOSE_S = 10.0
/** 2단계 모든 판에 같은 마감 (§7) */
export const STAGE2_DEADLINE_S = 5
/** 손가락 묶기 주머니 시간: 아래 가장자리로 빠진 손이 이만큼 뒤에 돌아오면 묶인 손 (§8) — (제안) §19-2 */
export const BIND_HIDE_S = 2.5
/** 11번 버티는 시간, 2단계 대답 0/1/2회 (§9.3) */
export const HOLD_TIME_BY_ANSWERS_S = [20, 35, 50] as const
/** 11번 이 시간 미만 이탈은 무시 (§9.3) */
export const HOLD_DROP_IGNORE_MS = 500
/** 11번 장면 전환 직후 그레이스 (§9.3) */
export const HOLD_TRANSITION_GRACE_S = 1.0
/** 11번 손끝이 버튼 밖에 있는 상태가 이만큼 이어질 때마다 거울 속 손들이 유리를 치고 유효 이탈 1회 추가 (§9.3) */
export const HOLD_AWAY_BANG_S = 5.0
/** 11번 유효 이탈 허용 횟수 — 이 횟수가 되면 99번 (§9.3) */
export const HOLD_FAIL_LIMIT = 3
/** 손 인식 갱신 빈도(GPU를 3D와 나눠 쓴다). 입력 층이 쓴다 (§18) */
export const HAND_TRACKING_HZ = 30
/** 캘리브레이션 한 번의 시도 시간 (§12.4) — (제안) §19-11. 입력 층(캘리브레이션 화면)이 쓴다 */
export const CALIB_TRY_S = 4.0
/** 캘리브레이션 중 손 놓침 안내 기준: 창 길이와 놓친 비율 (§12.4) — (제안) §19-11 */
export const CALIB_LOST_WARN = { windowS: 1.0, ratio: 0.2 } as const

// --- 귀신 손 모션 (§11.1). 화면이 쓴다 — (제안) §19-13 ---
/** 거울 속 손이 따라 하는 기본 지연 */
export const GHOST_FOLLOW_DELAY_S = 0.1
/** 패 하나(1단계 패 + 2단계 패)마다 더 늦어지는 양 */
export const GHOST_DELAY_PER_LOSS_S = 0.03
/** 이보다 작은 손가락 각도 변화(도)는 따라 하지 않는다 */
export const GHOST_TREMOR_IGNORE_DEG = 3
/** 첫 패 뒤 약지가 늦게 따라오는 시간 */
export const GHOST_RING_LAG_S = 0.25
/** 유리 손자국이 사라지는 시간 */
export const PALM_PRINT_FADE_S = 2.0

/** 1단계 층: 시작 층과 판마다 오르는 층 (§6) — (제안) §19-11 */
export const STAGE1_FLOORS = [1, 5, 9, 12] as const

/** 두 대결의 활성 시계 (ms). */
export const DUEL_TIMING = {
  round: { 1: { prepare: STAGE1_STALL_LOSE_S * 1000, grip: 5_200 }, 2: { prepare: STAGE2_DEADLINE_S * 1000, grip: 4_700 } },
  fist: 400,
  stable: GESTURE_DEBOUNCE_MS,
  answerWindow: 500,
  answerStable: 150,
  firstGuide: 700,
  firstBeats: [1_400, 2_100, 2_800],
  repeatBeats: [700, 1_400, 2_100],
  warn: HAND_LOST_WARN_S * 1000,
  scratch: HAND_LOST_SCRATCH_S * 1000,
  lost: HAND_LOST_SCARE_S * 1000,
} as const
