# mirror-vn — HANDOFF

Last session: 2026-12-18 | Status: **active — 기획 확정, 만들기 대기** | Branch: main (문서만)

## Where we left off
2026-12-18 연희 결정 8개로 **PRD를 3D 재설계판으로 다시 썼다**(`docs/PRD.md`, 이전 판과 바뀐 이유는 `docs/PRD-history.md`). 엘리베이터 양쪽 거울, 웹캠 손으로 거울 속 손과 가위바위보, 몸 없이 손만, 원작 번호 구조(1·13·6·3·10·11·99), 의식서 원문 미수록, 데스크톱 전용.

- 2026-07-13의 미결 3문항은 닫혔다: 운으로 이기는 경우는 없다(묶어야만 이김) / 내가 바위면 귀신은 보(패) / 2단계 비김은 연속 2회까지, 세 번째 연속 보는 패(PRD §5·§7).
- `docs/idea-3d-2026-11.md`·`docs/rebuild-3d-proposal-2026-12.md`는 PRD로 흡수됐다(맨 위에 표시, 파일은 기록으로 남김).
- `docs/scenario.md`에서 의식서 원문 문장을 `TODO(문안)`으로 바꾸고 몸·얼굴 장면을 손 기준으로 고쳤다.
- CLAUDE.md의 "No Three.js"를 3D 도입(three + R3F)으로 다시 썼다.
- Linear: 프로젝트 Paused → In Progress. 옛 YEO-597·599~606은 Canceled(대체 티켓 댓글). 새 부모 YEO-2700 + 서브 YEO-2701~2709, 전부 Backlog.

## What's next
손 스파이크(YEO-2701)는 PR #8(Draft)로 만들어 두었고 연희 판정을 기다린다(아래 `사람 몫`). 연희 판정은 "동작 통과, 모습 한 번 더"였고, 모습 2차(핏기 없는 피부 결·옅은 핏줄·손톱·절단면 셰이더, 엄지 접힘, 유리 너머 흐림)를 만들어 캡처로 다시 확인을 기다린다(README `모습 2차`). 캘리브레이션은 PRD §12.4로 정해졌다. 모습이 통과되면 `/gate` 뒤 PR 준비 완료·머지. 거울 스파이크는 YEO-2702. 순서는 Linear blockedBy에 있다.

## Open decisions
- PRD §19 Open Questions. 귀신 손 경로는 Meta MHR lod0 직접으로 만들었다(코디네이터 승인, PRD §11). 남은 것: 손 통과 판정(§19-9), 손가락 묶기 조작 플레이테스트(§19-2).

## 사람 몫
- [mirror-vn] 손 모습 2차 확인 (YEO-2701, PR #8). 볼 것: `docs/research/hand-spike-2026-12-18/look-sheet.jpg`(바위·보·가위 × 정면/비스듬히)와 README `모습 2차` 표. 직접 보기: `npm run dev` 뒤 `/spike-hand.html?ghostPose=rock&view=front-hand&zoom=2.3&holo=0`(rock을 paper·scissors로, view를 oblique·back으로 바꿔 본다). 판단 기준: "피 없이 깨끗하게 잘린, 은근히 손질된 손"으로, 유리 너머에 있는 것으로 읽히는가.

## Context for Claude
- `docs/PRD.md`가 판정·장면 전환의 단일 출처. 문서에 없는 규칙은 만들지 않는다.
- 엘리베이터 최종 아트(기준 그림 → Blender → GLB)는 ② 그레이박스 뒤 어느 티켓에 둘지 아직 안 정했다.
- 옛 구현은 2D 구조라 대부분 새로 쓴다. `cbRef` 패턴만 가져오고 `useGameState.ts`의 20% 랜덤 승리는 재사용 금지. README는 옛 동작 설명이라 코드와 함께 고친다.
- Production: https://mirror-vn.vercel.app | 레포: yhyh6565/cctv-horror-game-fin
