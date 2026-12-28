import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { DUEL_GLASS } from '../components/space/duelGlass'
import { ROOM } from '../components/space/layout'
import type { StagePlayer } from './presentation'

const WORDS = ['가위', '바위', '보!']
const MARK = { width: .138, height: .077, y: (1.598 + 1.521) / 2, z: (.152 + .014) / 2 }
const TEXTURE = { width: 512, height: 256 }

function paintBeat(word: string) {
  const canvas = document.createElement('canvas')
  canvas.width = TEXTURE.width
  canvas.height = TEXTURE.height
  const ctx = canvas.getContext('2d')!
  ctx.font = 'bold 198px AppleMyungjo, Batang, serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  ctx.fillText(word, canvas.width / 2, 184, 420)

  const glyph = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const index = (x: number, y: number) => (y * canvas.width + x) * 4
  const drip = Math.round(canvas.width * (word === '보!' ? .42 : .55))
  let bottom = 185
  while (bottom > 80 && glyph.data[index(drip, bottom) + 3] < 120) bottom--
  if (bottom > 80) {
    ctx.beginPath()
    ctx.moveTo(drip - 5, bottom - 1)
    ctx.bezierCurveTo(drip, bottom + 5, drip - 2, bottom + 23, drip + 3, bottom + 28)
    ctx.bezierCurveTo(drip + 7, bottom + 25, drip + 3, bottom + 9, drip + 6, bottom - 3)
    ctx.fill()
  }

  const mask = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const pixels = ctx.createImageData(canvas.width, canvas.height)
  for (let y = 1; y < canvas.height - 1; y++) {
    for (let x = 1; x < canvas.width - 1; x++) {
      const i = index(x, y)
      const alpha = mask.data[i + 3] / 255
      if (!alpha) continue
      const noise = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
      const grain = noise - Math.floor(noise)
      const streak = .5 + .5 * Math.sin(x * .67 + .22 * Math.sin(y * .045))
      const pooling = .5 + .5 * Math.sin(x * .072 + Math.cos(y * .032) * 2)
      const lip = Math.max(0, alpha - mask.data[index(x - 1, y - 1) + 3] / 255) * pooling
      const flakes = grain > .8 && streak > .82 ? .35 : 1
      pixels.data[i] = 190 + 18 * pooling + 26 * lip
      pixels.data[i + 1] = 67 + 19 * pooling + 22 * lip
      pixels.data[i + 2] = 61 + 15 * pooling + 20 * lip
      pixels.data[i + 3] = 255 * alpha * (.60 + .19 * pooling + .1 * grain) * flakes
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function DuelBeat({ player, duelGlass }: { player: StagePlayer; duelGlass: boolean }) {
  const group = useRef<THREE.Group>(null)
  const backing = useRef<THREE.MeshBasicMaterial>(null)
  const material = useRef<THREE.MeshBasicMaterial>(null)
  const textures = useRef<THREE.CanvasTexture[]>([])
  useEffect(() => {
    const maps = WORDS.map(paintBeat)
    textures.current = maps
    return () => maps.forEach(map => map.dispose())
  }, [])

  useFrame(() => {
    const duel = player.state.duel
    const map = player.phase === 'throw' && duel && !duel.showGuide && duel.phase !== 'missing-at-beat'
      ? textures.current[duel.beat] : undefined
    if (!group.current || !material.current) return
    group.current.visible = !!map
    if (!map || material.current.map === map) return
    material.current.map = map
    material.current.needsUpdate = true
    if (backing.current) {
      backing.current.map = map
      backing.current.needsUpdate = true
    }
  })

  // The coating's faint return sits at twice its apparent depth behind the front surface.
  const reflectedDepth = 2 * DUEL_GLASS.thickness / DUEL_GLASS.ior
  return <group ref={group} name="duel-glass-beat" visible={false}
    position={[-ROOM.W / 2, MARK.y, MARK.z]} rotation={[0, Math.PI / 2, 0]}>
    {duelGlass && <mesh position-z={-reflectedDepth}>
      <planeGeometry args={[MARK.width, MARK.height]} />
      <meshBasicMaterial ref={backing} color="#552823" opacity={.37} transparent depthWrite={false} toneMapped={false} />
    </mesh>}
    <mesh position-z={duelGlass ? DUEL_GLASS.pigmentLift : .005} renderOrder={DUEL_GLASS.layers.pigment}>
      <planeGeometry args={[MARK.width, MARK.height]} />
      <meshBasicMaterial ref={material} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  </group>
}
