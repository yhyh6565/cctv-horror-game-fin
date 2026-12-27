/* eslint-disable react-hooks/immutability, react-refresh/only-export-components --
   R3F는 useFrame에서 three 객체를 직접 바꾸는 것이 기본 방식이라 React 컴파일러 규칙과 맞지 않는다. 시험 코드(YEO-2702) */
// 그레이박스 엘리베이터 + 유리 너머 뒤집은 방 사본 (YEO-2702 스파이크)
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CORRIDOR, DOOR, FLOOR_BUTTONS, FLOOR_INDICATOR, MIRROR, PANEL, PLAYER, RAIL, ROOM } from './dimensions'
import {
  CEILING_LIGHT,
  DOOR_MOVE_S,
  DOOR_STAGES,
  FLICKER,
  GLASS_TINT,
  GLASS_TRANSMIT,
  GLASS_TRANSMIT_FIRST,
  HAND,
  RED,
  type DoorStage,
} from './tuning'

const { W, D, H } = ROOM
const query = new URLSearchParams(location.search)
/** 시점: player(기본) · top(배치 확인) · front(문 쪽에서 본 내부 정면) · corridor(복도에서 본 문 정면) */
export const VIEW = query.get('view') ?? 'player'
/** 위에서 내려다보는 배치 확인 화면에서는 천장 조명 판을 숨긴다 */
const TOP_VIEW = VIEW === 'top'
/** hand=0이면 손 자리표시를 숨긴다(기준 그림 참고용 캡처) */
const SHOW_HAND = query.get('hand') !== '0'

/** 장면 전체가 매 프레임 읽는 값. React 상태가 아니라 ref로 둬서 다시 그리기 없이 바뀐다. */
export interface Live {
  stage: DoorStage
  /** 지금 문 틈(m) — 목표 단계로 움직이는 중일 수 있다 */
  gap: number
  gapFrom: number
  actualGap: number
  moveT: number
  flickerOn: boolean
  light: number
  /** 마우스가 정한 내 손 자리(실제 방 좌표) */
  hand: THREE.Vector3
  /** 지연을 두고 따라오는 거울 속 손 자리(방 좌표, 뒤집기 전) */
  ghost: THREE.Vector3
}

export function makeLive(stage: DoorStage, flickerOn: boolean): Live {
  return {
    stage,
    gap: DOOR_STAGES[stage].gap,
    gapFrom: DOOR_STAGES[stage].gap,
    actualGap: 0,
    moveT: 1,
    flickerOn,
    light: 1,
    hand: new THREE.Vector3(...PLAYER.hand),
    ghost: new THREE.Vector3(...PLAYER.hand),
  }
}

/** 결정적 깜박임: 같은 시각 → 같은 밝기 (판정이 아니라 연출이지만 캡처를 재현하려고 난수를 안 쓴다) */
function flicker(t: number): number {
  const wobble = 1 + FLICKER.wobble * Math.sin(t * 13.1) * Math.sin(t * 7.7 + 1.3)
  const inDip = t % FLICKER.dipEveryS < FLICKER.dipLenS
  const dip = inDip ? 1 - FLICKER.dipDepth * (0.5 + 0.5 * Math.sin(t * 90)) : 1
  return wobble * dip
}

/** 장면 시계: 문 움직임·손 지연·깜박임을 한 곳에서 갱신 */
export function LiveDriver({ live }: { live: Live }) {
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    // 문: 목표 단계까지 DOOR_MOVE_S 동안 억지로 벌어진다(걸리며 움직이는 계단 곡선)
    const target = DOOR_STAGES[live.stage].gap
    if (live.moveT < 1) {
      live.moveT = Math.min(1, live.moveT + dt / DOOR_MOVE_S)
      const s = live.moveT
      const stuttered = s + 0.06 * Math.sin(s * Math.PI * 7) * (1 - s)
      live.gap = live.gapFrom + (target - live.gapFrom) * THREE.MathUtils.clamp(stuttered, 0, 1)
    } else {
      live.gap = target
    }
    // 거울 속 손: 내 손을 지연 두고 따라온다
    const k = 1 - Math.exp(-dt / HAND.ghostLagS)
    live.ghost.lerp(live.hand, k)
    live.light = live.flickerOn ? flicker(state.clock.elapsedTime) : 1
  })
  return null
}

export function setStage(live: Live, stage: DoorStage) {
  if (stage === live.stage) return
  live.gapFrom = live.gap
  live.stage = stage
  live.moveT = 0
}

// ---------- 재질 (방마다 새로 만들지 않고 공유) ----------
const mat = {
  wall: new THREE.MeshStandardMaterial({ color: '#8d8a84', roughness: 0.55, metalness: 0.15 }),
  floor: new THREE.MeshStandardMaterial({ color: '#4a4744', roughness: 0.8 }),
  ceiling: new THREE.MeshStandardMaterial({ color: '#6b6966', roughness: 0.7 }),
  steel: new THREE.MeshStandardMaterial({ color: '#b9b7b2', roughness: 0.3, metalness: 0.8 }),
  door: new THREE.MeshStandardMaterial({ color: '#a6a39d', roughness: 0.35, metalness: 0.6 }),
  panel: new THREE.MeshStandardMaterial({ color: '#2b2a28', roughness: 0.4 }),
  /** 손잡이 아래 스테인리스 벽판 */
  kick: new THREE.MeshStandardMaterial({ color: '#9d9b96', roughness: 0.32, metalness: 0.75 }),
  /** 버튼의 붉은 불(블룸이 잡도록 1 넘게) */
  button: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a1a').multiplyScalar(2.2) }),
  /** 층수 표시등 바탕과 붉은 숫자 자리 */
  indicator: new THREE.MeshBasicMaterial({ color: '#050303' }),
  indicatorGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2010').multiplyScalar(1.6) }),
  corridorWall: new THREE.MeshStandardMaterial({ color: '#77786f', roughness: 0.9 }),
  corridorFloor: new THREE.MeshStandardMaterial({ color: '#4f4d48', roughness: 0.95 }),
  unitDoor: new THREE.MeshStandardMaterial({ color: '#3d4a44', roughness: 0.6, metalness: 0.4 }),
  tube: new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8f4ec').multiplyScalar(1.4) }),
  void: new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.BackSide }),
  black: new THREE.MeshBasicMaterial({ color: '#000000' }),
  shaftGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(RED.color).multiplyScalar(0.35) }),
  holo: new THREE.MeshBasicMaterial({ color: HAND.holoColor, wireframe: true }),
  holoFill: new THREE.MeshBasicMaterial({ color: HAND.holoColor, transparent: true, opacity: 0.12, depthWrite: false }),
  ghost: new THREE.MeshStandardMaterial({ color: HAND.ghostColor, roughness: 0.9 }),
}

/** 안쪽을 보는 평면 하나. normal 방향으로 면이 향한다 */
function Plane({
  pos,
  size,
  normal,
  material,
}: {
  pos: [number, number, number]
  size: [number, number]
  normal: 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz'
  material: THREE.Material
}) {
  const rot: [number, number, number] = {
    px: [0, Math.PI / 2, 0],
    nx: [0, -Math.PI / 2, 0],
    py: [-Math.PI / 2, 0, 0],
    ny: [Math.PI / 2, 0, 0],
    pz: [0, 0, 0],
    nz: [0, Math.PI, 0],
  }[normal] as [number, number, number]
  return (
    <mesh position={pos} rotation={rot} material={material}>
      <planeGeometry args={size} />
    </mesh>
  )
}

/** 옆벽: 거울 판 자리만 뚫린 벽. side=-1 왼쪽(+x를 봄), +1 오른쪽 */
function SideWall({ side }: { side: -1 | 1 }) {
  const x = (side * W) / 2
  const n = side === -1 ? 'px' : 'nx'
  const { zMin, zMax, yMin, yMax } = MIRROR
  const midY = (yMin + yMax) / 2
  const hY = yMax - yMin
  const f = 0.025 // 테 두께
  return (
    <group>
      {/* 손잡이 아래는 스테인리스 벽판 (결정 2026-12-18) */}
      <Plane pos={[x, yMin / 2, 0]} size={[D, yMin]} normal={n} material={mat.kick} />
      <Plane pos={[x, (yMax + H) / 2, 0]} size={[D, H - yMax]} normal={n} material={mat.wall} />
      <Plane pos={[x, midY, (-D / 2 + zMin) / 2]} size={[zMin + D / 2, hY]} normal={n} material={mat.wall} />
      <Plane pos={[x, midY, (zMax + D / 2) / 2]} size={[D / 2 - zMax, hY]} normal={n} material={mat.wall} />
      {/* 스테인리스 테 */}
      <mesh position={[x - side * 0.01, yMin, 0]} material={mat.steel}>
        <boxGeometry args={[0.02, f, zMax - zMin + f]} />
      </mesh>
      <mesh position={[x - side * 0.01, yMax, 0]} material={mat.steel}>
        <boxGeometry args={[0.02, f, zMax - zMin + f]} />
      </mesh>
      <mesh position={[x - side * 0.01, midY, zMin]} material={mat.steel}>
        <boxGeometry args={[0.02, hY, f]} />
      </mesh>
      <mesh position={[x - side * 0.01, midY, zMax]} material={mat.steel}>
        <boxGeometry args={[0.02, hY, f]} />
      </mesh>
      {/* 거울 앞 손잡이 */}
      <mesh position={[x - side * RAIL.offset, RAIL.y, 0]} rotation={[Math.PI / 2, 0, 0]} material={mat.steel}>
        <cylinderGeometry args={[RAIL.radius, RAIL.radius, zMax - zMin - 0.1, 12]} />
      </mesh>
    </group>
  )
}

/** 앞벽: 문 구멍 + 문 두 짝 + 층 버튼 패널 */
export interface GameRoom {
  floor: string
  buttonsLit: boolean
  window: boolean
}

function FrontWall({ mirror, live, game }: { mirror: boolean; live: Live; game?: GameRoom }) {
  const z = -D / 2
  const half = DOOR.width / 2
  const side = W / 2 - half
  const left = useRef<THREE.Mesh>(null)
  const right = useRef<THREE.Mesh>(null)
  const panelW = half
  useFrame((state) => {
    if (!left.current || !right.current) return
    const gap = mirror ? live.gap : live.actualGap
    const st = DOOR_STAGES[mirror ? live.stage : 0]
    // 억지로 벌어진 채 떨린다
    const t = state.clock.elapsedTime
    const shake = st.jitter * Math.sin(t * 41) * Math.sin(t * 17.3)
    const off = gap / 2 + shake
    left.current.position.x = -panelW / 2 - off
    right.current.position.x = panelW / 2 + off
    // 문짝이 살짝 비틀린다(억지로 벌린 흔적)
    const twist = mirror ? Math.min(1, gap / 0.2) * 0.02 : 0
    left.current.rotation.y = twist
    right.current.rotation.y = -twist
  })
  const pz = z + DOOR.panelInset + DOOR.panelThickness / 2
  return (
    <group>
      <Plane pos={[-(half + side / 2), H / 2, z]} size={[side, H]} normal="pz" material={mat.wall} />
      <Plane pos={[half + side / 2, H / 2, z]} size={[side, H]} normal="pz" material={mat.wall} />
      <Plane pos={[0, (DOOR.height + H) / 2, z]} size={[DOOR.width, H - DOOR.height]} normal="pz" material={mat.wall} />
      <mesh ref={left} position={[-panelW / 2, DOOR.height / 2, pz]} material={mat.door}>
        <boxGeometry args={[panelW, DOOR.height, DOOR.panelThickness]} />
      </mesh>
      <mesh ref={right} position={[panelW / 2, DOOR.height / 2, pz]} material={mat.door}>
        <boxGeometry args={[panelW, DOOR.height, DOOR.panelThickness]} />
      </mesh>
      {/* 문 틀 */}
      <mesh position={[0, DOOR.height + 0.02, z + 0.015]} material={mat.steel}>
        <boxGeometry args={[DOOR.width + 0.08, 0.04, 0.03]} />
      </mesh>
      {/* 층 버튼판 (PRD §4.1 자리). 버튼에 붉은 불 */}
      <mesh position={[PANEL.x, PANEL.y, z + 0.01]} material={mat.panel}>
        <boxGeometry args={[PANEL.w, PANEL.h, 0.02]} />
      </mesh>
      <PanelButtons lit={game?.buttonsLit ?? true} numbered={!!game} />
      {/* 문 위 층수 표시등 (13번에서 1930819F가 뜨는 곳) */}
      <FloorIndicator z={z + 0.012} facing={1} label={game?.floor} />
      {mirror && <DoorVoid live={live} />}
    </group>
  )
}

/** 버튼판의 붉은 불 버튼들. facing 1 = +z를 봄(방 안), -1 = -z(복도) */
function PanelButtons({ lit, numbered }: { lit: boolean; numbered: boolean }) {
  return <group>
    {FLOOR_BUTTONS.map(({ floor, x, y, z }) => (
      <group key={floor} position={[x, y, z]}>
        <mesh material={lit ? mat.button : mat.steel}>
          <boxGeometry args={[PANEL.buttonSize, PANEL.buttonSize, 0.006]} />
        </mesh>
        {numbered && <Readout label={String(floor)} w={PANEL.buttonSize} h={PANEL.buttonSize} color="#210805" z={0.004} />}
      </group>
    ))}
  </group>
}

function Readout({ label, w, h, color, z }: { label: string; w: number; h: number; color: string; z: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.height = 64
    canvas.width = Math.round(canvas.height * w / h)
    const ctx = canvas.getContext('2d')!
    ctx.font = 'bold 48px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(label, canvas.width / 2, 32, canvas.width - 6)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }, [label, w, h, color])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh position={[0, 0, z]}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}

/** 문 위 층수 표시등: 검은 바탕에 붉은 숫자 자리 */
function FloorIndicator({ z, facing, label }: { z: number; facing: 1 | -1; label?: string }) {
  const { y, w, h } = FLOOR_INDICATOR
  return (
    <group>
      <mesh position={[0, y, z]} material={mat.indicator}>
        <boxGeometry args={[w, h, 0.02]} />
      </mesh>
      <group position={[0, y, z + facing * 0.011]} rotation={[0, facing === 1 ? 0 : Math.PI, 0]}>
        {label ? <Readout label={label} w={w} h={h} color="#ff4b36" z={0} /> : (
          <mesh material={mat.indicatorGlow}><planeGeometry args={[w * 0.35, h * 0.55]} /></mesh>
        )}
      </group>
    </group>
  )
}

/** 바닥에 깔리는 붉은 빛 무늬: 문 쪽(v=1)이 밝고 방 안쪽으로 사라진다 */
function makeFloorRedTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const g = c.getContext('2d')!
  const img = g.createImageData(c.width, c.height)
  for (let y = 0; y < c.height; y++) {
    const along = 1 - y / (c.height - 1) // 위쪽 행 = 문 쪽
    for (let x = 0; x < c.width; x++) {
      const u = (x / (c.width - 1)) * 2 - 1
      // 문에서 멀어질수록 넓게 퍼지는 쐐기
      const spread = 0.25 + 0.75 * (1 - along)
      const across = Math.max(0, 1 - Math.abs(u) / spread)
      const v = Math.pow(along, 1.6) * across * across
      const i = (y * c.width + x) * 4
      img.data[i] = 255
      img.data[i + 1] = 255
      img.data[i + 2] = 255
      img.data[i + 3] = Math.round(v * 255)
    }
  }
  g.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 문 뒤 검은 승강로 + 붉은 빛줄기 + 방 안으로 새는 붉은 빛 (거울 속 방만) */
function DoorVoid({ live }: { live: Live }) {
  const z = -D / 2
  const floorTex = useMemo(() => makeFloorRedTexture(), [])
  const floorMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: RED.color,
        map: floorTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0,
      }),
    [floorTex],
  )
  const slitMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#000000' }), [])
  const crackMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#000000' }), [])
  const crackRef = useRef<THREE.Mesh>(null)
  const red = useMemo(() => new THREE.Color(RED.color), [])
  const lightRef = useRef<THREE.PointLight>(null)
  const floorRef = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const st = DOOR_STAGES[live.stage]
    const open = Math.min(1, live.gap / 0.46)
    slitMat.color.copy(red).multiplyScalar(RED.slitIntensity * st.red)
    // 실금(1단계): 문짝 바로 뒤의 붉은 선. 틈이 넓어지면 사라지고 검은 공간이 드러난다
    const crackFade = THREE.MathUtils.clamp(1 - (live.gap - RED.crackFadeFrom) / RED.crackFadeLen, 0, 1)
    crackMat.color.copy(red).multiplyScalar(RED.crackIntensity * st.red * crackFade)
    if (crackRef.current) {
      crackRef.current.visible = crackFade > 0 && st.red > 0
      crackRef.current.scale.x = live.gap + RED.crackLineWidth
    }
    floorMat.opacity = RED.floorAlpha * st.floorRed * Math.min(1, live.gap / 0.13)
    if (floorRef.current) floorRef.current.scale.x = 0.35 + 1.4 * open
    if (lightRef.current) lightRef.current.intensity = RED.leakLight * st.floorRed * Math.min(1, live.gap / 0.13)
  })
  const vd = DOOR.voidDepth
  return (
    <group>
      {/* 승강로: 바깥에서 보면 열린 상자(BackSide) */}
      <mesh position={[0, 0.75, z - vd / 2]} material={mat.void}>
        <boxGeometry args={[DOOR.width + 0.3, 4.5, vd]} />
      </mesh>
      {/* 깊은 곳 세로 빛줄기 — 1단계 실금으로 보이는 붉은 선 */}
      <mesh position={[0, DOOR.height / 2, z - vd + 0.02]} material={slitMat}>
        <planeGeometry args={[RED.slitWidth, DOOR.height * 1.05]} />
      </mesh>
      {/* 문짝 앞면 이음매 위 — 비스듬히 봐도 문짝 두께에 가리지 않는다 */}
      <mesh
        ref={crackRef}
        position={[0, DOOR.height / 2, z + DOOR.panelInset + DOOR.panelThickness + 0.002]}
        material={crackMat}
      >
        <planeGeometry args={[1, DOOR.height]} />
      </mesh>
      {/* 아래에서 올라오는 어두운 붉은 기운 */}
      <mesh position={[0, -1.4, z - vd / 2]} rotation={[-Math.PI / 2, 0, 0]} material={mat.shaftGlow}>
        <planeGeometry args={[DOOR.width + 0.3, vd]} />
      </mesh>
      {/* 바닥에 깔리는 붉은 빛 */}
      <mesh
        ref={floorRef}
        position={[0, 0.003, z + RED.floorLength / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={floorMat}
      >
        <planeGeometry args={[DOOR.width, RED.floorLength]} />
      </mesh>
      {/* 문짝·옆벽을 붉게 물들이는 빛. distance로 옆 칸까지 새지 않게 끊는다 */}
      <pointLight ref={lightRef} position={[0, 0.3, z + 0.12]} color={RED.color} distance={1.0} decay={2} intensity={0} />
    </group>
  )
}

/** 손 자리표시 상자. 실제 방 = 홀로그램, 거울 속 = 핏기 없는 손 */
function HandBox({ mirror, live }: { mirror: boolean; live: Live }) {
  const ref = useRef<THREE.Group>(null)
  useFrame(() => {
    if (ref.current) ref.current.position.copy(mirror ? live.ghost : live.hand)
  })
  const size = PLAYER.handSize
  return (
    <group ref={ref}>
      {mirror ? (
        <mesh material={mat.ghost}>
          <boxGeometry args={size} />
        </mesh>
      ) : (
        <>
          <mesh material={mat.holo}>
            <boxGeometry args={size} />
          </mesh>
          <mesh material={mat.holoFill}>
            <boxGeometry args={size} />
          </mesh>
        </>
      )}
    </group>
  )
}

/** 방 하나. 실제 방과 거울 속 사본이 같은 부품을 쓴다(사본은 바깥 group이 뒤집는다) */
export function Room({ mirror, live, game }: { mirror: boolean; live: Live; game?: GameRoom }) {
  const light = useRef<THREE.PointLight>(null)
  const panel = useRef<THREE.MeshStandardMaterial>(null)
  useFrame(() => {
    if (light.current) light.current.intensity = CEILING_LIGHT.intensity * live.light
    if (panel.current) panel.current.emissiveIntensity = 1.6 * live.light
  })
  return (
    <group>
      <Plane pos={[0, 0, 0]} size={[W, D]} normal="py" material={mat.floor} />
      <Plane pos={[0, H, 0]} size={[W, D]} normal="ny" material={mat.ceiling} />
      <Plane pos={[0, H / 2, D / 2]} size={[W, H]} normal="nz" material={mat.wall} />
      <SideWall side={-1} />
      <SideWall side={1} />
      <FrontWall mirror={mirror} live={live} game={game} />
      {/* 뒷벽 손잡이 */}
      <mesh position={[0, RAIL.y, D / 2 - RAIL.offset]} rotation={[0, 0, Math.PI / 2]} material={mat.steel}>
        <cylinderGeometry args={[RAIL.radius, RAIL.radius, W - 0.2, 12]} />
      </mesh>
      {/* 천장 조명 판 */}
      <mesh position={[0, H - 0.012, 0]} visible={!!game || !TOP_VIEW}>
        <boxGeometry args={[0.9, 0.02, 0.9]} />
        <meshStandardMaterial ref={panel} color="#222" emissive={CEILING_LIGHT.color} emissiveIntensity={1.6} />
      </mesh>
      <pointLight
        ref={light}
        position={[0, H - 0.15, 0]}
        color={CEILING_LIGHT.color}
        intensity={CEILING_LIGHT.intensity}
        distance={CEILING_LIGHT.distance}
        decay={2}
      />
      {!game && SHOW_HAND && <HandBox mirror={mirror} live={live} />}
    </group>
  )
}

/** 거울면 하나 = 어두운 반투명 판. 지날 때마다 빛이 곱해져 줄어든다 */
function GlassLayer({ x, transmit }: { x: number; transmit: number }) {
  const m = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: GLASS_TINT,
        transparent: true,
        opacity: 1 - transmit,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [transmit],
  )
  const { zMin, zMax, yMin, yMax } = MIRROR
  return (
    <mesh position={[x, (yMin + yMax) / 2, (zMin + zMax) / 2]} rotation={[0, Math.PI / 2, 0]} material={m}>
      <planeGeometry args={[zMax - zMin, yMax - yMin]} />
    </mesh>
  )
}

/** 거울 끝: 마지막 칸 너머를 막는 검은 판 */
function EndCap({ x, facing }: { x: number; facing: 1 | -1 }) {
  const { zMin, zMax, yMin, yMax } = MIRROR
  return (
    <mesh
      position={[x, (yMin + yMax) / 2, (zMin + zMax) / 2]}
      rotation={[0, (facing * Math.PI) / 2, 0]}
      material={mat.black}
    >
      <planeGeometry args={[zMax - zMin, yMax - yMin]} />
    </mesh>
  )
}

/** 한쪽 거울 너머 칸들. dir -1 = 왼쪽(x−), +1 = 오른쪽(x+) */
function MirrorSide({ live, copies, dir, game }: { live: Live; copies: number; dir: -1 | 1; game?: GameRoom }) {
  const items = []
  for (let k = 1; k <= copies; k++) {
    items.push(
      <group key={`r${k}`} position={[dir * k * W, 0, 0]} scale={[k % 2 === 1 ? -1 : 1, 1, 1]}>
        <Room mirror live={live} game={game} />
      </group>,
    )
    const j = k - 1
    items.push(
      <GlassLayer key={`g${k}`} x={dir * (W / 2 + j * W)} transmit={j === 0 ? GLASS_TRANSMIT_FIRST : GLASS_TRANSMIT} />,
    )
  }
  return (
    <group>
      {items}
      <EndCap x={dir * (W / 2 + copies * W)} facing={dir === -1 ? 1 : -1} />
    </group>
  )
}

/**
 * 실제 방 + 양쪽 유리 너머 거울 속 방.
 * 칸 k는 x = ∓k·W에 놓이고 홀수 칸은 x로 뒤집힌다(거울면을 k번 접은 것).
 * 오른쪽 거울은 1인칭 시점에서 등 뒤라 기본은 0칸(막힘). 문 쪽에서 본 정면(view=front)에서만 쓴다.
 */
export function Elevator({ live, copies, rightCopies, game }: { live: Live; copies: number; rightCopies: number; game?: GameRoom }) {
  return (
    <group>
      <Room mirror={false} live={live} game={game} />
      <MirrorSide live={live} copies={copies} dir={-1} game={game} />
      <MirrorSide live={live} copies={rightCopies} dir={1} game={game} />
      {(game || VIEW === 'corridor') && <Corridor game={game} />}
    </group>
  )
}

/** 엘리베이터 밖 복도(기준 그림용 시점). 실제 방 앞벽의 바깥 면 + 그늘진 복도. 그레이박스 */
function Corridor({ game }: { game?: GameRoom }) {
  const z0 = -D / 2 - 0.02
  const { length: L, width: cw, height: ch, railHeight, unitDoorEvery } = CORRIDOR
  const half = DOOR.width / 2
  const side = W / 2 - half
  const zMid = z0 - L / 2
  const doors = []
  for (let zz = z0 - 1.6; zz > z0 - L + 0.5; zz -= unitDoorEvery) {
    doors.push(
      <mesh key={zz} position={[-cw / 2 + 0.03, 1.0, zz]} material={mat.unitDoor}>
        <boxGeometry args={[0.06, 2.0, 0.9]} />
      </mesh>,
    )
  }
  return (
    <group>
      {/* 앞벽 바깥 면(문 구멍) */}
      <Plane pos={[-(half + side / 2), H / 2, z0]} size={[side, H]} normal="nz" material={mat.corridorWall} />
      <Plane pos={[half + side / 2, H / 2, z0]} size={[side, H]} normal="nz" material={mat.corridorWall} />
      <Plane pos={[0, (DOOR.height + ch) / 2, z0]} size={[DOOR.width, ch - DOOR.height]} normal="nz" material={mat.corridorWall} />
      <mesh position={[0, DOOR.height + 0.03, z0 - 0.02]} material={mat.steel}>
        <boxGeometry args={[DOOR.width + 0.12, 0.06, 0.04]} />
      </mesh>
      <FloorIndicator z={z0 - 0.012} facing={-1} label={game?.floor} />
      {/* 호출 버튼 */}
      <mesh position={[CORRIDOR.callButton[0], CORRIDOR.callButton[1], z0 - 0.01]} material={mat.panel}>
        <boxGeometry args={[0.08, 0.14, 0.02]} />
      </mesh>
      <mesh position={[CORRIDOR.callButton[0], CORRIDOR.callButton[1], z0 - 0.022]} material={mat.button}>
        <boxGeometry args={[0.03, 0.03, 0.006]} />
      </mesh>
      {/* 복도 바닥·천장·세대 쪽 벽·난간 */}
      <Plane pos={[0, 0, zMid]} size={[cw, L]} normal="py" material={mat.corridorFloor} />
      <Plane pos={[0, ch, zMid]} size={[cw, L]} normal="ny" material={mat.corridorWall} />
      <Plane pos={[-cw / 2, ch / 2, zMid]} size={[L, ch]} normal="px" material={mat.corridorWall} />
      <mesh position={[cw / 2 - 0.06, railHeight / 2, zMid]} material={mat.corridorWall}>
        <boxGeometry args={[0.12, railHeight, L]} />
      </mesh>
      {doors}
      {game?.window && (
        <group position={[0, 1.43, z0 - L + 0.03]}>
          <mesh position={[0, ch / 2 - 1.43, 0]} material={mat.corridorWall}><boxGeometry args={[cw, ch, 0.12]} /></mesh>
          <mesh position={[0, 0, 0.08]} material={mat.steel}><boxGeometry args={[1.18, 0.94, 0.05]} /></mesh>
          <mesh position={[0, 0, 0.11]}>
            <planeGeometry args={[1.1, 0.86]} />
            <meshStandardMaterial color="#829ba1" roughness={0.83} emissive="#29353a" emissiveIntensity={0.9} />
          </mesh>
          <pointLight position={[0, 0.59, 0.72]} color="#acc3ca" intensity={1.3} distance={3.6} decay={2} />
        </group>
      )}
      {/* 형광등 두 개 */}
      {[z0 - 1.2, z0 - 4.5].map((zz) => (
        <group key={zz}>
          <mesh position={[0, ch - 0.03, zz]} material={mat.tube}>
            <boxGeometry args={[0.05, 0.03, 1.1]} />
          </mesh>
          <pointLight position={[0, ch - 0.15, zz]} color="#dfeee4" intensity={1.6} distance={4.5} decay={2} />
        </group>
      ))}
    </group>
  )
}
