// 손 스파이크 조정값 (YEO-2701). PRD §15 값은 이름을 그대로 쓴다. 시험 코드라 앱 설정 파일과 따로 둔다.

import type { Gesture } from './landmarks'

/** PRD §15 — 손 인식 갱신 빈도(GPU를 3D와 나눠 쓴다) */
export const HAND_TRACKING_HZ = 30
/** PRD §15 — 손 모양 이벤트 디바운스(최소 300ms, 프로젝트 규칙) */
export const GESTURE_DEBOUNCE_MS = 300

/**
 * 구 @mediapipe/hands는 입력이 셀카처럼 좌우 반전됐다고 보고 왼손·오른손을 붙인다.
 * 웹캠 원본을 그대로 넣으므로 라벨이 실제 손과 반대다.
 */
export const HANDEDNESS_LABEL_IS_MIRRORED = true

// --- 장면 배치(미터) ---
export const CAMERA_Z = 0.75
export const CAMERA_FOV_DEG = 45
export const GLASS_Z = 0
/**
 * 손 크기 → 유리까지 거리(PRD §11). 웹캠 영상에서 손목→중지 뿌리 길이(영상 높이 대비)가
 * PALM_IMG_NEAR면 손이 유리 가까이(HOLO_NEAR_GAP_M), PALM_IMG_FAR면 멀리(HOLO_FAR_GAP_M).
 * 거울 앞에서 손을 뻗는 자세라 손은 유리 가까이에 둔다 — 멀리 두면 거울 속 손이 너무 작아진다.
 */
export const PALM_IMG_NEAR = 0.34
export const PALM_IMG_FAR = 0.14
export const HOLO_NEAR_GAP_M = 0.03
export const HOLO_FAR_GAP_M = 0.3
/** 손목→중지 뿌리 실제 길이(미터) — 귀신 손 모델에서 잰 값으로 덮어쓴다. 내 손과 귀신 손 크기를 맞춘다 */
export const DEFAULT_PALM_LEN_M = 0.095
/** 위치·깊이 지수 평활(0~1, 클수록 빠르게 따라감) */
export const POSITION_SMOOTHING = 0.45
export const DEPTH_SMOOTHING = 0.2
/** 관절 각도 평활 — 떨림을 거르되 지연은 0.1초 안쪽(PRD §11) */
export const ANGLE_SMOOTHING = 0.5

// --- 관절 각도 ---
/** 편 손에서도 랜드마크 각도는 0이 아니다. 이만큼 빼고 0 아래는 자른다(도) */
export const FLEX_BASELINE_DEG = 8
export const FLEX_MAX_DEG = 110

// --- 손 모양 판정 ---
/**
 * true면 긴 손가락 굽힘 각을 인식기의 실제 3D 좌표(미터)로 잰다(엄지는 늘 영상 좌표).
 * 연희 녹화(2026-12-18)에서는 영상 좌표가 같거나 나았다 — 실제 3D는 엄지·검지 가위 손등 쪽 90%, 영상 좌표 100%.
 * 합성 CG 손에서는 영상 좌표가 손바닥·손등 쪽 주먹을 놓쳤으므로, 다른 손·카메라에서 주먹이 빠지면 켜 본다.
 * 근거: docs/research/hand-spike-2026-12-18/README.md '연희 녹화 측정'.
 */
export const CLASSIFY_ON_WORLD = false
/**
 * 손가락 펴짐: 세 마디 굽힘 합(도)이 이보다 작다.
 * 연희 녹화(2026-12-18, 두 인식기 × 3방향): 편 손가락 p90 ≤ 47, 굽힌 손가락 p10 ≥ 121 — 가운데쯤이라 그대로 둔다.
 */
export const EXTENDED_SUM_DEG = 75
/**
 * 엄지 펴짐(엄지·검지 가위): 엄지 둘째·셋째 마디(MCP·IP) 굽힘 합(도, 영상 좌표)이 이보다 작다.
 * 곧은 엄지는 어느 방향에서 봐도 곧게 비친다 — 예전 기준(엄지 끝↔검지 뿌리 길이)은 비스듬히 보면 짧아져 빠졌다.
 * 연희 녹화: 엄지·검지 가위의 엄지 p90 ≤ 11, 주먹·검지중지 가위 속 굽힌 엄지 p10 ≥ 8~15(대부분 30 이상).
 * 곧은 엄지 상한의 두 배쯤이고 '곧다'는 뜻에 맞는 25로 둔다(녹화 값에 맞춘 경계가 아니다).
 */
export const THUMB_STRAIGHT_DEG = 25

// --- 웹캠 인식기 ---
/**
 * 기본 'hands' = 구 @mediapipe/hands(점 21개). 합성 손 점검에서 손등 쪽 주먹도 잡았다.
 * 'gesture' = MediaPipe 공식 Gesture Recognizer(점 21개 + 기본 손 모양 Closed_Fist·Open_Palm·Victory 등). ?engine=gesture로 고른다.
 * tasks-vision은 drei가 이미 0.10.17로 받는다 — 같은 판을 쓴다.
 */
export const TASKS_VISION_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm'
export const GESTURE_RECOGNIZER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task'
/** 두 인식기 같은 문턱(구 Hands 값 그대로) */
export const MIN_DETECTION_CONFIDENCE = 0.7
export const MIN_TRACKING_CONFIDENCE = 0.5

// --- 녹화(R로 시작·끝, Space로 다음 자세) ---
/** 다음 자세로 넘긴 뒤 손을 바꾸는 시간 — 평가에서 뺀다 */
export const RECORD_SETTLE_MS = 700

// --- 귀신 손 연출(PRD §5) ---
/** 바위: 귀신 손이 혼자 펴지는 시간 */
export const GHOST_OPEN_MS = 380
/** 가위: 두 손가락이 반쯤 펴진 채 떨리는 시간 */
export const GHOST_SCISSORS_TREMBLE_MS = 650
/** 가위: 떨린 뒤 주먹으로 말리는 시간 */
export const GHOST_SCISSORS_CURL_MS = 420
/** 가위: 떨리는 두 손가락이 펴지다 마는 정도(주먹 대비 비율, 0=편 손, 1=주먹) */
export const GHOST_SCISSORS_STUCK = 0.45
export const GHOST_TREMBLE_DEG = 9
export const GHOST_TREMBLE_HZ = 17
/** 대기 중 가위: 귀신 손이 멈칫한 채 미세하게 떨리는 정도 */
export const GHOST_HESITATE_TREMBLE_DEG = 3

/** 주먹 각도(도): 손가락별 (마디1, 마디2, 마디3) */
export const FIST_DEG = {
  thumb: [25, 35, 45],
  index: [85, 100, 60],
  middle: [85, 100, 60],
  ring: [85, 100, 60],
  pinky: [85, 100, 60],
} as const

/** 홀로그램 색 = 인식된 손 모양(PRD §13 3겹) */
export const GESTURE_COLOR: Record<Gesture, string> = {
  paper: '#5fe3ff',
  rock: '#ffb347',
  scissors: '#ff5fd2',
  none: '#9fb3bf',
}
