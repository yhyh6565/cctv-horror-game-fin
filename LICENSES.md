# 외부 코드·에셋 라이선스

3d-scene 규칙 12: 외부 코드·에셋은 출처와 라이선스를 하나씩 적고, 패키지에 딸려 온 파일도 따로 확인한다. 확인일은 각 줄에.

| 이름 | 버전 | 쓰는 곳 | 라이선스 | 출처 | 딸려 온 파일 | 확인 |
|---|---|---|---|---|---|---|
| three | 0.187.0 | 3D 엔진 (`spikes/mirror`) | MIT | https://github.com/mrdoob/three.js (npm `license` 필드, `node_modules/three/LICENSE`) | `examples/` 아래 텍스처·모델은 가져오지 않는다. 코어(`three`)만 import | 2026-12-18 |
| @react-three/fiber | 9.8.2 | React용 three (`spikes/mirror`) | MIT | https://github.com/pmndrs/react-three-fiber (npm `license` 필드) | 없음 | 2026-12-18 |
| 기준 그림 4장(승인 2장 + 대체된 2장) | 2026-12-18 | 3D 아트 참고용(`spikes/mirror/reference/`), 게임에 싣지 않음 | OpenArt 약관: 무료 요금제 생성물은 비상업 게시만, 워터마크 제거·가림 금지 | https://openart.ai/terms 4.1·4.5 (gen-image 스킬 기준, 2026-07-30 확인) | 없음 | 2026-12-18 |
| postprocessing | 6.39.6 | 블룸·그레인·비네트·톤 매핑 (`spikes/mirror`) | Zlib | https://github.com/pmndrs/postprocessing (`node_modules/postprocessing/LICENSE.md`) | 이미지 파일 없음(`build/`만) | 2026-12-18 |

거울 스파이크의 그레이박스는 코드로 만든 기본 도형뿐이고 외부 에셋이 없다. 바닥의 붉은 빛 무늬는 실행 중에 캔버스로 그린다.
