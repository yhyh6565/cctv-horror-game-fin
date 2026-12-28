# 외부 코드·에셋 라이선스

3d-scene 규칙 12: 외부 코드·에셋은 출처와 라이선스를 하나씩 적고, 패키지에 딸려 온 파일도 따로 확인한다. 확인일은 각 줄에.

| 이름 | 버전 | 쓰는 곳 | 라이선스 | 출처 | 딸려 온 파일 | 확인 |
|---|---|---|---|---|---|---|
| three | 0.187.0 | 3D 엔진과 사각 면광원 (`spikes/mirror`, `src/spikes/hand`, `src/components/space`) | MIT | https://github.com/mrdoob/three.js (npm `license` 필드, `node_modules/three/LICENSE`) | 엘리베이터 형광등은 공식 `RectAreaLightUniformsLib`를 사용한다. 내장 LTC 데이터 고지는 아래에 있다. | 2026-12-20 |
| RectAreaLight LTC 데이터 | three 0.187.0에 포함 | 형광등 면광원 브러시 금속 반사 | 원 프로젝트 재배포 조건 | [Heitz 외, *Real-Time Polygonal-Light Shading with Linearly Transformed Cosines*](https://eheitzresearch.wordpress.com/415-2/), [원본 LICENSE](https://github.com/selfshadow/ltc_code/blob/master/LICENSE) | 내장 lookup table. [배포용 라이선스 사본](public/licenses/three-rect-area-ltc.txt) | 2026-12-20 |
| @react-three/fiber | 9.8.2 | React용 three (`spikes/mirror`, `src/spikes/hand`) | MIT | https://github.com/pmndrs/react-three-fiber (npm `license` 필드) | 없음 | 2026-12-18 |
| @react-three/drei | 10.7.9 | GLB 불러오기·유리 투과·Environment/Lightformer (`src/spikes/hand`) | MIT | https://github.com/pmndrs/drei (npm `license` 필드, `node_modules/@react-three/drei/LICENSE`) | 환경맵 preset(외부 HDR 내려받기)은 쓰지 않는다. Lightformer는 코드로 만든 판 | 2026-12-18 |
| @mediapipe/hands | 0.4.1675469240 | 웹캠 손 21점 인식 (`src/spikes/hand`) | Apache-2.0 | https://github.com/google/mediapipe (npm `license` 필드) | 패키지 안 모델 `hand_landmark_*.tflite`·wasm — 같은 패키지 라이선스로 받는다 | 2026-12-18 |
| @mediapipe/tasks-vision | 0.10.17 (drei가 받음) | `?engine=gesture` Gesture Recognizer (`src/spikes/hand`) | Apache-2.0 | npm `license` 필드. wasm은 jsDelivr, 모델 `gesture_recognizer.task`는 storage.googleapis.com에서 실행 중에 받는다 | 모델 파일 라이선스는 공식 model card 미확인(추정 Apache-2.0) — 본 게임에 쓰기 전에 확인 | 2026-12-18 |
| 손 기준 그림 2장 | 2026-12-18 | 귀신 손 피부·절단면 톤 참고용(`docs/research/hand-spike-2026-12-18/reference/`), 게임에 싣지 않음. GPT Image 2 text2image, OpenArt 무료 요금제 워터마크 | OpenArt 약관: 무료 요금제 생성물은 비상업 게시만, 워터마크 제거·가림 금지 | https://openart.ai/terms 4.1·4.5 (gen-image 스킬 기준, 2026-07-30 확인) | 없음 | 2026-12-18 |
| 기준 그림 4장(승인 2장 + 대체된 2장) | 2026-12-18 | 3D 아트 참고용(`spikes/mirror/reference/`), 게임에 싣지 않음 | OpenArt 약관: 무료 요금제 생성물은 비상업 게시만, 워터마크 제거·가림 금지 | https://openart.ai/terms 4.1·4.5 (gen-image 스킬 기준, 2026-07-30 확인) | 없음 | 2026-12-18 |
| TextureCan Skin 0001 "Human Face Skin Texture" | 2K Maps(`skin_0001_2k_WJhhCE.zip`, sha256 `54abeaf6ccc3b63bf7dacab8ba86c020e27146ebfe2b3602aae1fe34d3280a72`) | 귀신 손 피부 결(`public/textures/ghost-skin-detail.png`: 높이·거칠기·AO를 1024²로 줄여 한 장에 묶음, `tools/blender/pack_skin_texture.py`) | CC0 1.0 | 자산 https://texturecan.com/details/574/ · 라이선스 https://www.texturecan.com/terms/ ("All the PBR textures … are under the Creative Commons CC0 1.0", 결과물과 함께 재배포 허용) | zip 안 색·노멀·subsurface·preview 맵은 쓰지 않는다 | 2026-12-18 |
| postprocessing | 6.39.6 | 블룸·그레인·비네트·톤 매핑 (`spikes/mirror`) | Zlib | https://github.com/pmndrs/postprocessing (`node_modules/postprocessing/LICENSE.md`) | 이미지 파일 없음(`build/`만) | 2026-12-18 |

거울 스파이크의 그레이박스는 코드로 만든 기본 도형뿐이고 외부 에셋이 없다. 바닥의 붉은 빛 무늬는 실행 중에 캔버스로 그린다.

## 엘리베이터 아트 시안 — `public/textures/elevator/`

아래 파일은 공식 1K JPG를 WebP 품질 85로 변환한 것이다. 2026-12-20에 [ambientCG](https://docs.ambientcg.com/license/)와 [Poly Haven](https://polyhaven.com/license)의 CC0 1.0 표시를 확인했다. 장면은 이 로컬 파일로 렌더링한다.

| 원본 | 사용 채널 | 변환 파일 |
|---|---|---|
| [Metal009](https://ambientcg.com/view?id=Metal009) | Color, NormalGL, Roughness | `metal009-{color,normal,rough}.webp` |
| [Concrete034](https://ambientcg.com/view?id=Concrete034) | Color, NormalGL | `concrete034-{color,normal}.webp` |
| [Concrete046](https://ambientcg.com/view?id=Concrete046) | Color, NormalGL | `concrete046-{color,normal}.webp` |
| [Rubber Tiles](https://polyhaven.com/a/rubber_tiles), Amal Kumar | Diffuse, nor_gl, Rough | `rubber-tiles-{color,normal,rough}.webp` |
| [Fingerprints002](https://ambientcg.com/view?id=Fingerprints002) | `Fingerprints002_1K-JPG_Opacity.jpg` | `fingerprints002-mask.webp` |

Color와 Diffuse는 sRGB로 읽는다. 노멀·거칠기·불투명도는 색 보정 없이 읽는다. 거울은 Fingerprints002의 회색 Opacity 맵 일부를 가장자리와 손 높이에 배치해 유리의 `alphaMap`을 만든다. 접촉 그림자, 미세 마모, 닦은 자국과 가상 호수판은 코드에서 그린다. 원본 ZIP의 다른 포맷·프리뷰·맵은 제외했다. 기준 그림은 내부 참고, 손 자리 시연은 아래에 기록된 기존 손 GLB를 쓴다.

04B의 `residential/` 재질은 이 프로젝트의 아파트 치수에 맞춰 제작했다. 강판·부식·계단 방화문의 금속 입자에는 위 Metal009 색상 맵을, 복도·계단의 콘크리트 입자에는 Concrete034 색상 맵을 가공해 사용했다. 두 원본은 CC0 1.0이다. `stair-landing.webp`의 계단 표지, 망입유리와 방화문 표찰은 이 작업에서 그렸다.

## 귀신 손 모델 — `public/models/ghost-hand.glb`

라이선스 사본과 NOTICE는 배포본에 함께 실리도록 `public/licenses/`에 둔다.

```

원본    Momentum Human Rig (MHR) v1.2.2, Meta Platforms, Inc.
        https://github.com/facebookresearch/MHR
        릴리스: https://github.com/facebookresearch/MHR/releases/tag/v1.2.2
        파일: assets.zip 안의 assets/lod0.fbx
라이선스 Apache License 2.0 — 사본 public/licenses/MHR-Apache-2.0.txt
        (릴리스 assets.zip 안의 assets/LICENSE.txt 그대로,
         sha256 cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30)
저작권  Copyright (c) Meta Platforms, Inc. and affiliates.
NOTICE  public/licenses/MHR-NOTICE.txt
        (MHR 저장소에는 NOTICE 파일이 없어 출처·수정 표시를 우리가 적었다)

출처 확인
  원본 lod0.fbx sha256 = f741aff3c3d00f45faececc17e9fb25ea13dd7fce32cb869326a78b48a2e9320
  이 값은 같은 릴리스의 매니페스트 mhr-assets-v1.json("source_sha256"."lod0.fbx") 값과 같다(2026-12-18 확인).
  tools/blender/ghost_hand.py가 만들 때마다 이 대조를 하고, 다르면 멈춘다.

수정 표시 (Apache 2.0 §4(b))
  ghost-hand.glb는 원본을 다음과 같이 바꾼 파생물이다. 만든 스크립트: tools/blender/ghost_hand.py
  - 모양 키(체형·표정)를 지워 기본 체형만 남겼다
  - 몸에서 오른손만 떼어 냈다: 손목 관절에서 팔 쪽 6 cm 평면으로 자르고 잘린 면을 막았다
  - 손목·손가락 23뼈만 남기고, 나머지 뼈의 가중치는 손목 뼈로 합쳤다
  - 손목을 원점에, 손가락을 위로 돌려 놓았다
  - 손톱 색(정점 색)과 재질 2개를 새로 넣었다(웹에서는 피부 결 텍스처·셰이더 재질로 바꿔 그린다)

쓰지 않는 것
  Humanoit(https://github.com/azakhary/humanoit)의 MetaHuman 경로 손과 손 데모의 hands.bin은
  쓰지 않는다(PRD §11).
```
