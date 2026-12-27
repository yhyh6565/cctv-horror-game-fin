# mirror-vn — HANDOFF

Last session: 2026-12-27 | Status: **active — [04A 장면별 정보 구성](docs/player-journey.md#hud-flow) 정리, 기존 로컬 HUD는 비교용, 로딩 설명서와 예외 안내 분리, 거울 가림 기준은 설계에 반영** | Branch: main (문서)

## Where we left off

Orca #401에서 첫 실행부터 여섯 엔딩·크레딧·재시도까지 [플레이 설계](docs/player-journey.md)를 [PRD](docs/PRD.md)에 연결했다. [구현 인계](docs/implementation-guide.md)에 코드 경계와 회귀 검증을 정리했다. 04A의 확정 조작과 판정은 로컬 본편에 들어갔다. 04C 조명 시안은 승인받았고 본편 연동은 남았다. [04B 대표 장면 제작 기준](docs/implementation-guide.md#art-method)과 [HUD·공간 확인 기준](docs/implementation-guide.md#hud-art-review)을 따른다. 실제 손과 소리를 켠 정상 속도 검증이 남았다.

손·거울 실험은 main 반영(PR #7·#8). YEO-2711 외형은 승인된 CC0 피부와 손목 6cm를 기준으로 하며, 근접 디테일은 YEO-2712에서 확인한다([PRD §11](docs/PRD.md#11-손)).

## What's next

Linear [YEO-2700](https://linear.app/yeonhee-do/issue/YEO-2700)의 담당 티켓과 선행 관계를 따른다. 04A 작업본과 04C 증분을 가져올 때 공유 공간 패치를 중복 적용하지 않는다.

## Open decisions

[실패 연출](docs/player-journey.md#failure)은 확정했다. [99번 마지막 손](docs/player-journey.md#swapped)은 직접 조작 가능하며 무입력 시에도 자동 종료한다. [대결 시간 시험값](docs/player-journey.md#duel-time)은 e12513에서 정했다. 실제 손으로 접촉 후 주먹 전환과 준비 마감 직전의 자동 시작을 확인해야 한다. [개정 전 문서](docs/outdated-2026-12-21.md)는 구현 기준에서 제외한다. 이전 3차 시안은 보존했고, 04A 로컬 연결분은 분리 가능한 패치로 남겼다.

## 사람 몫
- 없음

## Context for Claude
- `docs/PRD.md`가 판정·장면 전환의 단일 출처. 문서에 없는 규칙은 만들지 않는다.
- 1단계 대결 UI, 공간·카메라 설계, 최종 3D 아트, 게임 연결 범위를 나눴다. UI는 PRD §6, 공간과 아트는 §14.1·§14.2를 따른다. 순서는 Linear를 본다.
- 옛 구현은 2D 구조라 대부분 새로 쓴다. `cbRef` 패턴만 가져오고 `useGameState.ts`의 20% 랜덤 승리는 재사용 금지. README는 옛 동작 설명이라 코드와 함께 고친다.
- Production: https://mirror-vn.vercel.app | 레포: yhyh6565/cctv-horror-game-fin
