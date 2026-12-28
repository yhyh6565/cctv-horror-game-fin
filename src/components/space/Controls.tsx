import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { CAR_PANEL, CORRIDOR, PANEL_BUTTONS, ROOM } from './layout'
import { SurfaceDetail, type SurfaceDetails } from './details'
import { Box, type SpaceMaterials } from './surfaces'

const SEGMENTS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg',
  '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', F: 'aefg',
}
const SEGMENT_BOUNDS = {
  a: [8, 4, 24, 5], b: [32, 9, 5, 21], c: [32, 35, 5, 21],
  d: [8, 56, 24, 5], e: [3, 35, 5, 21], f: [3, 9, 5, 21], g: [8, 30, 24, 5],
} as const

// eslint-disable-next-line react-refresh/only-export-components -- Canvas maps are used by every copy of the panel.
export function useFloorDisplay(value: string) {
  const texture = useMemo(() => {
    const surface = document.createElement('canvas')
    surface.width = 768
    surface.height = 288
    const ctx = surface.getContext('2d')!
    // A smoked lens catches the ceiling tube along the top of the recess.
    // Paint it underneath the segments so every floor has the same contrast.
    const lens = ctx.createLinearGradient(0, 0, surface.width * 0.13, surface.height)
    lens.addColorStop(0, '#322e28')
    lens.addColorStop(0.18, '#1e1b17')
    lens.addColorStop(0.55, '#140e0b')
    lens.addColorStop(1, '#100c0a')
    ctx.fillStyle = lens
    ctx.fillRect(0, 0, surface.width, surface.height)
    ctx.fillStyle = '#555147'
    ctx.fillRect(2, 2, surface.width - 4, 2)
    const letters = Array.from(value)
    const textWidth = letters.reduce((width, character) => width + (character === '1' ? 27 : 44), 0)
    const scale = Math.min(3.05, (surface.width - 86) / textWidth)
    ctx.translate((surface.width - textWidth * scale) / 2, (surface.height - 64 * scale) / 2)
    ctx.scale(scale, scale)
    let cursor = 0
    for (const letter of letters) {
      const active = SEGMENTS[letter] ?? ''
      const start = cursor - (letter === '1' ? 20 : 0)
      for (const [segment, [x, y, w, h]] of Object.entries(SEGMENT_BOUNDS)) {
        if (letter === '1' && !active.includes(segment)) continue
        ctx.fillStyle = active.includes(segment) ? '#ff4a25' : '#23110b'
        ctx.beginPath()
        ctx.roundRect(x + start, y, w, h, 1.8)
        ctx.fill()
      }
      cursor += letter === '1' ? 27 : 44
    }
    const result = new THREE.CanvasTexture(surface)
    result.colorSpace = THREE.SRGBColorSpace
    result.anisotropy = 12
    return result
  }, [value])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

const PANEL_Z = -ROOM.D / 2
const BUTTON_DEPTH = 0.01
const FLOOR_BUTTONS = Array.from({ length: 12 }, (_, i) => String(12 - i))
const COMMON_BUTTON_WEAR = new Set(['1', '2', '12'])

// eslint-disable-next-line react-refresh/only-export-components -- Shared canvas map for the panel's button labels.
export function useButtonLabels(aged = false) {
  const atlas = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 1024
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#c3ccc2'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '45px sans-serif'
    for (const [i, name] of FLOOR_BUTTONS.entries()) {
      ctx.fillText(name, i % 2 === 0 ? 133 : 379, 74 + Math.floor(i / 2) * 146)
    }
    ctx.fillText('◀▶', 256, 950)
    if (aged) {
      ctx.globalCompositeOperation = 'destination-out'
      for (const [x, y, radius] of [[224, 943, 16], [279, 956, 13]]) {
        const wear = ctx.createRadialGradient(x, y, 0, x, y, radius)
        wear.addColorStop(0, 'rgba(0,0,0,0.55)')
        wear.addColorStop(1, 'transparent')
        ctx.fillStyle = wear
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
      }
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    return texture
  }, [aged])
  useEffect(() => () => atlas.dispose(), [atlas])
  return atlas
}

const INDICATOR_LIT = new THREE.Color('#ff4223')
const INDICATOR_IDLE = new THREE.Color('#512919')

function ButtonIndicators({ flipped, litButtons }: { flipped: boolean; litButtons: readonly string[] }) {
  const lamps = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = lamps.current
    if (!mesh) return
    const matrix = new THREE.Matrix4()
    PANEL_BUTTONS.forEach(({ position: [x, y, z] }, i) => {
      const lampX = x + 0.017
      mesh.setMatrixAt(i, matrix.makeTranslation(flipped ? 2 * CAR_PANEL.x - lampX : lampX, y + 0.009, z + 0.0005))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [flipped])
  useLayoutEffect(() => {
    const mesh = lamps.current
    if (!mesh) return
    PANEL_BUTTONS.forEach(({ id }, i) => mesh.setColorAt(i, litButtons.includes(id) ? INDICATOR_LIT : INDICATOR_IDLE))
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [litButtons])
  return <instancedMesh name="panel-indicators" ref={lamps} args={[undefined, undefined, PANEL_BUTTONS.length]}>
    <planeGeometry args={[0.004, 0.004]} />
    <meshBasicMaterial toneMapped={false} />
  </instancedMesh>
}

export function CarPanel({
  materials, detail, display, labels, ledOn, litButtons, flipped, aged, onOpenButton, activeSeconds, floorChangedAt,
}: {
  materials: SpaceMaterials
  detail: SurfaceDetails
  display: THREE.Texture
  labels: THREE.Texture
  ledOn: boolean
  litButtons: readonly string[]
  flipped: boolean
  aged: boolean
  onOpenButton?: () => void
  activeSeconds?: () => number
  floorChangedAt?: number
}) {
  const bezel = useMemo(() => new RoundedBoxGeometry(...PANEL_BUTTONS[0].size, BUTTON_DEPTH - 0.0014, 1, 0.0015), [])
  useEffect(() => () => bezel.dispose(), [bezel])
  const plate = useRef<THREE.Group>(null)
  const ledMaterial = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(() => {
    if (!ledMaterial.current || !ledOn || !activeSeconds) return
    const age = floorChangedAt === undefined ? Infinity : Math.max(0, activeSeconds() - floorChangedAt)
    ledMaterial.current.color.setScalar(0.72 + 0.28 * Math.min(1, age / 0.12))
    if (plate.current) plate.current.position.y = age < 0.105 ? Math.sin(age * 80) * 0.0016 * (1 - age / 0.105) : 0
  })
  const { x, y, width, height, depth, led, open } = CAR_PANEL
  // Keep the printed inner plate within the 8 mm envelope and in front of its backing.
  const backingDepth = materials.contactWear ? depth - 0.00065 : depth
  return (
    <group ref={plate} name="car-controls">
      <SurfaceDetail at={[x, y, PANEL_Z + 0.0008]} size={[width + 0.027, height + 0.028]} material={detail.contact} />
      <Box at={[x, y, PANEL_Z + backingDepth / 2]} size={[width, height, backingDepth]} radius={0.0022} material={materials.trim} />
      <Box name="panel-inner-plate" at={[x, y, PANEL_Z + depth - 0.001]} size={[width - 0.009, height - 0.009, 0.0018]}
        material={materials.contactWear?.panel ?? materials.darkTrim} uvInMetres={false} />
      <Box at={[x, led.y, PANEL_Z + led.depth - 0.0007]}
        size={[led.width + 0.006, led.height + 0.006, 0.0008]} material={materials.liner} />
      <mesh name="interior-floor-led" position={[x, led.y, PANEL_Z + led.depth]} scale={[flipped ? -1 : 1, 1, 1]}>
        <planeGeometry args={[led.width, led.height]} />
        <meshBasicMaterial ref={ledMaterial} key={ledOn ? 'powered' : 'unpowered'} map={ledOn ? display : null}
          color={ledOn ? 'white' : '#100c0a'} toneMapped={false} />
      </mesh>
      {PANEL_BUTTONS.map(({ id: button, position: [buttonX, by] }) => {
        const bx = flipped ? 2 * x - buttonX : buttonX
        const at: [number, number, number] = [bx, by, PANEL_Z + open.depth - BUTTON_DEPTH / 2]
        const face = aged && button === 'open' ? materials.contactWear?.open ?? materials.pressedButton
          : aged && COMMON_BUTTON_WEAR.has(button) ? materials.wornButton : materials.liner
        return (
          <group key={button}>
            <mesh name={`car-button-${button}`} position={at} material={materials.trim} geometry={bezel}
              onClick={button === 'open' && onOpenButton ? (event) => { event.stopPropagation(); onOpenButton() } : undefined} />
            <Box name={`button-face-${button}`} at={[bx, by, PANEL_Z + open.depth - 0.0006]}
              size={[0.0418, 0.0278, 0.0012]} material={face} uvInMetres={false} />

          </group>
        )
      })}
      <ButtonIndicators flipped={flipped} litButtons={litButtons} />
      {!materials.contactWear && <SurfaceDetail at={[x, open.y + 0.014, PANEL_Z + depth + 0.00035]}
        size={[0.175, 0.11]} material={detail.scuff} />}
      <mesh position={[x, open.y + 0.147, PANEL_Z + open.depth + 0.0003]}
        scale={[flipped ? -1 : 1, 1, 1]}>
        <planeGeometry args={[0.178, 0.343]} />
        <meshBasicMaterial map={labels} transparent depthWrite={false} opacity={0.88} toneMapped={false} />
      </mesh>
    </group>
  )
}

export function CallPlate({
  materials, detail, lit, onCall,
}: {
  materials: SpaceMaterials
  detail: SurfaceDetails
  lit: boolean
  onCall?: () => void
}) {
  const { position: [x, y, z], size, button } = CORRIDOR.call
  return (
    <group name="call-plate">
      <SurfaceDetail at={[x, y, z + size[2] / 2 - 0.004]} size={[size[0] + 0.017, size[1] + 0.019]}
        rotation={[0, Math.PI, 0]} material={detail.contact} />
      <Box at={[x, y, z]} size={[...size]} radius={0.003} material={materials.trim} />
      <Box at={[x, y, z - size[2] / 2 - 0.00075]} radius={0.0006} size={[button + 0.005, button + 0.005, 0.0015]}
        material={materials.darkTrim} />
      <mesh name="call-button" position={[x, y, z - size[2] / 2 - 0.003]}
        onClick={onCall ? (event) => { event.stopPropagation(); onCall() } : undefined}>
        <boxGeometry args={[button, button, 0.008]} />
        <meshStandardMaterial color="#432a21" metalness={0.3} roughness={0.48}
          emissive="#fb3b1e" emissiveIntensity={lit ? 1.7 : 0.09} />
      </mesh>
    </group>
  )
}
