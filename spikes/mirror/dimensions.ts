// 엘리베이터 치수 도면 (YEO-2702 거울 스파이크). 단위 m, y 위, 3d-scene 규칙 6: 치수는 이 파일 하나.
// 규격은 13인승(적재 900kg) 승객용 엘리베이터(결정 2026-12-18, 아이템 370). 출처 표시 없는 값은 (제안).
// 출처(2차): 국가기술표준원 승강기검사기준은 카 내부·도어 치수를 KS B 6830에 따르라고 한다. KS 원문은 유료라 못 읽었고,
//   숫자는 KS를 따르는 제조사 표준 규격표에서 가져왔다 — 동양엘리베이터 Planning Guide 13인승 행(카 1600×1350,
//   출입구 900 중앙개폐, Car 내부 높이 2300) http://www.dongyangel.co.kr/elevator-06/ , TK엘리베이터 KS2018
//   Planning Guide(13인승 출입문 900W×2100H) https://www.tkelevator.com/media/cn/korea/kr_planningguide_ks2018.pdf
//   (2026-12-18 확인)
//
//   위에서 본 평면 (x → 오른쪽, z ↓ 뒤쪽)
//
//          z = -D/2  앞벽 (문 2짝, 가운데 열림)
//        ┌──────────[  DOOR  ]──────────┐
//  왼쪽  ║                              ║  오른쪽
//  거울  ║     ✋(손 자리)        👁    ║  거울
//  x=-W/2║                              ║  x=+W/2
//        └──────────────────────────────┘
//          z = +D/2  뒷벽 (손잡이)
//
//  양쪽 거울 너머에 뒤집은 방 사본이 칸마다 W씩 이어진다. 왼쪽 기본 3칸(MIRROR_COPIES는 tuning.ts), 오른쪽은 주소 right=.

export const ROOM = {
  /** 거울↔거울 사이(x) = 카 내부 폭 (결정 2026-12-18, 출처: 동양엘리베이터 13인승 1600) */
  W: 1.6,
  /** 문 벽↔뒷벽(z) = 카 내부 깊이 (결정 2026-12-18, 출처: 동양엘리베이터 13인승 1350) */
  D: 1.35,
  /** 바닥↔천장 (결정 2026-12-18, 출처: 동양엘리베이터 Car 내부 높이 2300) */
  H: 2.3,
} as const

export const DOOR = {
  /** 문 열림 폭(두 짝 합, 가운데 열림) (결정 2026-12-18, 출처: 동양 13인승 출입구 900·TK 900W) */
  width: 0.9,
  /** (결정 2026-12-18, 출처: TK 13인승 2100H) */
  height: 2.1,
  /** 문짝 두께와 앞벽 안쪽 면에서 떨어진 거리 */
  panelThickness: 0.035,
  panelInset: 0.03,
  /** 문 뒤 검은 공간(승강로) 깊이 */
  voidDepth: 3.0,
} as const

/**
 * 옆벽 거울(유리) 판. 양쪽 옆벽이 같다(원작: 오른쪽·왼쪽에 나란히 붙은 손자국 난 거울).
 * 손잡이 위만 거울이고 손잡이 아래는 스테인리스 벽판 (결정 2026-12-18). 앞뒤 끝 10cm는 벽.
 */
export const MIRROR = {
  zMin: -0.575,
  zMax: 0.575,
  /** 손잡이(0.9) 바로 위 (결정 2026-12-18, 약 0.95) */
  yMin: 0.95,
  /** (결정 2026-12-18, 약 2.1) */
  yMax: 2.1,
} as const

/** 손잡이: 옆벽 거울 아래 끝과 뒷벽. */
export const RAIL = {
  /** (결정 2026-12-18) */
  y: 0.9,
  offset: 0.05,
  radius: 0.018,
} as const

/** 플레이어 눈과 손 자리. 1인칭으로 왼쪽 거울을 본다(PRD §2-1). (제안) */
export const PLAYER = {
  eye: [0.45, 1.6, 0.3] as const,
  /** 시선이 닿는 점: 왼쪽 유리 위, 문 쪽으로 조금 돌려 거울 속 문이 비스듬히 보이게(PRD §14) */
  lookAt: [-0.8, 1.35, 0.02] as const,
  fovDeg: 55,
  /** 손 자리표시 상자 기본 위치(실제 방 좌표) — 유리 앞 35cm */
  hand: [-0.45, 1.3, 0.0] as const,
  /** 손바닥 크기 어림: 폭·높이·두께 */
  handSize: [0.03, 0.19, 0.09] as const,
  /** 마우스로 손을 움직이는 범위(±) */
  handRangeY: 0.35,
  handRangeZ: 0.45,
} as const

/** 기준 그림용 시점: 뒷벽 앞에서 문 쪽 — 문·버튼판·표시등과 양쪽 거울이 다 보이는 내부 정면 (제안) */
export const FRONT_VIEW = {
  eye: [0, 1.5, 0.62] as const,
  lookAt: [0, 1.2, -0.68] as const,
  fovDeg: 90,
} as const

/** 기준 그림용 시점: 복도 끝에서 엘리베이터 문 정면 (제안) */
export const CORRIDOR_VIEW = {
  eye: [0.1, 1.6, -4.6] as const,
  lookAt: [0, 1.2, -0.7] as const,
  fovDeg: 50,
} as const

/** 문 옆 벽의 층 버튼판 (PRD §4.1). 버튼에 붉은 불 (결정 2026-12-18). 크기·높이는 (제안) */
export const PANEL = {
  x: 0.63,
  y: 1.15,
  w: 0.14,
  h: 0.4,
  /** 버튼 줄·칸 */
  rows: 6,
  cols: 2,
  buttonSize: 0.03,
} as const

/** 표시 숫자 순서와 좌표를 렌더링·웹캠 맞닿음 판정에서 공유한다. */
export const FLOOR_BUTTONS = Array.from({ length: PANEL.rows * PANEL.cols }, (_, i) => ({
  floor: PANEL.rows * PANEL.cols - i,
  x: PANEL.x + (i % PANEL.cols - (PANEL.cols - 1) / 2) * PANEL.w * 0.45,
  y: PANEL.y + PANEL.h / 2 - PANEL.h * (Math.floor(i / PANEL.cols) + 1) / (PANEL.rows + 1),
  z: -ROOM.D / 2 + 0.022,
}))

/** 문 위 층수 표시등 — 13번에서 `1930819F`가 뜨는 곳 (결정 2026-12-18). 크기는 (제안) */
export const FLOOR_INDICATOR = {
  y: 2.2,
  w: 0.3,
  h: 0.08,
} as const

/** 엘리베이터 밖 복도(기준 그림용 시점, view=corridor). 복도식 아파트의 그늘진 복도 끝. 전부 (제안) */
export const CORRIDOR = {
  length: 9,
  width: 1.6,
  height: 2.4,
  /** 난간 쪽(+x) 낮은 벽 높이 — 그 위는 바깥으로 트여 있다 */
  railHeight: 1.1,
  /** 세대 문(−x 벽) 간격 */
  unitDoorEvery: 2.6,
  callButton: [0.62, 1.1] as const,
} as const
