// 보는 맛을 조정하는 값 (YEO-2702 스파이크). 치수는 dimensions.ts.

/** PRD §10 문 단계 0~4. 거울 속 문에만 쓴다. 실제 방의 문은 늘 0. */
export const DOOR_STAGES = [
  // 0 닫힘
  { gap: 0, red: 0, floorRed: 0, jitter: 0 },
  // 1 실금. 붉은 선 한 줄
  { gap: 0.006, red: 0.6, floorRed: 0, jitter: 0 },
  // 2 손 하나 들어갈 틈
  { gap: 0.13, red: 1.0, floorRed: 0.35, jitter: 0.004 },
  // 3 어깨 너비. 붉은 빛이 바닥에 깔린다
  { gap: 0.46, red: 1.0, floorRed: 1.0, jitter: 0.006 },
  // 4 다 열림 (13번 진입)
  { gap: 0.9, red: 1.0, floorRed: 1.4, jitter: 0 },
] as const

export type DoorStage = 0 | 1 | 2 | 3 | 4

/** 문이 다음 단계로 억지로 벌어지는 시간(초) */
export const DOOR_MOVE_S = 1.6

/** 거울 속 방 사본 수(칸). 0이면 유리 너머가 검다. 키 [ ]로 바꾼다 */
export const MIRROR_COPIES_DEFAULT = 3
export const MIRROR_COPIES_MAX = 6

/**
 * 거울면을 지날 때마다 남는 빛의 비율. 칸 k는 GLASS_TRANSMIT_FIRST × GLASS_TRANSMIT^(k-1)만큼 보인다.
 * 거울 표면마다 어두운 반투명 판을 하나씩 겹쳐 곱해지게 한다(실제 거울의 반사 손실과 같은 원리).
 */
export const GLASS_TRANSMIT_FIRST = 0.72
export const GLASS_TRANSMIT = 0.6
/** 유리 판 색(살짝 푸른 녹색, 거울 유리 가장자리 색) */
export const GLASS_TINT = '#0b1612'

/** 거리 안개(검정). 먼 칸을 한 번 더 어둡게 */
export const FOG_NEAR = 3.0
export const FOG_FAR = 11.0

/** 천장 조명 */
export const CEILING_LIGHT = {
  color: '#ffe9c8',
  intensity: 2.2,
  /** 이 거리 너머는 비추지 않는다(옆 칸으로 새는 빛을 줄임) */
  distance: 2.7,
  ambient: 0.12,
} as const

/** 광량 깜박임(PRD §14 톤). 결정적: 같은 시각 → 같은 밝기 */
export const FLICKER = {
  /** 평소 흔들림 폭 */
  wobble: 0.06,
  /** 몇 초마다 한 번 크게 꺼졌다 켜지는지 */
  dipEveryS: 7.3,
  dipLenS: 0.18,
  dipDepth: 0.75,
} as const

/** 문 틈 너머 붉은 빛 */
export const RED = {
  color: '#ff1a0a',
  /** 승강로 깊은 곳 세로 빛줄기 밝기(블룸이 잡도록 1 넘게) */
  slitIntensity: 6.0,
  slitWidth: 0.07,
  /** 1단계 실금 선: 문짝 바로 뒤. 틈이 crackFadeFrom을 넘으면 crackFadeLen 동안 사라진다 */
  crackIntensity: 4.0,
  crackLineWidth: 0.004,
  crackFadeFrom: 0.02,
  crackFadeLen: 0.1,
  /** 바닥에 깔리는 빛(가산 블렌딩) 최대 불투명도 */
  floorAlpha: 0.85,
  floorLength: 1.3,
  /** 문 틈에서 방 안으로 새는 점광 세기(바닥 가까이, 1m에서 끊김) */
  leakLight: 1.6,
} as const

/** 손 자리표시 */
export const HAND = {
  holoColor: '#3fe0ff',
  ghostColor: '#d9d2c8',
  /** 거울 속 손이 내 손을 따라오는 지연(초). PRD §11: 0.1초 안쪽은 섬뜩함 */
  ghostLagS: 0.09,
} as const

/** 후처리(postprocessing). 블룸은 붉은 빛줄기를 번지게 하는 데만 쓴다 */
export const POST = {
  bloomThreshold: 1.0,
  bloomIntensity: 0.9,
  grain: 0.11,
  vignetteDarkness: 0.62,
  vignetteOffset: 0.32,
} as const
