import { useState } from 'react'
import { DesktopNotice, StageGame } from './stage1/StageGame'
import type { Visit } from './stage1/presentation'

function mobileDevice() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
}

export default function App() {
  const [gameKey, setGameKey] = useState(0)
  const [visit] = useState<Visit>(() => ({ boarded: false, choseHand: false, heardBeat: false, explored: false }))
  if (mobileDevice()) return <DesktopNotice />
  return <StageGame key={gameKey} visit={visit} onRetry={() => setGameKey(k => k + 1)} />
}
