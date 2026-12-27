import { useState } from 'react'
import { HOLD_TIME_BY_ANSWERS_S } from '../game/config'
import { GLASS_LIMIT, lengthOfQuestion } from './answerPool'
import { GLASS, type StagePlayer } from './presentation'

export function GlassQuestion({ player }: { player: StagePlayer }) {
  const [text, setText] = useState('')
  const [composing, setComposing] = useState(false)
  const { phase, secondsLeft, state } = player
  if (phase === 'walk') return <p className="duel-thought">밖이 조용하다.</p>
  if (phase === 'walk-back') return <div className="stage-caption stage-system">
    <p>{player.now() - player.phaseSince < GLASS.walkBack / 2
      ? '검지 끝으로 열림을 누르세요. 종이 울릴 때까지 그대로.'
      : `대답 ${state.answers}회 · ${HOLD_TIME_BY_ANSWERS_S[state.answers]}초 버티기 · 세 번 놓치면 끝`}</p>
  </div>
  if (phase !== 'glass') return <div className="window-continue">
    {phase === 'read' && <>
      <span className="sr-only" role="status">{player.glassAnswer}</span>
      <button className="stage-button" onClick={() => player.leaveGlass()}>계속</button>
    </>}
  </div>

  const left = GLASS_LIMIT - lengthOfQuestion(text)
  const valid = !composing && !!text.trim() && left >= 0
  return <section className="window-question" aria-labelledby="window-prompt">
    <h2 id="window-prompt">한 가지를 물을 수 있습니다. 답은 참입니다.</h2>
    <div className="window-field">
      <input aria-label="유리창에 물을 질문" autoComplete="off" spellCheck={false}
        value={text} placeholder="질문을 적으세요" aria-invalid={!composing && left < 0}
        onChange={e => {
          setText(e.target.value)
          player.editGlass(!!e.target.value.trim())
        }}
        onCompositionStart={() => setComposing(true)}
        onCompositionUpdate={() => player.editGlass(true)}
        onCompositionEnd={e => {
          setComposing(false)
          player.editGlass(!!e.currentTarget.value.trim())
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' && valid && !e.repeat && !e.nativeEvent.isComposing && e.keyCode !== 229)
            player.askGlass(text)
        }} />
      <span>{!composing && (left < 0 ? `${GLASS_LIMIT}자 안으로 줄여 주세요.` : `${left}자 남음`)}</span>
    </div>
    <button className="stage-button" disabled={!valid} onClick={() => player.askGlass(text)}>묻기</button>
    <button className="stage-link" onClick={() => player.leaveGlass()}>묻지 않고 떠난다</button>
    {secondsLeft > 0 && <div className="window-idle" role="status">
      {secondsLeft}초 뒤 묻지 않고 떠납니다. {player.hasDraft && '쓴 내용은 사라집니다.'}
      <button className="stage-link" onClick={() => player.editGlass(!!text.trim())}>계속 생각하기</button>
    </div>}
  </section>
}
