import { useState } from 'react'
import { StageGame } from './stage1/StageGame'
import type { Visit } from './stage1/presentation'

export default function App() {
  const [gameKey, setGameKey] = useState(0)
  const [visit] = useState<Visit>(() => ({ boarded: false, choseHand: false, heardSecond: false }))
  if (document.getElementById('entry-mobile')?.hidden === false) return null
  return <StageGame key={gameKey} visit={visit} onRetry={() => setGameKey(k => k + 1)} />
}
