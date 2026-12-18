# 손 스파이크 기록 (YEO-2701, 2026-12-18)

연희가 "이 손이면 간다/멈춘다"를 정할 때 보는 자료다. 결정·값은 `docs/PRD.md` §11·§19가 정본이고, 여기에는 증거만 둔다.

## 귀신 손 모델

- 원본: Meta MHR v1.2.2 릴리스 `assets.zip`의 `assets/lod0.fbx`. sha256 `f741aff3…e9320`이 릴리스 매니페스트 `mhr-assets-v1.json` 값과 같다(측정: `shasum -a 256`, 매니페스트 대조). 라이선스·수정 표시는 repo 루트 `LICENSES`.
- 만들기: `tools/blender/ghost_hand.py`(Blender 5.2.3). 같은 원본으로 두 번 만들면 GLB가 바이트까지 같다(측정: `cmp`).
- 결과: 정점 10,193 · 면 20,117 · 뼈 23(손목+손가락) · 길이 21.5 cm(팔 쪽 3.5 cm 포함) · 엄지 벌린 너비 14.9 cm · GLB 773 KB(측정: 스크립트 DIM 줄).

### lod0 대 lod1 (같은 카메라)

`blender-lod0-vs-lod1.jpg`(편 손·주먹·가위), `blender-lod0-vs-lod1-close.jpg`(가까이: 주먹 마디·가위 손가락·손톱). 왼쪽 lod0, 오른쪽 lod1. lod1(정점 2,607)은 손끝 윤곽과 손톱 테두리가 각지고, lod0은 가까이서도 매끈하다 → lod0을 쓴다. 두 LOD 모두 굽힘에서 찢어짐·손가락 붙음은 보이지 않았다(눈 확인, 주먹 마디 근접 렌더).

### 굽힘·마감

- `blender-bend-open-fist-scissors.jpg`: 편 손 · 주먹 · 가위 · 손등 쪽 주먹.
- `blender-nails-cut-fist.jpg`: 손톱(정점 색 타원) · 손목 절단면(평평한 마감, 아래를 향해 어둡다) · 주먹 마디.
- 엄지는 주먹에서 손바닥을 덮지 않고 옆으로 남는다. 엄지 굽힘 축을 손가락과 같은 규칙으로 잡았기 때문이다(남은 문제).

## 웹 스파이크 캡처

`spike-hand.html`, 가짜 손 입력(손바닥을 웹캠 쪽으로 향한 오른손), 화면 배율 2 · 1920×1080. 캡처 스크립트: `capture.mjs`(Playwright 1.66, 창 모드 Chromium, `--use-angle=metal`).

| 파일 | 장면 | 보이는 것 |
|---|---|---|
| `1-round-paper-mirror.jpg` | 판 · 보 | 귀신 손이 그대로 따라 한다(비김) |
| `2a-round-rock-opening.jpg`, `2b-round-rock-opened.jpg` | 판 · 바위 | 내 손은 주먹, 귀신 손은 혼자 펴진다(패) |
| `3a-round-scissors-trembling.jpg`, `3b-round-scissors-fist.jpg` | 판 · 가위 | 귀신 손 검지·중지가 반쯤 펴진 채 떨리다 주먹으로 말린다(패) |
| `4a-idle-paper-following.jpg` → `4b-idle-scissors-hesitate.jpg` → `4c-idle-paper-resumes.jpg` | 대기 | 가위를 하면 귀신 손만 그 자리에 멈춘다. 내 손은 계속 움직인다. 보로 돌아오면 다시 따라온다 |
| `ghost-closeups.jpg` | 위 1·2b·3a·3b 귀신 손 확대 | |

## 성능

- 조건: 화면 배율 2, 1920×1080(캔버스 3840×2160), Apple M5 Pro(ANGLE Metal), 창 모드 Chromium. 판 모드에서 가짜 손이 움직이며 1.5초마다 손 모양을 바꾼다. 3초 예열 뒤 10초.
- 결과: 최소 119 · 평균 120 fps(화면 주사율 120 Hz 상한에 붙음). 손 입력 갱신 30~31 Hz(측정: `capture.mjs` FPS 줄).
- 빠진 것: 가짜 입력이라 MediaPipe 손 인식 부하가 들어 있지 않다. 웹캠 실측은 연희 로컬 확인 때 화면 왼쪽 위 숫자로 본다.

## 콘솔

캡처 중 오류 없음. 경고 1건: `THREE.Clock` 사용 중단 예고(R3F 내부, 동작 영향 없음).
