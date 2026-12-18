// 손 스파이크 진입점 (YEO-2701). 앱 빌드(index.html)에는 들어가지 않는다.
import { createRoot } from 'react-dom/client'
import { SpikeApp } from './SpikeApp'

createRoot(document.getElementById('root')!).render(<SpikeApp />)
