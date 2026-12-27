import { useLayoutEffect } from 'react'
import type { WebcamStage } from '../spikes/hand/handInput'

export type EntryFailure = { stage: WebcamStage | 'space' | 'render'; name: string }

// Keep the HTML manual mounted so loading the game cannot restart its reveal.
export function useEntryManual(show: boolean, ready: boolean, start: () => void, checkSound: () => Promise<boolean>) {
  useLayoutEffect(() => {
    const entry = document.getElementById('entry-screen')
    const button = document.querySelector<HTMLButtonElement>('#boot-start')
    const status = document.getElementById('boot-status')
    if (!entry || !button || !status) return
    entry.removeAttribute('data-booting')
    entry.hidden = !show
    button.disabled = !ready
    button.hidden = false
    document.getElementById('boot-reload')?.setAttribute('hidden', '')
    status.textContent = ready ? '게임을 시작할 수 있습니다.' : '복도를 불러오는 중…'
    status.classList.toggle('sr-only', ready)
  }, [show, ready])

  useLayoutEffect(() => {
    const button = document.getElementById('boot-start')
    const sound = document.querySelector<HTMLButtonElement>('#entry-sound')
    if (!button || !sound) return
    let active = true
    async function playSample() {
      const audible = await checkSound()
      if (active && sound) sound.textContent = audible ? '소리 확인' : '소리 다시 켜기'
    }
    sound.disabled = false
    button.addEventListener('click', start)
    sound.addEventListener('click', playSample)
    return () => {
      active = false
      button.removeEventListener('click', start)
      sound.removeEventListener('click', playSample)
    }
  }, [start, checkSound])
}

const RESOURCE_FAILURES = {
  space: { title: '복도를 불러오지 못했습니다.', action: '복도 다시 불러오기' },
  render: { title: '3D 화면을 열 수 없습니다.', action: '3D 화면 다시 열기' },
  model: { title: '손 인식 파일을 불러오지 못했습니다.', action: '손 인식 다시 준비' },
} as const

export function entryFailure({ name, stage }: EntryFailure): { title: string; detail?: string; action: string } {
  if (stage === 'space' || stage === 'render' || stage === 'model') return RESOURCE_FAILURES[stage]
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError')
    return { title: '카메라 사용이 막혀 있습니다.', detail: '사이트의 카메라 권한을 허용한 뒤 다시 시도해 주세요.', action: '권한 다시 요청' }
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return { title: '카메라를 찾지 못했습니다.', detail: '연결을 확인해 주세요.', action: '다시 연결' }
  if (stage === 'stream') return { title: '카메라 연결이 끊겼습니다.', action: '다시 연결' }
  return { title: '카메라를 열 수 없습니다.', detail: '사용 중인 앱을 닫고 다시 시도해 주세요.', action: '다시 연결' }
}
