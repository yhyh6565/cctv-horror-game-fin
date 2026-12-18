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
손 스파이크(YEO-2701)는 PR #8(Draft)로 만들어 두었고 연희 판정을 기다린다(아래 `사람 몫`). 웹캠에서 주먹이 빠지는 문제는 원인을 좁혀 판정을 실제 3D 좌표로 바꿨다(`docs/research/hand-spike-2026-12-18/README.md` `주먹 인식 조사`). 연희 녹화로 인식률을 재는 일이 남았다. "간다"면 `/gate` 뒤 머지, "멈춘다/고쳐"면 그 지시대로. 거울 스파이크는 YEO-2702. 순서는 Linear blockedBy에 있다.

## Open decisions
- PRD §19 Open Questions. 귀신 손 경로는 Meta MHR lod0 직접으로 만들었다(코디네이터 승인, PRD §11). 남은 것: 손 통과 판정(§19-9), 손가락 묶기 조작 플레이테스트(§19-2).

## 사람 몫
- [mirror-vn] 손 인식 녹화 2번 (YEO-2701). 이 워크트리(`~/orca/workspaces/cctv-horror-game-fin/cornetfish`)에서 `npm run dev` 뒤 `localhost:5173/spike-hand.html?source=webcam`을 연다. R(또는 `● 녹화 시작`)을 누르고, 화면 아래 안내 자세를 몇 초씩 하며 Space(또는 `다음 자세`)로 넘긴다. 12개를 다 하면 R로 끝낸다. 화면에 뜬 `recordings/hand/…` 경로에 저장된다. 같은 것을 주소 끝에 `&engine=gesture`를 붙여 한 번 더 하고, 두 경로를 알려 준다.
- [mirror-vn] 손 스파이크 통과/중단 판정 (YEO-2701, PR #8). 볼 것: `docs/research/hand-spike-2026-12-18/README.md`의 캡처 표. 웹캠 확인: `npm run dev` 뒤 `/spike-hand.html?source=webcam`. 판단 기준: 핏기 없는 다듬어진 손으로 읽히는가, 보·바위·가위 반응과 대기 중 멈칫이 섬뜩한가. 남은 문제(엄지가 주먹에서 옆으로 남음, 핏줄·피부 결 없음)를 고칠지도 함께 정한다.

## Context for Claude
- `docs/PRD.md`가 판정·장면 전환의 단일 출처. 문서에 없는 규칙은 만들지 않는다.
- 엘리베이터 최종 아트(기준 그림 → Blender → GLB)는 ② 그레이박스 뒤 어느 티켓에 둘지 아직 안 정했다.
- 옛 구현은 2D 구조라 대부분 새로 쓴다. `cbRef` 패턴만 가져오고 `useGameState.ts`의 20% 랜덤 승리는 재사용 금지. README는 옛 동작 설명이라 코드와 함께 고친다.
- Production: https://mirror-vn.vercel.app | 레포: yhyh6565/cctv-horror-game-fin
