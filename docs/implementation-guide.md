# 미러 VN · 구현 인계와 검증 기준

2026-12-21 · [플레이 설계](player-journey.md) 구현용. §2의 코드와 로컬 증거는 04A·04C 시안 기준이며 실제 착수 시 브랜치와 대조한다.

<a id="code"></a>
## 2. 읽기 기준과 파일 경계

모든 경로는 해당 체크아웃 루트 기준이다. 실제 코드가 이 스냅숏과 달라졌다면 현재 diff와 이전 작업의 반영을 먼저 확인한다. 예상 밖의 공유 변경을 덮지 않는다. 특히 아래 두 워크트리는 작업 중인 상태라 HEAD만 비교하면 빠진다.

|출처|현재 있는 것|혼동하기 쉬운 지점|
|---|---|---|
|[main](../) origin/main c928435|`src/main.tsx → App.tsx → pages/Game`의 2D 앱. 독립 `src/game`과 손·거울 실험은 있다.|문서가 코드보다 앞선다. `engine.ts`는 no13에서 DOOR_STAGE_OPEN을 쓰며 1단계 3초 유지가 없다. 옛 무작위 승리·얼굴 추적·CCTV·사운드 수명주기는 재사용하지 않는다.|
|04A (`~/orca/workspaces/cctv-horror-game-fin/yeo-2704-stage1/`) HEAD 293b4e0 + 로컬 수정·신규·스테이징|`App.tsx → StageGame`, 손 입력, 3초 유지, 문 0–3, 3번 도착과 2단계 첫 박자까지. 시안 보고서 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2704/04a-401/REPORT.md`), 파일 목록 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2704/04a-401/changed-files.txt`).|승리와 13번은 임시 정지 지점이다. 실제 후반과 크레딧은 없다. 삭제 44개는 기존 04A 변경에 속한다. 인덱스를 일괄 초기화하거나 새로 삭제하지 않는다.|
|04C (`~/orca/workspaces/cctv-horror-game-fin/YEO-2736/`) HEAD bd5b397 + 로컬 차이|스테이징 27파일은 공유 04B와 프리뷰. 그 위 비스테이징 4파일은 조명 2개와 프리뷰 2개. 보고서 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2736/04c-preview/REPORT.md`)·증분 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2736/04c-preview/04c-only.patch`).|모의 표지와 두 카메라 비교가 승인됐다. 실제 HUD, 게임 시계, 실웹캠, 본편 성능 검증은 남았다. 프리뷰 쿼리·단축키를 본편에 가져오지 않는다.|

### 심볼별 작업

|파일 또는 심볼|유지|교체·추가·제거할 경계|
|---|---|---|
|`src/game/transitions.ts`, `rules.ts`|TRANSITIONS 26행, ENDINGS 6종, GHOST_RULE, GHOST_IDLE, GHOST_QUESTIONS, judgeRound, questionAfterLoss|04A의 DuelDoorStage와 doorStageForStage1Losses를 기준으로 사용. 게임 장면 밖 재시도·크레딧·일시 정지·질문 준비를 새 결말이나 새 장면으로 만들지 않는다.|
|`src/game/config.ts`|GESTURE_DEBOUNCE_MS, HAND_LOST_*, DEAD_*, QUESTION_TIMEOUT_S, PANEL_*, STAGE1_*, STAGE2_*, BIND_HIDE_S, HOLD_*, CALIB_*, HAND_TRACKING_HZ|main에는 STAGE1_HOLD_S가 없으므로 04A 변화부터 이식. 판정 기준과 UI 숫자는 같은 상수를 읽는다. 순수 연출 길이는 presentation의 WALK·TIMING에 모아 재사용. 조명 곡선은 Doorway 한 곳.|
|`src/game/engine.ts`|createGame, step, run, transition 경로, GameState·Effect·RoundLog, endStage1Round, tryJudgeStage2, beatMiss, onAnswer|04A 후보/안정 분리와 유지 계산부터 옮기고 [사건 처리](#events) 적용. 04A의 HAND_LOST_SCENES만 검사하는 pocketSince를 바꾼다. 직전 질문과 손 경고는 장면을 떠날 때 소비·해제한다.|
|`index.html`, `src/main.tsx`, `src/App.tsx`|정적 한국어 제목, 04A mobileDevice, gameKey 재마운트, 로컬 분석 제외|정적 로딩과 시작 실패, 세션 밖 열람 이력 추가. App에 게임 상태·손 좌표·자유 질문 보관 금지. 분석에 손·질문·답을 넣지 않는다.|
|`src/spikes/hand/handInput.ts`, `src/stage1/cameraInput.ts`|cbRef, HandStore.confirmed·raw, Debouncer, Calibration, cameraPoint, handExit, floorAt, fingertipInside|onStatus를 실제 준비 단계에 연결. 트랙 종료·정체와 손 없음 분리. 화면 좌표의 좌우 반전은 한 번. 열림용 평활과 히스테리시스를 동일 표시점에 적용. 추적 손의 시각 보간을 판정 좌표에 다시 적용하지 않는다.|
|`src/stage1/StageGame.tsx`, `src/index.css`|DesktopNotice, CalibrateView, CameraFailure, DuelHud, RoundHistory, 포인터 캡처|권한·복구 동사, spaceReady와 손 모델 준비 결합, 실제 라벨 충돌 회피·기록 확장. 입력 후보를 바로 수 이름으로 쓰지 않는다. `sample`의 stage2 제외, useCamera 목록, restarting의 no3/handoff 포함, tick의 no3 종료는 해당 후반 화면 도입과 동시에 교체한다.|
|`src/stage1/presentation.ts`|StagePlayer의 state/view 분리와 send, present, tick. 준비 뒤 round-call, 결과 때 history 추가|advancePresentation, afterChange, canLook, toggleLook, returnLook 재구성. 순차 change→thought→between을 하나의 변화 구간과 겹치는 독백·탐색으로 교체. 13번 끝의 강제 null 손, 첫 beat의 handoff 정지, stage2 화면 무시를 YEO-2705에서 함께 제거한다.|
|`src/stage1/StageScene.tsx`, `Hands.tsx`|CameraRig, C, 표면 투영, Hands·setOutline·잠긴 두 손·펜, GhostHand 모델|SpaceReady는 공간만 알린다. 손 로드 신호 추가. CorridorWindow는 3번 완성 때 교체. BOARD_POSE 전용 targets를 11번 귀로와 회전에도 계산한다. CAMERA_OPEN_BUTTON·CAMERA_RIGHT_MIRROR 사용. 소실 공격·동시 공개·평소 모션을 분리하고 오른쪽 손과 마지막 교환을 지원한다.|
|`src/stage1/sound.ts`|StageSound.unlock, play, close 수명주기|합성 SOUND와 고정 패닝은 자리표시. 실제 문 위치와 현재 카메라 방향으로 공간음을 낸다. 일시 정지·취소·종료·retry 때 예약과 재생 노드를 모두 정리한다. 음원과 고지는 LICENSES.md에 기록한다.|

<a id="events"></a>
## 3. 판정과 표시 사이의 계약

다음은 구현 권장안이다. 새 이름은 제안이며 기존 심볼은 위 표에서 찾을 수 있다. 기존 순수 함수와 전환표를 유지한다. React 상태와 R3F 프레임이 각자 판정하는 구조를 만들지 않는다.

1. **한 시각의 사건을 모아서 확정한다.** 입력 수집기에서 단조 시각과 세션·장면 세대를 붙인다. 기기 시각에서 중단 구간을 뺀다. 같은 t의 tick은 마감 확정 명령으로 선처리하지 않는다. 예를 들어 밀리초 단위로 한 묶음을 만들고 다음 시각이 관측되면 직전 묶음을 확정한다. 프레임이 없어도 마지막 마감이 처리되도록 활성 시계가 흘러야 한다. 과거 사건을 재실행하지 않는다. engine의 advance·timers·TIMER_ORDER·flow·fire·handle을 [동시 규칙](player-journey.md#clock)에 맞춰 나눈다. 테스트 재생도 같은 묶음을 사용한다. 기존 step은 한 사건마다 마감까지 확정하므로 단순 정렬만으로 해결하지 않는다. 같은 t를 함께 받는 순수 함수 하나에 처리 순서를 두고 step·run과 화면의 사건 수집기가 이를 공유한다.
2. **감시와 하단 후보를 일치시킨다.** tracksLostHand의 조건은 stage1의 callAt이 열려 있거나 stage2일 때다. onHand의 present→absent에서만 하단 시각을 저장하고 같은 창에 돌아왔을 때만 bound를 세운다. endStage1Round, stage2Lose, 승·종료·기기 중단에 미완료 후보를 지운다. 이미 완료한 bound는 보존한다. currentHand는 손이 있어야 한다. 1단계는 heldSince가 차도 같은 유효 수가 필요하고, 마감에는 현재 유효 수만 본다.
3. **엔진의 확정과 화면의 공개를 분리한다.** round와 같은 사건 묶음에서 받은 floor·door·scene의 목표를 판마다 한 번만 보관한다. K에서 확정 포즈, R에서 두 라벨·결과·기록, M에서 displayedFloor·doorStage·공간음을 적용한다. 승이면 M의 방 변화를 만들지 않는다. 시간 초과는 즉시 R이다. 실제 표시 전 state.floor·state.doorStage·state.scene을 렌더에 직접 연결하면 변화가 앞당겨진다.
4. **장면의 타이머를 여는 주체를 정한다.** no13은 C 복귀와 안내 완료 뒤에만 presented. stage2의 nextBeatAt은 엔진이 정한다. beat 때 입력을 버리지 않는다. 미응답·패는 즉시 question으로 가되 질문과 버튼이 처음 보일 때까지 제한 시계를 열지 않는다. 권장 내부 사건 `question-ready`와 `questionReadyAt`을 추가하면 Q 이전의 답은 무시하고 Q+QUESTION_TIMEOUT_S에만 만료할 수 있다. 새 전환행은 필요 없다. 준비 실패는 게임 밖 복구로 보낸다. realization 완료에서 stage2 재진입 시 lostMs·lostWarned·lostScratched를 초기화한다.
5. **no3의 presented는 한 번만.** 유리창의 답 읽기·생략을 끝내고 origin=2이면 귀로 안내와 버튼 정렬까지 no3 안에서 수행한다. 정렬 직후 현재 검지의 hold-button을 먼저 반영한 뒤 presented를 보낸다. origin=1이면 바로 계단이다. answers는 최초 두 진실만 센다. no99 사유는 scene.on의 answer-third / hold-fail-limit를 보존한다. 사망·소실 역시 마지막 원인을 따로 표시한다.
6. **버티기 완료를 먼저 확정한다.** onHoldButton의 inside 변경 전 flow로 채운 heldMs를 requiredMs와 비교한다. 잠정 이탈은 밖에서 누적하지 않되 짧은 복귀 때만 소급하고 즉시 완료를 재검사한다. outsideSince·dropCounted·awayBangs와 누적 drops를 구분한다. 처음부터 밖이면 접촉 전 소급과 500ms 벌점을 모두 차단한다. 유효 벌점 3회가 되면 같은 묶음의 복귀와 성공음을 무시한다.
7. **중단 시각을 공유한다.** StagePlayer와 CameraRig, Hands, useDoorMotion, 복도 조명, AudioContext, 제스처·버튼 유지에 쓰는 시간에서 같은 중단 구간을 뺀다. DOM 가림과 트랙 오류가 함께 와도 중복 차감하지 않는다. 재개 전에 이전 연결 콜백·드래그·키 반복을 폐기한다. 끝 상태에서 입력은 닫되 마지막 컷 시계와 크레딧 UI는 정상 작동해야 한다.

### 기존 신호를 소비하는 위치와 바꿀 시계

04A 엔진 (`~/orca/workspaces/cctv-horror-game-fin/yeo-2704-stage1/src/game/engine.ts`)의 Effect는 12종이다. present (`~/orca/workspaces/cctv-horror-game-fin/yeo-2704-stage1/src/stage1/presentation.ts`)에서 개별 효과를 보자마자 화면에 반영하면 한 판의 나머지 효과를 놓칠 수 있다. 같은 판정 묶음의 모든 효과를 읽은 뒤 아래처럼 한 번만 배분한다.

|기존 신호|화면과 소리 소비처|사라지거나 중복되기 쉬운 경우|
|---|---|---|
|scene|경로·원인 저장, 현재 연출을 끝낸 뒤 view 교체|승·무승은 확정 즉시 경로 잠금. 종료 장면은 엔진이 멈춰도 메뉴 전까지 표시 시계 유지.|
|round, floor, door|1단계 기록은 R, 공간은 M. 2단계 기록은 판정 순간|04A의 stage가 1이 아니면 무시하는 부분 교체. 빈 수는 사유와 한 줄. 비김에는 door 신호가 없다.|
|red-light|거울 안쪽 채움만 1·2·3단계|3패째 질문도 채운다. 두 번째 놓침에는 증가 없음. 승리 컷에서 부드럽게 내린다.|
|hand-lost-warning, hand-lost-scratch, bound|손·유리 모션과 음향, 펜과 기억한 가위 고정|복귀 off 외에도 창 종료·중단 시 공격과 예약음을 정리한다. 완료한 펜은 장면을 넘어간다.|
|beat, beat-miss|유리 두드림·테두리, 첫 회만 쾅과 질문|handoff를 없앨 때 박자 후 손 입력과 두 번째 사망을 함께 연결한다.|
|hold-drop, glass-bang|11번 자국과 스팅, source별 쾅|hold-away와 이탈이 같은 시각이면 자국 한 개와 쾅만. stage1-stall은 빈 기록의 주먹으로 쓰지 않는다.|

- StageGame (`~/orca/workspaces/cctv-horror-game-fin/yeo-2704-stage1/src/stage1/StageGame.tsx`)·StageScene (`~/orca/workspaces/cctv-horror-game-fin/yeo-2704-stage1/src/stage1/StageScene.tsx`)·Hands (`~/orca/workspaces/cctv-horror-game-fin/yeo-2704-stage1/src/stage1/Hands.tsx`)의 performance.now()와 카메라 표본 시각을 같은 시간축으로 바꾼다. Doors (`~/orca/workspaces/cctv-horror-game-fin/YEO-2736/src/components/space/Doors.tsx`)의 delta와 clock.elapsedTime, Doorway (`~/orca/workspaces/cctv-horror-game-fin/YEO-2736/src/components/space/Doorway.tsx`)의 clock.elapsedTime도 활성 시간으로 환산한다. 멈춘 뒤 첫 프레임에 큰 delta를 반영하지 않는다. 단위 변환은 경계에서 밀리초→초로 한 번이다.
- [장치 사용 구간](player-journey.md#access)에 맞춰 useCamera를 화면 이름 목록에서 세션 수명으로 바꾼다. 1단계 승리 때 포즈를 복사한 뒤 의도적으로 끊은 트랙의 종료 통지는 복구 화면으로 가지 않는다. 2단계 승리 뒤 no3의 자유 질문에서는 연결만 보존한다. H 직전 새 표본으로 hold-button을 보내고 잠금을 연다.
- 04A의 floorDisplay는 no13에서만 비정상 숫자를 쓰므로 stage2·question·realization에서도 같은 표시를 유지하도록 바꾼다. no3의 origin=2에서만 정상 최고층으로 고친다. 11번에서는 ElevatorSpace (`~/orca/workspaces/cctv-horror-game-fin/YEO-2736/src/components/space/ElevatorSpace.tsx`)의 renderHand와 오른쪽 사본 순서를 확인하고, 기존 Hands의 동일 모델이 겹쳐 두 번 남지 않게 한다. 표본·손 모델·거울 사본의 수명은 따로 관리한다.

<a id="integration"></a>
## 4. 04B 공간을 한 번만 들이고 04C를 연결하는 순서

- **공통 기반 확인.** 두 보고서가 공통으로 가리키는 누적 패치는 04B close-boundary-fix (`~/orca/artifacts/cctv-horror-game-fin/YEO-2732/close-boundary-fix/final-yeo-2732-local.patch`)다. 04A는 프리뷰를 제외한 24파일을 썼고 04C는 프리뷰 포함 27파일 위에 증분을 얹었다. 04A의 `src/components/space/layout.ts`와 `Controls.tsx`에는 버튼 중심·크기를 표시와 판정에 함께 쓰도록 바꾼 부분이 있다. 동일 자산·고지·재질은 한 번만 들이고 이 좌표 변경을 보전한다. `spikes/elevator-art/main.tsx`와 index.html은 비교 전용이다.
- **문 계약을 먼저 맞춘다.** 같은 디렉터리의 `ElevatorSpace.tsx`에서 일반 운행은 normal/open, 대결은 duel/stage 0–3이다. `Doors.tsx`의 useDoorMotion 한 번으로 gap과 offset을 만들고 실제 문과 반사 사본에 같은 pose를 전달한다. 일반 운행은 실제 문만 0↔900mm다. Doors의 MARK_REVEAL_GAP=45mm이므로 6mm 실금에 자국이 보인다고 가정하지 않는다. 닫힘 중 모드 전환이 이전 열림을 재생하지 않아야 한다. `spikes/mirror/tuning.ts`의 DOOR_STAGES[4]는 대결·13번에서 읽지 않는다.
- **공간 신호는 M에 한 번.** 각 판의 목표 단계·시작 시각·판 식별자를 넣는다. 프레임마다 변하는 실제 offset에는 문짝 떨림이 이미 들어 있다. 문턱 셰이더의 leafTravel도 이 값을 쓰며 각 거울에서 별도로 추정하지 않는다. 비김·탐색·복귀·13번은 이전 문의 진행 시각과 영점을 유지한다. 카메라가 돌아가도 음원은 실제 문 자리에 둔다.
- **조명 증분은 마지막에.** 04C `Doorway.tsx`의 useDoorwayLighting, FIXTURES, RESULT_LIGHT, WHITE_FLUTTER, FLUORESCENT_PREVIEW 경로와 ElevatorSpace의 Fluorescent·CabinLighting 전달부를 가져온다. 미적용 시 옛 pulse 경로로 빠지는 점을 주의한다. 비교 전용 lightingPreviewPhase를 본편 신호에 맞게 대체한다. 선택=choosing, 허용된 대기=idle, 공개·확정·독백은 백색 떨림 없음. 세 번째 패 M에서만 result 곡선을 시작한다. **화면의 R이나 일반 result 이름에 직접 연결하지 않는다.**
- **한 방의 조명값을 모든 사본에 준다.** useDoorwayLighting은 하나의 uniforms와 cabin 값을 공유한다. stageAge는 실제 폭 목표가 바뀔 때만, 세 번째 패의 phaseAge는 M에서만 새로 센다. 기존 previewTimeline의 모드 변경이 탐색 중 등 주기를 초기화하지 않게 한다. 현재 코드는 result 동안 가까운 등 전용 구간 후 phaseAge−4.92로 일반 점등을 돌리지만 result를 벗어나면 age로 돌아간다. 본편은 세 번째 패 시작 이후 일반 위상을 max(0, 활성 시각−M−4.92)로 보존해서 13번 진입 M+5에 0.08초부터 이어지게 한다. 백색 떨림 허용 여부만 별도로 바꾼다. 거울 채움은 red-light → mirrorFill → mirrorLight.fill → MirrorPane.redFill만 갱신한다. 실제 객실 적색 반응과 2단계 거울 채움은 서로 다른 값이다.

<a id="units"></a>
## 5. 담당 범위

[부모 YEO-2700](https://linear.app/yeonhee-do/issue/YEO-2700)에서 담당 Linear 티켓의 완료 조건과 선행 관계를 확인한다. 이 절은 후반 화면의 파일 경계를 제안한다.

### 아직 없는 후반 화면을 넣을 자리

아래 파일명은 **신설 후보**다. 기존 src/stage1 밑에서 수정하는 동안에는 디렉터리 전체를 먼저 이동하지 않는다. 담당 단위가 바뀌어도 판정은 src/game, 화면 진행은 StagePlayer 하나에서 소유한다.

|단위|기존 지점과 새로 맡길 역할|인수할 회귀 시험|
|---|---|---|
|판정·진입·판 표시|engine·config·testPlay, StageGame·cameraInput·presentation·StageScene·Hands. 새 presentation.test.ts에서 I·K·R·M·C 복귀를 시각별 검증한다.|A1–6, B1–9. 판정 담당은 C1–6과 D2–5의 시간 경계도 먼저 맡는다.|
|박자|DuelHud에 다음 신호와 사유, 별도 QuestionView.tsx에 Q 준비와 포커스만 둔다. 질문 고르기는 GHOST_QUESTIONS에서 읽는다.|C1–6, 11–20행|
|출구·답|CorridorWindow에 김 글씨, GlassQuestion.tsx에 조합·유예·제출, answerPool.ts에 고정 매칭과 검수 데이터. 계단 회전은 CameraRig에 둔다.|D1, 21–23행. 2707에서 임시 답을 제거한다.|
|버티기|CameraRig·cameraInput에서 검지점과 버튼 투영, Hands 또는 오른쪽 사본의 HoldHands.tsx가 진행을 표시한다. 목표와 벌점은 엔진 값만 읽는다.|A5–6, D2–5, 22·24·25행|
|끝 화면·소리|EndingView.tsx는 끝 상태와 원인·선택 층, 메뉴 노출 시각만 받는다. App은 세션 교체, StageSound는 재생 노드와 정리 담당. 99번 본문은 끝 화면 전의 별도 연출이다.|D6과 [여섯 결말](#review), 전환 05·10·14·15·17·18·23–26행|

<a id="tests"></a>
## 6. 기존 시험을 옮길 때

**아래 명령은 후속 구현 검증용이다. 이번 설계에서는 실행하지 않았다.** 04A의 package.json에서 test=vitest, build=tsc -b && vite build, dev=vite와 vitest.config.ts의 jsdom 설정을 확인했다. 작업 루트에서 해당하는 줄만 선택한다. 단순 문서 반영에는 필요 없다.

~~~sh
npm run test -- --run src/game/transitions.test.ts src/game/rules.test.ts
npm run test -- --run src/game/engine.test.ts -t '§4.1|§6|§8|§12.1|§19-12'
npm run test -- --run src/game/engine.test.ts -t '§7|§9.3|§12.2|§16'
npm run test -- --run src/game/property.test.ts -t '프레임 무관|결정성|상태 값 범위'
npm run test -- --run src/spikes/hand/spike.test.ts -t '가위|멈칫'
npm run dev -- --host 127.0.0.1
npm run build
~~~

필터는 **기존** describe·it 이름을 기준으로 한다. 이름을 바꾼 뒤에는 필터를 조정하고 대상이 실제 실행됐는지 본다. 개발 서버는 확인 후 그 세션에서 종료한다. 시안의 브라우저 재현 코드 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2704/04a-401/browser04.mjs`)는 임시 Playwright 절대경로·합성 입력·옛 handoff를 전제로 한다. 새 세션에서 그대로 실행 가능한 명령으로 취급하지 않는다.

|기존 파일·검색할 시험 이름|기존 기대와 변경|
|---|---|
|`src/game/transitions.test.ts` ‘§16 엔딩 6개가 모두 시작(경고 화면)에서 닿는다’, ‘§4 금지 전환: 표에 없는 전환은 예외’|유지. 그래프 도달성과 실제 입력으로 도달한 행은 별도로 집계한다.|
|`src/game/rules.test.ts` ‘§5 묶지 않고 이길 방법이 없다’, `src/spikes/hand/spike.test.ts` ‘대기: 가위면 즉시 멈칫’|유지. 대기 중 동작과 공개 시 GHOST_RULE을 함께 대조한다.|
|`src/game/engine.test.ts` ‘§6 손가락 묶기는 처음부터 쓸 수 있다(첫 판 전)’|기대가 바뀐다. 준비 중 실패, 첫 입력 안 성공으로 나눈다. `src/game/testPlay.ts`의 Play.pocket은 창을 자동으로 열지 않는다. round-call → 손 있음 → 하단 숨김 → 복귀 → 3초 대기로 명시한다.|
|같은 파일 ‘§6 묶고 이기면 즉시 3번 → 10번 → 귀가 엔딩’, ‘§8 손가락 묶기’, ‘§16 엔딩 6개 경로’|04A 105·115·226·232·237·242·620행 근처의 준비·휴식 중 pocket·hide를 검토한다. 성공뿐 아니라 짧은 이탈과 다른 방향의 실패도 열린 창에서 검사해야 거짓 통과를 피한다. 2단계의 pocket과 신호를 건너는 시험은 유지한다.|
|‘§12.1 2단계 질문·독백 장면에서는 멈추고, 돌아오면 이어 센다’|기존 4.5초 누적 뒤 재개 0.5초 사망 기대를 교체한다. 4.5초·5초 두 사례 모두 재진입 0부터. 미응답은 1 유지.|
|‘§7.2 마감 순간(정확히 10초)에 온 대답은 늦지 않았다’, ‘§19-12 같은 시각 마감’, ‘§9.3 500ms 미만 이탈은 무시(버틴 것으로 센다)’|질문 준비 사건을 넣으면 threeLosses·toHold와 모든 answer 전에도 Q를 열어 준다. 500·5000ms, 목표 완료와 이탈 동시, tick 순열을 추가한다.|
|`src/game/property.test.ts` ‘프레임 무관: 사건 사이에 tick을 33ms마다 끼워도 결과가 같다’|사이 tick 삽입만으로 동시각을 검증할 수 없다. randomEvents에 질문 준비 사건을 포함하고 별도 동시각 묶음 순열을 넣는다. 종료 뒤 무변화, 재생 결정성, 출발 단계별 출구를 유지한다.|


<a id="coverage"></a>
## 7. 전환 26행의 인수 기준

[전환표](player-journey.md#routes)의 같은 번호를 쓴다. 앞 두 칸의 사건은 엔진이 낸 scene 효과로 확인한다. 입력 열의 경로를 재생한 뒤 **효과 한 번과 화면 결과를 따로** 확인한다. 사건 이름을 transition에 직접 넣는 시험만으로 끝내지 않는다. 표에서 생략한 앞부분은 경고부터 각각 필요한 단계까지 정상 진행한다. [시계](player-journey.md#clock)의 판정 시각과 표시 시각이 다를 수 있다.

|행|출발|사건|도착|재현 입력|화면과 완료 조건|
|---|---|---|---|---|---|
|01|warning|warning-ack|calibration|PC에서 시작 확인 연타|카메라 요청은 한 번. 보류·거부 중에도 손 확인 전이다.|
|02|calibration|calibrated|corridor|바위·보·가위 각 300ms와 공간·양손 준비 순서를 뒤집음|마지막 조건 뒤 호출 활성화. 검은 화면과 호출이 겹치지 않는다.|
|03|corridor|presented|boarding|한 번 호출한 뒤 무행동 또는 재시도에서 이동 넘김|착지부터 5초. 문이 닫히고 검지점만 보인다.|
|04|boarding|panel-pressed|panel-ride|검지를 같은 층에 500ms 유지|한 층만 점등. 확정 뒤 손 이동과 창 만료는 무시한다.|
|05|panel-ride|presented|end-absent|1층과 8층 각각 운행 끝까지|선택 층에서 실제 개문 시작. 1층은 재개방이며 상승 안내가 없다.|
|06|boarding|panel-window-closed|ascend|5초 무선택 또는 정확히 끝날 때 500ms 달성|일반 문 닫힘 유지. 혼자 움직이고 이후 패널을 잠근다.|
|07|ascend|presented|stage1|설명 자동 종료 또는 넘김|첫 준비 1.50초가 끝나야 10초 창을 연다. 무행동 소실도 그때부터다.|
|08|stage1|stage1-win|no3|입력 안에서 묶고 가위 확정|origin=1. K 뒤 R에서 승, 1.55초 뒤 이동한다. 승리로 LED와 문이 오르지 않는다.|
|09|stage1|stage1-no-win|no13|세 번 무승|12F와 누적 패 폭 유지 후 이상층. 3패에서만 객실의 적색 반응 전체를 본다.|
|10|stage1|hand-lost-scare|end-jumpscare|첫 수부터 5초간 손 없음|추가 지연 쾅 없이 한 번 덮친다. 패 기록을 추가하지 않는다.|
|11|no13|presented|stage2|13번 탐색 만료·복귀·설명 종료|박자 대기와 소실 감시 시작. 3초 후 첫 B. 멈춤 메뉴가 없다.|
|12|stage2|stage2-win|no3|0·1·2회 진실 뒤 각각 묶은 손 제출|origin=2, answers 보존. 승리 후 박자 중지와 거울 속 붉은빛 퇴장.|
|13|stage2|stage2-lose|question|바위·두 가위·세 번째 연속 보·첫 미응답|원인과 실제 두 수 또는 빈 수를 기록한다. 안쪽 빛 +1, 순서에 맞는 질문 하나.|
|14|stage2|beat-miss-twice|end-death|첫 놓침 → 진실 → 비김 → 다시 놓침|사망. 두 번째 빈 패 기록만 추가하고 질문과 빛을 더하지 않는다.|
|15|stage2|hand-lost-scare|end-jumpscare|2단계 시작부터 5초간 손 없음|첫 B+2에 종료. 늦은 미응답이나 질문 없음.|
|16|question|answer-truth|realization|1문과 2문에서 진실|answers 1, 2. 시계를 닫고 순서대로 의심·확신 독백.|
|17|question|answer-lie|end-death|1문 또는 2문에서 거짓|답한 말이 갈라진다. 재대결 없음.|
|18|question|question-timeout|end-death|각 질문을 열고 10초 동안 침묵|물음표 뒤 사망. 셋째 질문도 침묵으로 교환되지 않는다.|
|19|question|answer-third|no99|세 번째에 응과 아니 각각|answers=2 유지. 두 답 모두 ‘세 번째 대답’과 왼쪽 거울.|
|20|realization|presented|stage2|진실 뒤 독백 종료 또는 열람 후 넘김, 준비 1초|소실 0, 다음 B까지 3초. 놓친 횟수 유지.|
|21|no3|to-stairs|no10|1단계 승리 후 질문 0회 또는 1회|계단 손잡이로 시선 이동. 열림 버튼 안내 없음.|
|22|no3|to-hold-button|no11|2단계 승리 후 질문 0회 또는 1회|귀로 안내와 정렬 후 H. 유리창 질문이 목표 시간을 바꾸지 않는다.|
|23|no10|presented|end-home|계단문 통과 또는 이전 시청 후 넘김|방화문 아래 흰빛, 귀가. 모터 재시작 없음.|
|24|no11|hold-complete|end-escape|목표만큼 실제 접촉|버튼 복귀, 문 열림, 성공음 한 번. 이후 이탈을 무시한다.|
|25|no11|hold-fail-limit|no99|처음 미접촉 또는 접촉 후 누적 이탈 3회|‘열림 신호’와 오른쪽 거울. 0답이어도 같은 원인이다.|
|26|no99|presented|end-swapped|두 경로에서 교환을 마치고 문구 자동 종료 또는 허용된 넘김|동일한 마지막 손의 위치. 메뉴 전 재교환·추가 벌점 없음.|

같은 장면 안의 추가 판, 비김, 탐색, 손 확인, 권한 재시도, 질문 준비, 크레딧은 이 표에 새 행을 만들지 않는다. 6개 끝 상태는 어느 입력에도 엔진에서 나가지 않는다. 다시 하기는 별도 세션을 만든다.


<a id="checks"></a>
## 8. 판정과 화면의 회귀 시험

**판정**은 가짜 시계와 입력으로 재생한다. 모든 경계는 임계 직전·정각·직후(±1ms)와 tick 먼저·입력 먼저·중간 tick 없음으로 나눈다. 같은 시각의 사건 묶음이 닫힌 뒤 scene, rounds, 원인, 누적치, 화면 신호의 횟수가 같아야 한다. **합성**은 개발 전용 표본과 장치 상태를 주입하고 실제 UI에서 확인한다. 손 좌표 없이 수만 넣은 검사는 투영·인식 검사를 대체할 수 없다. 아래 숫자의 기준 시계는 [설계](player-journey.md#clock)와 같다.

|번호·범위|입력 또는 재현 시각|기대값과 실패 판별|
|---|---|---|
|A1 합성|모바일, PC 시작 코드 실패, 권한 응답 보류, 거절 반복, 연결 없음·점유, 모델·공간·렌더별 실패|모바일 요청 0. 해당 재시도 동사와 단계만 보인다. 8초·20초 대기 안내, 권한 중복 요청 0. 처음으로 간 뒤 옛 성공 콜백이 도착해도 새 트랙이 붙지 않는다.|
|A2 합성|손 299/300ms, 1초 표본 중 누락 20%/초과, 가위 두 종류와 두 번의 4초 실패, 순서 오류|안정 전 진행 0. 초과일 때만 누락 도움. 확인한 가위 종류 유지. 3D 또는 상대 손만 늦어져도 호출 전까지 준비 화면.|
|A3 합성|호출 후 무행동 / 첫 회 설명 넘김 / 불참 뒤 재시도 / 첫 수까지 본 뒤 재시도·다시 읽기|호출→첫 I 기본 18.11 / 설명만 생략 12.11 / 불참 뒤 이동만 생략하고 설명을 보면 13.95 / 이동과 설명 생략 7.95초. 다시 읽기 선택 시 첫 준비 1.50초를 새로 준다. 이동 중 패널 누름 없음.|
|A4 판정·합성|모든 층, 열림, 두 층 사이 이동, 착지 후 4.499 / 4.500 / 4.501초부터 체류|4.999초 확정 / 자동 상승 / 자동 상승. 창 안에서 정확히 500ms에 이탈하면 이전 층 확정. 이미 닫힌 뒤 입력은 무시한다.|
|A5 판정·합성|탑승·I·K·M·B 대기·Q·작성 중·H 안/밖에서 탭 가림과 장치 중단을 겹치고 15초 뒤 복귀|조명·문·음향·카운트 정지. 정상 프레임과 ‘계속’ 뒤 준비 1초는 미산입. 남은 마감과 누적·장면 위치 유지, 미완료 유지·묶기·층 체류 취소. 트랙 정체 1초와 정상 손 없음 구별. 다른 장치는 안내 후 동의해야 초기화.|
|A6 판정|Q+9.8에 중단 / H 이후 유예가 끝나고 밖 0.4에 중단 / 소실 4.8에 중단|각각 재개 후 0.2초 안 답변, 계속 밖이면 0.1초 뒤 이탈, 계속 미검출이면 0.2초 뒤 소실 종료. 중단 동안 우발 승리·시간 초과·연속 벌점이 없다.|
|B1 합성|손목 y=.92, 중지 뿌리 y=.78, x=.12 / .50 / .88에서 사라짐. 상단·좌우·첫 표본 없음도 대조|중앙의 하단 이탈만 후보. 화면 반전은 좌표에 한 번만. 마지막 정상 표본과 다른 프레임의 좌표를 섞지 않는다.|
|B2 판정|다른 마감 없는 창에서 하단으로 이탈, 2.499 / 2.500 / 4.999 / 5.000 / 5.001초 뒤 복귀|미묶음 / 묶음 / 묶음 / 묶음 / 점프스케어. 모양 없이 복귀해도 두 펜과 기억한 가위, 이후 손이 없으면 제출 불가. 경고 3·긁기 4초는 복귀 즉시 해제.|
|B3 판정|첫 준비, K 이후, 결과·탐색, 다음 준비에서 3초 아래로 내림. I+8에 내려 마감 뒤 복귀. 질문·13번에 걸친 복귀|쉬는 동안 후보 없음. 입력 종료 때 미완료만 삭제한다. I 안에서 I+1 이탈→3.5 복귀→5 쾅→6.5 확정은 승리.|
|B4 판정|I 이전부터 유지 / I+3에 변경 / I+2.999에 변경 / 두 가위 종류만 변경|가장 이른 확정 I+3. 채운 순간 변경은 직전 수로 잠금, 직전 변경은 다시 3초. 가위끼리는 유지하되 새 종류가 안정될 때까지 제출 보류.|
|B5 판정|I+5에 유지 충족 / 수 없음 / 손 없음 5초. I+9.6과 9.8에 각각 새 후보, I+10 정각 안정, 소실과 10초 동시|확정 / 무벌 쾅 / 소실 종료. 마감 때 300ms 이상 안정된 현재 수는 채택, 불안정은 빈 패. 동시 소실도 시간 초과 패 한 번. I+10 이후 입력으로 결론이 변하지 않는다.|
|B6 합성|바위·보·두 가위·묶은 손·시간 초과, K 뒤 손을 바꾸거나 내림|보 패 / 보 비김 / 바위 패 / 보 승 / 빈 패. K+0.65·1.10 두 박자와 +1.55 동시 공개, 초과만 즉시 R. 라벨과 기록 동시, 첫 1.55초 동안 이전 방.|
|B7 판정|승 W, 비김 D, 패 L. W·DW·LW·DDW·DLW·LDW·LLW. DDD / LDD·DLD·DDL / LLD·LDL·DLL / LLL|승은 모두 08행. 나머지 8개는 09행, 양문 0 / 6mm / 13cm / 46cm 유지. 패는 시간 초과도 포함한다. DDL에서도 독백은 한 번. 13번 뒤 다음 연속 비김은 0에서 시작.|
|B8 합성|비김·첫 패·둘째 패 뒤 탐색 없음. 첫 패 M+2 누르고 방치 또는 M+2.5 복귀|R→다음 I는 4.65 / 6.35 / 5.45초. 탐색 시 M+7.55 / M+4.80에 I. 만료 1초 전 예고, C 복귀 전 판정 0. 드래그가 새 창으로 넘어오지 않는다.|
|B9 합성|마지막 판 비김·첫 패·둘째 패·셋째 패. 13번 탐색 없음과 만료 직전 선택|R→13번 2.75 / 5.45 / 3.95 / 6.55초. 셋째 패만 M+1.72→2.19→2.36→2.86→3.30→4.92 순서. 탐색·복귀 중 양문 간격과 등 위상 보존. 13번 뒤 기본 첫 B는 11.20초, 연장분만 늦춘다.|
|C1 판정|B 직전부터 안정 / B에 유효 수 변경 / B에 불안정, B+1.500·1.501에 안정|그 시각의 유효 수 / 바뀐 유효 수 / 채택·미응답. 도중 재검출은 마감을 연장하지 않는다.|
|C2 판정|B−0.5에 일반 소실, B+4에 첫 검출, B+5.5에 안정. 첫 검출 또는 안정만 각각 1ms 늦춤|첫 경우 유효하다. 나머지는 미응답. 하단 이탈과 구분해 재현한다. B−1.001 / −1 / −0.5부터 계속 미검출은 소실 / 미응답 / 미응답.|
|C3 판정·합성|보 세 번. 두 번째 비긴 직후 하단 이탈 후 2.50초 복귀로도 비교|첫 B까지 3초, 판정부터 2.40·1.92초. 셋째 보/보는 사유 있는 패. 하단 복귀 경로는 B+0.58 묶은 승. 비김 강조 0.65초를 추가 대기로 쓰지 않는다.|
|C4 판정|각 패 전 비김 0–2번, 각 진실 뒤 승·패·미응답. 첫 놓침이 3패째인 경로와 앞선 놓침이 있는 경로 분리|세 번째 패의 첫 놓침은 3문. 두 번째 놓침은 비연속이어도 사망. 패 뒤 비김 연속 수만 초기화. 최대 12줄 기록과 두 번째 미응답 원인 표시.|
|C5 판정·합성|질문 진입과 실제 Q 사이 지연, Q 전 클릭, Q+9.999 / 10 / 10.001에 각 선택·연타|Q 전 무시, 앞 두 시각 첫 선택만 처리, 마지막 사망. 답변 가능할 때부터 10초를 온전히 준다. 셋째의 어느 답도 answers를 3으로 만들지 않는다.|
|C6 판정|소실 4.5 또는 정확히 5초가 된 첫 미응답 → 진실 → 계속 손 없음|기본 답변 후 3.40초에 소실 0으로 재개, +6.40에 첫 B, +8.40에 점프스케어. 미응답 1 유지. 독백만 넘기면 세 시각에서 2.40씩 뺀다.|
|D1 합성|두 승리 출발 각각 공백·120/121자·한글 조합 Enter·중복 제출·미일치 질문·생략·초안 방치|유효한 한 번만 처리. 빈칸 25초 / 초안 55초 무동작이면 예고 후 생략, 입력으로 갱신. 글씨 완성 1.50초 후 계속 가능, 자동은 4.50초. 답과 경로가 항상 같고 외부 기록 없음.|
|D2 판정·합성|진실 0·1·2번, H 이전부터 접촉 또는 처음 미접촉 지속|정렬 전 0, H부터 누적 20/35/50초. 미접촉이면 6·11·16초에만 쾅, 16초에 99번. 최초 500ms 벌점과 5초 점프스케어 없음.|
|D3 판정|접촉 후 H+0.2에 이탈, 또는 유예 뒤 X에서 499 / 500 / 501ms 이탈|첫 경우 H+1.5부터 벌점. 나머지는 소급 인정 / +1 / +1, 마지막 둘은 X부터 정지. 복귀 뒤 누적 이탈은 유지한다.|
|D4 판정|유예 뒤 이탈하고 계속 밖, 기존 이탈 0·1·2회. 5초 정각에 복귀도 비교|기존 0이면 +0.5·5·10초에 한 번씩, 기존 1이면 +5, 기존 2이면 +0.5에 종료. +5 정각 복귀는 해당 벌점부터 세고 셋째면 즉시 99번.|
|D5 판정·합성|목표 정각에 이탈 / 목표 0.1초 전 이탈 후 0.2초에 복귀 / 0.5초에 복귀|즉시 성공 / 복귀 순간 소급 성공 / +1 뒤 남은 0.1초를 눌러야 성공(이전 2회면 교환). 성공음·벌점은 상호 배타적이다.|
|D6 합성|모든 끝 상태에서 입력·시계 추가, 크레딧 왕복 후 다시 하기. 재생 중 구 세션 응답·손·소리 주입|결과 고정, 메뉴 포커스 복원, 새 경고에서 이전 손·타이머·묶음·성적·입력·소리 0. 같은 탭의 열람·옵션만 유지하고 새로고침 시 첫 방문.|


<a id="review"></a>
## 9. 실기와 정상 속도 시안에서 판단할 일

**증거의 한계.** 이전 감사의 검증 범위 (`~/orca/artifacts/cctv-horror-game-fin/ux-journey-audit/REPORT.md`)는 로컬 엔진 26행 재현과 영상 표본 열람까지다. 04A 본편 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2704/04a-401/04a-main.mp4`)의 첫 입력은 영상 시작 약 19.6초, 04A 설정상 호출부터 13.46초다. 이번 설계는 호출부터 기본 18.11초로 4.65초 길다. 04C 연속본 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2736/04c-preview/04c-continuous.mp4`)은 소리가 없고 10.25초에 모의 표지를 띄운다. 3패 반복 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2736/04c-preview/04c-stage3-replay.mp4`)과 함께 빛의 기준으로만 쓴다. 이 문서는 전환·링크·참조를 대조한 인계안이다. 새 빌드·실행·실기 측정·시안 촬영 결과는 없다.

|검증 환경|입력과 관찰|판단 기준|
|---|---|---|
|합성 손 · 04A 계승|불참 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2704/04a-401/04a-absent.mp4`)과 묶기 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2704/04a-401/04a-bound.mp4`)의 조작 재현, 본편 4.4초 준비 화면과 24.6초 라벨 겹침 회귀|검은 배경 호출·누락 모델·가려진 결과 0. 첫 입력 뒤에만 묶기 가능. 변경한 시계로 재현하며 영상 절대 초를 새 기대로 쓰지 않는다.|
|실웹캠 · #401|실제 손으로 가위 두 종류, 양손잡이 각각 한 손, 다양한 방 거리와 밝기, 중앙·모서리, 하단 이탈과 옆 이탈, 장치 재연결, 눌러 둔 채 오른쪽 회전|내 눈에 보인 수와 판정·기록 일치, 반전·투영 오차와 프레임 정체 구별. 같은 검지 위치에서 회전 탓에 접촉이 풀리면 위치부터 고친다.|
|실음향 · 2708|헤드폰과 스피커에서 C·문 정면·반대편으로 고개 돌리기. 박자·톡톡·긁기·이탈·메뉴와 중단·재시작 재생. 음소거로 한 번 더|실제 문에서 들리고 시선과 함께 회전하지 않는다. 결과·접점과 음이 한 번씩 대응한다. 음소거해도 손 접촉·LED·테두리·문으로 판정과 경고를 구분한다.|
|정상 속도 · #400·401·414|한 편에서 준비→호출→첫 패→탐색→두 번째와 세 번째 패→13번→첫 B까지. 다른 편에서 3비김·묶기·11번·엔딩을 별도 확인|가속·정지 없이 결과, 문, 독백, 다음 입력을 차례로 짚을 수 있다. 손·LED·판정 라벨은 C와 좁은 창에서 확인한다. M 이전 유입, 문 양쪽 어긋남, 첫 패 글자와 빛 충돌, 복귀 뒤 등 재시작이 없다.|
|통합 성능 · 2709|실제 웹캠 추론·거울·조명·소리를 모두 켜고 화면 배율 2, 1920×1080, 데스크톱 Chrome. Windows와 개발기, 좁은 창은 조건을 분리한다.|장면별 프레임 간격과 입력 지연, 멈춤·발열·콘솔 오류를 기록한다. 04A 보고서 (`~/orca/artifacts/cctv-horror-game-fin/YEO-2704/04a-401/REPORT.md`)의 M5 Pro headless 3.5초 평균 17.47 / 17.63fps는 합성 경로 켬 / 트랙 종료다. 30Hz는 추적 설정 상한이다. 출시 하한은 합산 결과를 보고 정한다.|

### 결말별 완주 확인

[마지막 이미지와 전체 문안](player-journey.md#ends)을 기준으로 **각 행을 새 게임으로** 확인한다. 시각은 끝 상태 시작부터 첫 메뉴까지다. 첫 회 자동 재생, 같은 탭 재방문 넘김, 크레딧과 다시 하기를 전부 확인한다.

|끝 상태|필수 변형·전환행|마지막 화면과 소리, 첫 메뉴 시각|
|---|---|---|
|end-absent|1층·다른 층, 04→05|선택 층, 실제 개문과 생활음, 3.35초. 의식 설명은 여전히 처음이다.|
|end-home|일찍 승리·마지막 승리, 08→21→23|방화문 아래 빛과 두 걸음, 2.80초. 중간층 하강 안내 없음.|
|end-escape|0·1·2답과 마지막 이탈 경계, 12→22→24|오른쪽 손자국과 두 음, 3.20초. 성공 뒤 경고 없음.|
|end-swapped|셋째 양 답 19→26, 미접촉·중도 실패 25→26|진입 사유별 첫 문구와 시점 구분, 교환 후 안쪽 두드림, 2.50초. 자동 99번 7초는 별도.|
|end-death|두 번째 놓침 14, 거짓 17, 초과 18|각 원인 하나와 소등·릴레이, 2.40초. 소실 안내 없음.|
|end-jumpscare|1단계 10, 2단계 15|충격 한 번과 손자국, 2.00초. 움직임 줄이기에서도 같은 시각에 같은 안내.|

### 연희가 시안에서 판단할 질문

1. **처음과 다시 하기.** 호출 직후 스스로 타는 것을 예상하는가. 설명을 넘긴 뒤에도 첫 수를 낼 때와 안전하게 손을 내려도 되는 때를 찾는가. 불참을 본 뒤 의식 설명이 나오는가.
2. **첫 패와 승부.** 결과를 먼저 읽고 LED·실제 문 쪽 소리·거울 틈·독백으로 시선이 옮겨 가는가. ‘둘러보기’를 누른 경우와 가만히 둔 경우 각각 늘어지는 구간이 있는가. 첫 패를 세 번째 판에 배치해도 읽히는가.
3. **최고층 이후.** 13번의 숫자와 2단계 새 박자를 구분하는가. 세 번째 보·미응답과 질문의 실패 이유를 자기 말로 설명하는가. 귀신의 질문과 내가 묻는 질문의 차이를 이해하는가.
4. **버티기와 결말.** 목표를 진입 전에 기억하는가. 시선을 돌리는 중 버튼을 놓쳤다면 원인은 무엇인가. 성공음을 듣기 전과 뒤 어느 순간 손을 놓는가. 최종 문구와 소리만으로 결말의 차이를 설명하는가.

첫 회는 원작을 아는 사람과 모르는 사람을 절반씩 약 6명으로 관찰하는 제안이다. 별도 코칭 없이 한 번, 바로 재시도 한 번을 본 뒤 미도달 경로를 따로 보여 준다. 첫 플레이와 유도된 재현을 구분한다. 11번은 0답 20초를 기준으로, 나머지는 동일인에게 35↔27 또는 50↔35 중 한 쌍만 순서를 바꿔 충분히 쉬고 관찰한다. 첫 접촉·회전 중 이탈·마지막 10초의 팔 피로와 긴장을 구분한다. 웹캠 영상·좌표·자유 질문 원문을 남기지 않는다. 선택 기준은 [시안에서 정할 값](player-journey.md#open)에 따르고, 실제 결정 뒤 본문과 Linear 완료 조건을 한 번에 맞춘다.
