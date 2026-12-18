# mirror-vn — Claude Instructions

## Session start
At the start of every session, read HANDOFF.md before doing anything else.
After reading, briefly confirm: state the project name, last session date, and what's next (1-2 lines max). Example: "mirror-vn 맥락 확인 — 마지막 세션 2026-05-27, 다음: 엔딩 스크린 UX 테스트"

## PRD
Location: docs/PRD.md (3D 재설계판, 확정 2026-12-18). 이전 판·바뀐 이유: docs/PRD-history.md
Last reviewed: 2026-12-18

## Stack
TypeScript, Vite, React, three + @react-three/fiber + @react-three/drei + postprocessing, MediaPipe Hands (webcam), pure web (no RPG Maker). 3D 도입 이유: 장면이 3D 엘리베이터·3D 손이 됐다(2026-12-18, PRD §18). 3D 제작 규칙은 `3d-scene` 스킬.

## QA Criteria
- [ ] Runs in browser without console errors
- [ ] Webcam hand gesture detection responds correctly (debounce tested)
- [ ] Mirror scene (유리 너머 방·거울 속 거울) renders correctly on desktop Chrome
- [ ] 성능은 화면 배율 2, 1920×1080에서 측정 (3d-scene 규칙 11)
- [ ] 휴대폰 접속 시 "PC에서 열어 주세요" 화면 (데스크톱 전용)
- [ ] 장면 전환 때 3D 장면·소리가 끊기거나 남지 않음 (retry 포함)

## Project rules
- No feature without a PRD entry first (docs/PRD.md).
- 3D는 three + R3F로 만든다. 3d-scene 스킬 기본 라이브러리 밖의 것은 먼저 제안한다.
- 판정 규칙·장면 전환은 PRD 표를 데이터로 옮긴다. 판정에 난수를 쓰지 않는다.
- 원작 의식서 원문은 게임에 싣지 않는다(PRD §17).
- Always debounce hand gesture events 300ms minimum.
- 괴담출근 2차 창작 기준: vault `10 Personal/괴담출근/gottawork/fanwork-guideline.md`(KW북스 통합 가이드라인). 비영리 유지, 공식 자산(로고·표지·삽화·웹툰 디자인) 미사용, 비공식 팬 창작 표기, 공식 혼동 회피.

## Known issues / Do not repeat
- Three.js: 예전에 2D 장면에는 과해서 되돌렸다. 2026-12-18 장면이 3D가 되어 도입으로 바꿨다 — 2D 연출에 다시 쓰지 않는다.
- iOS 16 webcam permission gate is non-standard — 데스크톱 전용 결정(2026-12-18)으로 지금은 대상 아님.
- 옛 `useGameState.ts`의 20% 랜덤 승리 코드는 폐기된 방식 — 재사용 금지. 손 인식 `cbRef` 패턴만 가져온다.

## Linear
Project: **mirror-vn** (ID: `3ff2df06-cef6-47e8-b64d-732a2860b847`)
When creating any ticket for this repo, always pass `project: "mirror-vn"`.

## Wiki type: code

## Vault overview

vault: 10 Personal/괴담출근/mirror-vn/overview.md
