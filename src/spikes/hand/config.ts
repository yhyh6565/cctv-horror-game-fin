// 손 스파이크 조정값 (YEO-2701). PRD §15 값은 이름을 그대로 쓴다. 시험 코드라 앱 설정 파일과 따로 둔다.

import type { Gesture } from './landmarks'

/** PRD §15 — 손 인식 갱신 빈도(GPU를 3D와 나눠 쓴다) */
export { HAND_TRACKING_HZ, GESTURE_DEBOUNCE_MS } from '../../game/config'
/** PRD §15 — 손 모양 이벤트 디바운스(최소 300ms, 프로젝트 규칙) */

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

/**
 * 엄지 주먹 자세(모델 좌표, 손바닥 = +Z): 마디별 [방향, 손톱이 향하는 쪽].
 * 엄지가 옆으로 남지 않고 검지·중지 가운데 마디 위로 접혀 덮는다. 손가락을 FIST_DEG로 굽혔을 때의 자리에 맞췄다.
 * 엄지 각도(FIST_DEG.thumb)는 '얼마나 접었나'(0=편 엄지, 주먹 각도=다 접음)로만 쓴다.
 */
export const THUMB_FIST_FRAMES: Record<1 | 2 | 3, { dir: [number, number, number]; nail: [number, number, number] }> = {
  1: { dir: [0.06, 0.89, 0.46], nail: [0.75, -0.1, 0.65] },
  2: { dir: [-0.53, 0.56, 0.64], nail: [0.3, -0.25, 0.92] },
  3: { dir: [-0.99, 0.08, -0.08], nail: [0.0, 0.1, 1.0] },
}

/**
 * 귀신 손 모습(PRD §11 '핏기 없는 다듬어진 손', 기준 그림 hand-ref-paper-openart.jpg). ghostSkin.ts가 쓴다.
 * 피부 결은 CC0 텍스처(TextureCan Skin 0001 → public/textures/ghost-skin-detail.png, LICENSES.md)를
 * 쉬는 자세 좌표로 세 방향 투영해 입히고, 색·핏줄·손금·주름·손톱·절단면은 셰이더로 그린다.
 * 색은 화면 색(sRGB). 피부는 핏기 없는 상아빛 회백색, 핏줄은 옅은 청보라.
 */
export const GHOST_LOOK = {
  detailUrl: '/textures/ghost-skin-detail.png', // R 높이 · G 거칠기 · B AO (tools/blender/pack_skin_texture.py)
  detailTileM: 0.06, // 텍스처 한 장이 덮는 피부 너비(미터). 칸 하나 ≈ 1.5mm(손등 잔주름 크기)
  detailDepth: 0.00018, // 피부 결 높이(미터). 경사 ≈ 높이 ÷ 결 간격
  detailRoughVar: 0.12, // 결에 따라 거칠기가 흔들리는 폭
  cavity: 0.3, // 결 골(AO)이 어두워지는 정도
  skin: '#d6d2c6',
  mottle: '#a9a79c', // 얼룩(피부 밑 색 고르지 않음)
  mottleAmount: 0.3,
  mottleWarm: '#c9c0b5', // 큰 얼룩(몇 cm 단위)의 따뜻한 쪽 — 핏기는 없이 상아빛이 짙어지는 정도
  mottleWarmAmount: 0.3,
  sssColor: '#dcc6b6', // 빛이 그늘 쪽으로 감겨 들 때의 색(피부 밑 산란 흉내). 따뜻할수록 밀랍·살 같다
  sssWrap: 0.55, // 빛이 그늘 쪽으로 감겨 드는 폭(0이면 없음, 1이면 반대편까지)
  sssAmount: 1.0,
  shadowTint: '#f4ebe2', // 주변광(그늘)을 곱하는 색: 그늘을 살짝 따뜻하게
  tip: '#5f5b55', // 손끝·팔 쪽 잿빛(기준 그림의 어두운 손끝)
  tipAmount: 0.9,
  palmCenter: [-0.004, 0.065], // 잿빛이 시작되는 기준점(쉬는 자세 XY, 미터)
  tipFrom: 0.03, // 손바닥 가운데에서 이 거리부터 어두워져
  tipTo: 0.12, // 이 거리(중지 끝 근처)에서 가장 어둡다
  armShade: 0.5, // 팔 토막이 절단면 쪽으로 어두워지는 정도(0~1)
  crease: '#7c766c', // 손금·마디 주름 골 색
  creaseAmount: 0.22,
  vein: '#767c95', // 핏줄 — 잿빛 도는 청보라. 피부 밑에 비치는 정도로 옅게
  veinAmount: 0.28, // 손등 핏줄
  veinWidthM: 0.0022,
  veinRaise: 0.00008, // 핏줄이 솟은 높이(미터)
  armVeinAmount: 0.5, // 손목·팔 토막에서 길게 갈라지는 핏줄(기준 그림, ghostSkin.ts ARM_VEINS)
  skinRoughness: 0.58,
  skinSpecular: 0.4, // 마네킹 광을 빼려고 반사 세기를 낮춘다(기본 1)
  sheen: 0.35, // 피부 잔털 같은 부드러운 가장자리 빛
  wax: 0.03, // 밀랍처럼 그늘이 살짝 들뜨는 정도(바탕색 × 이 값을 스스로 낸다)
  wrinkleDepth: 0.00003, // 마디 주름(줄 간격 1.6mm)
  palmLineDepth: 0.00016, // 손금 홈
  nail: '#c4bcb2', // 핏기 없는 손톱: 피부보다 살짝 어둡고 매끈(광은 clearcoat)
  nailAmount: 0.5, // 손톱 색을 피부 위에 얼마나 덮나(0.75도 붙인 원판처럼 보였다)
  nailRoughness: 0.42, // 손질한 손톱은 피부보다 매끈하다
  nailClearcoat: 0.3, // 다듬은 손톱의 얇은 광
  nailMaskTint: 0.50 / 0.74, // GLB의 손톱 정점 색 = NAIL_RGB/SKIN_RGB (ghost_hand.py)
  cut: '#e2dccf', // 절단면: 피 없이 매끈한 밀랍색(피부보다 한 톤 밝다)
  cutRim: '#b9b2a6', // 단면 가장자리의 피부 한 겹
  cutRoughness: 0.45,
  cutWax: 0.42, // 절단면은 아래를 향해 빛을 덜 받으므로 밀랍 빛을 더 낸다(기준 그림의 밝은 단면)
} as const

/**
 * 거울 유리(Glass.tsx). 유리 너머 손이 살짝 흐리고 푸르스름하게 어두워 '유리 너머'로 읽히게 한다.
 * 색조 방향은 PR #7 거울 스파이크(GLASS_TINT #0b1612, 투과 0.72)와 맞춘다 — 여기는 손만 있어 덜 어둡게.
 */
export const GLASS = {
  tint: '#cdd1cf', // 투과 색(곱). PR #7의 어두운 청록 색조 쪽
  bufferScale: 0.4, // 유리 너머를 화면의 이 배율로 그린다 → 늘어나며 살짝 흐려진다(작을수록 흐림)
  smudges: 140, // 손자국 얼룩 수(작고 길쭉한 문지른 자국)
  smudgeStrength: 0.22, // 얼룩 지도 최대 밝기(0~1)
  reflect: 0.35, // 유리 앞면 비침 세기
  envIntensity: 0.35, // 비칠 빛이 장면 전체(손 피부)에 주는 세기
  haze: '#8f9e9b', // 겉면 얼룩이 받는 빛 색
  hazeOpacity: 0.3, // 얼룩 지도에 곱한다 → 얼룩 자리 불투명도 최대 약 0.07
} as const

/** 확인용 카메라(?view=). front = 게임 시점, oblique = 비스듬히, back = 거울 뒤에서 손등(핏줄·손톱 확인용), cut = 아래에서 손목 절단면 */
export const LOOK_VIEWS = {
  front: { pos: [0, 0, CAMERA_Z], target: [0, 0, 0] },
  // 확대(?zoom) 때 손이 화면 가운데 오도록 게임 시점을 아래로 평행 이동만 한 것
  'front-hand': { pos: [0, -0.06, CAMERA_Z], target: [0, -0.06, 0] },
  oblique: { pos: [0.42, 0.06, 0.6], target: [0, -0.06, -0.1] },
  back: { pos: [0.05, -0.02, -0.62], target: [0, -0.07, -0.1] },
  // 아래 앞에서 올려다본 손목 절단면(기준 그림의 각도). 확대(?zoom)와 함께 쓴다
  cut: { pos: [0.16, -0.42, 0.55], target: [0.015, -0.16, -0.05] },
} as const

/** 홀로그램 색 = 인식된 손 모양(PRD §13 3겹) */
export const GESTURE_COLOR: Record<Gesture, string> = {
  paper: '#5fe3ff',
  rock: '#ffb347',
  scissors: '#ff5fd2',
  none: '#9fb3bf',
}
