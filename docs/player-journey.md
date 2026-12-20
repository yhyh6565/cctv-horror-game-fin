# 미러 VN 플레이어 여정

[PRD §4–§12·§16](PRD.md#4-장면-흐름)의 분기를 플레이어 여정으로 그렸다. 입력 시간과 판정의 정본은 [PRD §12.5](PRD.md#125-1단계-판-반응)이다. 모든 갈래는 플레이어 입력과 게임 상태로 결정되며 난수는 없다. 확률을 계산하려면 실제 세션별 입력·응답 빈도가 필요하다.

## 시작과 1단계

```mermaid
flowchart TD
  Start["시작 · 경고 → 웹캠 권한 → 손 모양 확인"]
  Start --> Corridor["복도 → 엘리베이터 탑승"]
  Corridor --> Button{"혼자 움직이기 전<br/>층 버튼을 눌렀나?"}
  Button -->|예| Absent(["불참 엔딩"])
  Button -->|아니오| Prep["문이 닫히고 저절로 올라감<br/>1단계 · 판 시작"]
  Prep --> Input["낼 수 고르기<br/>최대 10초 · 같은 수 3초 유지로 조기 확정"]
  Input -->|5초까지 수 미확정| Warn["거울 손이 유리를 침 · 경고"]
  Warn -->|남은 시간에 같은 수 3초 유지| Reveal
  Warn -->|10초 순간 유효한 수 인식| Reveal
  Warn -->|10초 순간 유효한 수 없음| Timeout["시간 초과 · 패"]
  Input -->|수 확정| Reveal{"같은 박자로<br/>마지막 보에 두 손 공개"}
  Input -.->|감시 중 손 소실 5초| Lost(["점프스케어 엔딩"])
  Reveal -->|보 대 보| Draw["비김 · 층만 상승"]
  Reveal -->|바위 대 보 또는 가위 대 바위| Lose["패 · 층 상승과 실제 문·거울 문 한 단계 열림"]
  Reveal -->|묶은 가위 대 보| Win1["승 · 3번 유리창으로"]
  Timeout --> Lose
  Draw --> Continue{"최고층에 도착했나?<br/>1단계는 총 3판"}
  Lose --> Continue
  Continue -->|아직| Wait["손을 내려도 되는 대기<br/>선택: 제자리에서 둘러보기"]
  Wait -->|거울 시점 복귀| Prep
  Continue -->|3판 모두 무승| Top["13번 · 1930819F<br/>두 문의 직전 열림 폭 유지 → 2단계"]
  classDef ending fill:#642d31,color:#fff,stroke:#dc8688
  classDef next fill:#1e504f,color:#fff,stroke:#72beb8
  class Absent,Lost ending
  class Top,Win1 next
```

대결 중 거울에서 본 어두운 복도와 붉은빛을 판 사이에 실제 문 쪽으로 돌아서도 볼 수 있다. 문이 3단계로 벌어지면 붉은빛이 문턱 안쪽을 잠깐 훑는다([PRD §10](PRD.md#10-문-단계)).

1단계의 손 소실 경고는 3초에 시작한다. 입력 5초 경고와 별도의 규칙이다. 손 묶기는 화면 아래로 나갔다 돌아오는 동작이며 제안 시간은 2.5초다. 판 사이 대기와 묶기 동작이 만나는 구간은 미결이다.

## 2단계와 귀신의 질문

```mermaid
flowchart TD
  Top["13번에서 진입"]
  Top --> Wait["첫 박자 전 대기<br/>선택: 제자리에서 둘러보기"]
  Wait -->|거울 시점 복귀 · 귀신이 박자를 잡음| Beat{"박자에 맞춰 낸 수"}
  Beat -->|묶은 가위 대 보| Win2["승 · 3번 유리창으로<br/>지금까지 한 대답 횟수 0~2회 유지"]
  Beat -->|보 대 보| Ties{"연속 세 번째 비김인가?"}
  Ties -->|아니오| Fast["비김 · 다음 박자가 빨라짐"]
  Fast --> Beat
  Ties -->|예 · 귀신 판정승| Loss2["패 · 붉은 빛이 한 단계 깊어짐"]
  Beat -->|바위 대 보 또는 가위 대 바위| Loss2
  Beat -->|박자 미응답| Miss{"미응답 횟수"}
  Miss -->|첫 번째 · 경고| Loss2
  Miss -->|두 번째| Dead(["사망 엔딩"])
  Beat -.->|감시 중 손 소실 5초| Lost(["점프스케어 엔딩"])
  Loss2 --> Count{"이번 패배는 몇 번째?"}
  Count -->|1패| Q1["이름이 뭐야?"]
  Count -->|2패| Q2["생일이 언제야?"]
  Count -->|3패| Q3["지금 무서워?"]
  Q1 -->|10초 안에 진실 · 의심 독백| Beat
  Q2 -->|10초 안에 진실 · 확신 독백| Beat
  Q1 -->|거짓 또는 10초 초과| Dead
  Q2 -->|거짓 또는 10초 초과| Dead
  Q3 -->|10초 안에 무엇이든 답함| Swap(["99번 · 뒤바뀜 엔딩"])
  Q3 -->|10초 초과| Dead
  classDef ending fill:#642d31,color:#fff,stroke:#dc8688
  classDef next fill:#1e504f,color:#fff,stroke:#72beb8
  class Dead,Lost,Swap ending
  class Win2 next
```

2단계에서 손이 감지되면 1.5초 안에 수가 읽혀야 한다. 박자 후 4초까지 손이 감지되지 않으면 미응답이다. 귀신 질문과 독백 중에는 손 소실 시간을 세지 않는다. 세 번째 질문에 답하면 진실/거짓과 관계없이 뒤바뀐다.

## 유리창에서 엔딩까지

```mermaid
flowchart TD
  W1["1단계에서 승"] --> Glass["3번 · 복도 유리창"]
  W2["2단계에서 승"] --> Glass
  Glass --> Ask{"유리창에 질문할까?"}
  Ask -->|한 가지 질문| Answer["유리에 진실한 답이 나타남"]
  Ask -->|묻지 않고 떠남| Route{"어느 단계에서 이겼나?"}
  Answer --> Route
  Route -->|1단계| Stairs["10번 · 계단으로 걸어 나감"]
  Stairs --> Home(["귀가 엔딩"])
  Route -->|2단계| Hold["11번 · 열림 버튼을 검지로 누름<br/>귀신의 질문에 답한 횟수대로 버팀"]
  Hold --> ByAnswer["0회 20초 · 1회 35초 · 2회 50초"]
  ByAnswer --> Outcome{"버티기 결과"}
  Outcome -->|버틴 시간 충족| Escape(["탈출 엔딩"])
  Outcome -->|유효 이탈 누적 3회| Swap(["99번 · 뒤바뀜 엔딩"])
  Outcome -->|이탈 후 3회 전에 복귀| Resume["버틴 시간 이어서 세기"]
  Resume --> Outcome
  classDef ending fill:#642d31,color:#fff,stroke:#dc8688
  classDef safe fill:#1e504f,color:#fff,stroke:#72beb8
  class Home,Escape safe
  class Swap ending
```

열림 버튼에서 유효 이탈 1회는 버티기 시간을 멈춘다. 버튼 밖에 계속 있으면 5초마다 이탈이 추가된다. 500ms 미만 이탈은 무시하고 장면 시작 뒤 1초를 완충한다. 질문 횟수는 유리창에서 한 질문이 아니라, 2단계에서 귀신에게 답한 횟수다.

엔딩은 불참, 귀가, 탈출, 뒤바뀜, 사망, 점프스케어의 여섯 종류다. 모든 엔딩은 크레딧과 재시작으로 연결된다.
