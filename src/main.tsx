import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { inject } from '@vercel/analytics'
import './index.css'
import App from './App.tsx'

const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
if (import.meta.env.PROD && !loopback) inject()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
