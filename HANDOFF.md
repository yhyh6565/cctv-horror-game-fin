# mirror-vn — HANDOFF

Last session: 2026-12-27 | Status: **active — [04A 정보 체계](docs/player-journey.md#hud-flow)와 [결과 표시](docs/player-journey.md#outcome) 확정, 04A 머지 완료, [05A 농도 02](docs/implementation-guide.md#holo-02) 승인** | Branch: main (문서)

## Where we left off

[기획](docs/PRD.md)에서 [플레이 설계](docs/player-journey.md), [공간](docs/space-layout.md), [시나리오](docs/scenario.md), [구현 인계](docs/implementation-guide.md), [결정 기준](docs/DECISIONS.md)으로 이어진다. [12월 21일 보관본](docs/outdated-2026-12-21.md)과 [12월 27일 개정 직전 원문](docs/outdated-2026-12-27.md)은 과거 기록이다.

04A는 PR #13(98346d2)으로 머지했다. 두 창 비교와 실제 손·소리 확인을 마쳤다(#401 e15834). 13번 수동 진행과 연속 비김도 반영했다. 후반 문답과 엔딩은 중간 구현이다. 지연된 손 추론과 긴 프레임에서 판정 시계·결과가 멈추는지 후속 검증한다(~/orca/artifacts/cctv-horror-game-fin/YEO-2704/04a-review.md).

손·거울 실험은 main 반영(PR #7·#8). YEO-2711 외형은 승인된 CC0 피부와 손목 6cm를 기준으로 하며, 근접 디테일은 YEO-2712에서 확인한다([PRD §11](docs/PRD.md#11-손)).

## What's next

Linear [YEO-2700](https://linear.app/yeonhee-do/issue/YEO-2700)의 담당 티켓과 선행 관계를 따른다. 04A 작업본과 04C 증분을 가져올 때 공유 공간 패치를 중복 적용하지 않는다.

04B는 Astra High로 [거울 앞 대표 장면](docs/implementation-guide.md#art-method)을 만들고 승인 후 전체 공간으로 확대한다. 04C는 조명 시안 승인 후 본편 연동이 남았다. [최종 화면 검토](docs/implementation-guide.md#hud-art-review)는 조명 통합 뒤 진행한다.

[실패 연출](docs/player-journey.md#failure)과 [99번 마지막 손](docs/player-journey.md#swapped)은 확정했다. 마지막 손은 직접 조작 가능하고 무입력 시에도 자동 종료한다.

## 사람 몫
- 없음

## Context for Claude
- `docs/PRD.md`가 판정·장면 전환의 단일 출처. 문서에 없는 규칙은 만들지 않는다.
- 1단계 대결 UI, 공간·카메라 설계, 최종 3D 아트, 게임 연결 범위를 나눴다. UI는 PRD §6, 공간과 아트는 §14.1·§14.2를 따른다. 순서는 Linear를 본다.
- 옛 구현은 2D 구조라 대부분 새로 쓴다. `cbRef` 패턴만 가져오고 `useGameState.ts`의 20% 랜덤 승리는 재사용 금지. README는 옛 동작 설명이라 코드와 함께 고친다.
- 기존 운영 주소 https://mirror-vn.vercel.app (12/27 조회 시 404) | 레포: yhyh6565/cctv-horror-game-fin
