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
손 스파이크(YEO-2701)는 동작 통과로 닫았고(연희 2026-12-18) PR #8은 준비 완료(머지 대기)다. 모습은 본 제작으로 넘겼다: 손 기준 그림(Jarvis가 뽑는다) → CC0 피부 사진 텍스처(PRD §11). 지금 셰이더 `ghostSkin.ts`는 자리표시. 캘리브레이션은 PRD §12.4. 거울 스파이크는 YEO-2702. 순서는 Linear blockedBy에 있다.

## Open decisions
- PRD §19 Open Questions. 귀신 손 경로(MHR lod0 직접)는 동작 통과로 닫혔다(§19-10). 남은 것: 거울 스파이크 통과(§19-9), 손가락 묶기 조작 플레이테스트(§19-2), 손 본 제작(기준 그림 → CC0 피부 텍스처)을 둘 티켓.

## 사람 몫
- [mirror-vn] PR #8 머지 (YEO-2701, 손 스파이크 닫힘). /gate: 테스트·gitleaks·semgrep·plan-check 통과, tsc 1건은 main에 원래 있던 `ScenePlayer.tsx` → `TornNotice` 없음 오류(PR 본문 `발견한 기존 문제`).

## Context for Claude
- `docs/PRD.md`가 판정·장면 전환의 단일 출처. 문서에 없는 규칙은 만들지 않는다.
- 엘리베이터 최종 아트(기준 그림 → Blender → GLB)는 ② 그레이박스 뒤 어느 티켓에 둘지 아직 안 정했다.
- 옛 구현은 2D 구조라 대부분 새로 쓴다. `cbRef` 패턴만 가져오고 `useGameState.ts`의 20% 랜덤 승리는 재사용 금지. README는 옛 동작 설명이라 코드와 함께 고친다.
- Production: https://mirror-vn.vercel.app | 레포: yhyh6565/cctv-horror-game-fin
