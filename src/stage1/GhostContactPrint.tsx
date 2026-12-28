import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { DUEL_GLASS } from '../components/space/duelGlass'
import { FULL_PAD_INDENT } from '../spikes/hand/palmContact'
import { contactOpacity, pigmentReleaseAt, type DuelContactGlass } from './contactPigment'
import type { StagePlayer } from './presentation'

const PIGMENT = { pixels: 256, lightTouch: .10 }
type PrintSize = { width: number; height: number }

function createTransfer() {
  const canvas = document.createElement('canvas')
  const n = canvas.width = canvas.height = PIGMENT.pixels
  // Paint and read the small mask on the CPU without waiting for the 3D GPU queue.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace

  // A broken film of pigment. The actual silhouette and density come from the skin.
  const pigment = ctx.createImageData(n, n).data
  let seed = 831
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const grain = seed / 0x100000000
      const tide = Math.sin(.12*x + 1.8*Math.sin(.08*y)) * Math.cos(.075*y + .032*x)
      const ridge = .5 + .5*Math.sin(.82*x + .28*y + 4*Math.sin(.049*y) + 1.1*Math.cos(.083*x))
      const wet = THREE.MathUtils.smoothstep(tide + .52*grain, -.35, .68)
      const i = 4 * (y*n+x)
      pigment[i] = 91 + 42*grain
      pigment[i+1] = 10 + 8*grain
      pigment[i+2] = 23 + 9*grain
      pigment[i+3] = 255 * (.10 + .90*wet) * (.27 + .73*ridge)
    }
  }

  function stamp(skin: THREE.SkinnedMesh, pane: THREE.Object3D, backZ: number, size: PrintSize) {
    const index = skin.geometry.index
    if (!index) return null
    pane.updateWorldMatrix(true, true)
    skin.updateMatrixWorld(true)
    const toPane = new THREE.Matrix4().copy(pane.matrixWorld).invert().multiply(skin.matrixWorld)
    const point = new THREE.Vector3()
    const count = skin.geometry.attributes.position.count
    const vertices = new Float32Array(count*3)
    const bounds = new THREE.Box2()
    const pad = new THREE.Vector2()
    for (let i = 0; i < count; i++) {
      skin.getVertexPosition(i, point).applyMatrix4(toPane)
      const indent = point.z - backZ
      vertices[3*i] = point.x
      vertices[3*i+1] = point.y
      vertices[3*i+2] = indent
      if (indent > 0) bounds.expandByPoint(pad.set(point.x, point.y))
    }
    if (bounds.isEmpty()) return null
    const centre = bounds.getCenter(new THREE.Vector2())
    const layers = Array.from({ length: 8 }, () => new Path2D())
    let touching = false
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i)*3, b = index.getX(i+1)*3, c = index.getX(i+2)*3
      // All three vertices flatten at the pane. A lifted edge leaves no ink.
      if (Math.min(vertices[a+2], vertices[b+2], vertices[c+2]) <= 0) continue
      const pressure = THREE.MathUtils.smoothstep((vertices[a+2]+vertices[b+2]+vertices[c+2])/3, 0, FULL_PAD_INDENT)
      const path = layers[Math.round(pressure*(layers.length-1))]
      const ax = vertices[a], ay = vertices[a+1], bx = vertices[b], by = vertices[b+1]
      const cx = vertices[c], cy = vertices[c+1]
      const forward = (bx-ax)*(cy-ay) - (by-ay)*(cx-ax) >= 0
      path.moveTo(ax, ay)
      path.lineTo(forward ? bx : cx, forward ? by : cy)
      path.lineTo(forward ? cx : bx, forward ? cy : by)
      path.closePath()
      touching = true
    }
    if (!touching) return null
    ctx.clearRect(0, 0, n, n)
    ctx.save()
    ctx.translate(n/2, n/2)
    ctx.scale(n/size.width, -n/size.height)
    ctx.translate(-centre.x, -centre.y)
    layers.forEach((path, i) => {
      const density = THREE.MathUtils.lerp(PIGMENT.lightTouch, 1, i / (layers.length - 1))
      ctx.fillStyle = `rgba(255,255,255,${density})`
      ctx.fill(path)
    })
    ctx.restore()
    const film = ctx.getImageData(0, 0, n, n)
    // A small wet rim catches light on one side of a pressed patch.
    // Read the next row before overwriting it, and keep every texel inside the mask.
    for (let i = 0; i < film.data.length; i += 4) {
      const cover = film.data[i+3]
      if (!cover) continue
      const neighbour = film.data[i+4*n+3] ?? 0
      const rim = Math.max(0, cover-neighbour) / 255
      film.data[i] = pigment[i] + 63*rim
      film.data[i+1] = pigment[i+1] + 75*rim
      film.data[i+2] = pigment[i+2] + 65*rim
      film.data[i+3] = cover * pigment[i+3] / 255
    }
    ctx.putImageData(film, 0, 0)
    texture.needsUpdate = true
    return centre
  }
  return { texture, stamp }
}

export function GhostContactPrint({ player, glass, size }: { player: StagePlayer; glass: RefObject<DuelContactGlass>; size: PrintSize }) {
  const plane = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>(null)
  const transfer = useMemo(() => createTransfer(), [])
  const mark = useRef({ contact: -Infinity, nextTry: 0, peak: 0 })
  useEffect(() => () => transfer.texture.dispose(), [transfer])

  // Registered after GhostHand so the stamped mesh has this frame's bone pose.
  useFrame(() => {
    const mesh = plane.current
    if (!mesh?.parent || player.paused) return
    const state = mark.current
    const now = player.now()
    const { contactAt, escapeAt, pressure } = glass.current
    if (contactAt === null || escapeAt === null || now < state.contact) {
      state.contact = -Infinity
      state.nextTry = 0
      state.peak = 0
      mesh.material.opacity = 0
      mesh.visible = false
      return
    }
    const detached = player.phase === 'change' || (player.showsResult && player.round?.outcome === 'win')
    const released = pigmentReleaseAt(escapeAt, detached ? player.phaseSince : null)
    if (now < released && contactAt !== state.contact && pressure > 0 && now >= state.nextTry) {
      const pane = mesh.parent
      let skin: THREE.SkinnedMesh | undefined
      pane.traverseVisible(child => {
        if (child instanceof THREE.SkinnedMesh && child.material.name === 'ghost_skin_look') skin = child
      })
      const centre = skin && transfer.stamp(skin, pane, -glass.current.thickness, size)
      state.nextTry = now + 100
      if (centre) {
        mesh.position.set(centre.x, centre.y, -glass.current.thickness + DUEL_GLASS.pigmentLift)
        state.contact = contactAt
        state.peak = 0
      }
    }
    if (contactAt !== state.contact) { mesh.visible = false; return }
    mesh.material.opacity = contactOpacity(now, contactAt, released, pressure, state.peak)
    state.peak = Math.max(state.peak, mesh.material.opacity)
    mesh.visible = mesh.material.opacity > .001
  })
  return <mesh ref={plane} name="ghost-blood-on-back-glass" visible={false}>
    <planeGeometry args={[size.width, size.height]} />
    <meshBasicMaterial map={transfer.texture} opacity={0} transparent depthWrite={false} />
  </mesh>
}
