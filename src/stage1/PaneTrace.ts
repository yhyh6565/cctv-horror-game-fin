import * as THREE from 'three'
import { MIRROR, ROOM } from '../components/space/layout'
import { PALM_PRINT_FADE_S } from '../game/config'
import { CRACK_STUDY, type StagePlayer } from './presentation'

const WIDTH = MIRROR.zMax - MIRROR.zMin
const HEIGHT = MIRROR.yMax - MIRROR.yMin
const SIZE = 768
const x = (p: THREE.Vector3) => (MIRROR.zMax - p.z) * SIZE / WIDTH
const y = (p: THREE.Vector3) => (MIRROR.yMax - p.y) * SIZE / HEIGHT
const TIPS = [4, 8, 12, 16, 20]

// This texture stays in glass coordinates even when the arm withdraws.
export class PaneTrace {
  private ctx = document.createElement('canvas').getContext('2d')!
  private texture = new THREE.CanvasTexture(this.ctx.canvas)
  mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, HEIGHT),
    new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false }))
  private stampedAt = -Infinity
  private touching = false
  private cracked = false
  private previous: number[][] = []

  constructor() {
    this.ctx.canvas.width = this.ctx.canvas.height = SIZE
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.generateMipmaps = false
    this.texture.minFilter = THREE.LinearFilter
    this.mesh.position.set(-ROOM.W / 2 + .005, (MIRROR.yMin + MIRROR.yMax) / 2, 0)
    this.mesh.rotation.y = Math.PI / 2
    this.mesh.renderOrder = 2
    this.mesh.visible = false
    this.mesh.name = 'glass-contact'
  }

  private stamp(p: THREE.Vector3, radius: number) {
    const ctx = this.ctx
    ctx.save()
    ctx.translate(x(p), y(p))
    ctx.scale(radius, radius * 1.45)
    const fog = ctx.createRadialGradient(0, 0, .12, 0, 0, 1)
    fog.addColorStop(0, '#d8dace44')
    fog.addColorStop(.68, '#dee2cc8d')
    fog.addColorStop(1, '#c8d7cf00')
    ctx.fillStyle = fog
    ctx.fillRect(-1, -1, 2, 2)
    ctx.strokeStyle = '#a9a59376'
    ctx.lineWidth = .06
    for (let r = .25; r < .97; r += .18) {
      ctx.beginPath()
      ctx.arc(0, 0, r, -2.6, .6)
      ctx.stroke()
    }
    ctx.restore()
  }

  private crack(p: THREE.Vector3) {
    const ctx = this.ctx
    ctx.strokeStyle = '#f8f6d9b3'
    ctx.lineWidth = 1
    for (const angle of [-2.8, -2, -.55, .32, 1.4, 2.5]) {
      ctx.save()
      ctx.translate(x(p), y(p))
      ctx.rotate(angle)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      for (let i = 1; i <= 11; i++) {
        const dx = i * 23
        const dy = Math.sin(angle * 10 + i * 2) * 7
        ctx.lineTo(dx, dy)
        if (i % 4 === 0) {
          ctx.lineTo(dx + 16, dy - 18)
          ctx.lineTo(dx + 52, dy - 31)
          ctx.moveTo(dx, dy)
        }
      }
      ctx.stroke()
      ctx.restore()
    }
  }

  update(points: THREE.Vector3[] | null, player: StagePlayer, gap = 1) {
    const now = player.now()
    const attack = player.view === 'end-jumpscare'
    const warning = player.state.hand.lostWarned
    const contact = points && warning && gap < .005
    const ctx = this.ctx
    if (contact || attack && points && !this.cracked && now - player.entered >= 315) {
      if (attack || !this.touching) {
        ctx.clearRect(0, 0, SIZE, SIZE)
        const palm = points[0].clone().lerp(points[9], .62)
        const scale = attack ? 3.9 : 1
        const print = (p: THREE.Vector3) => attack ? palm.clone().lerp(p, .64) : p
        this.stamp(palm, 24 * scale)
        for (const i of TIPS) {
          this.stamp(print(points[i]), 7 * scale)
          this.stamp(print(points[i - 1]), 6 * scale)
        }
        if (attack && CRACK_STUDY) this.crack(palm)
        this.cracked = attack
        this.texture.needsUpdate = true
      }
      if (!attack && player.state.hand.lostScratched && this.previous.length) {
        ctx.strokeStyle = '#efeaceb3'
        ctx.lineWidth = 1.8
        ctx.lineCap = 'round'
        TIPS.slice(1).forEach(i => {
          ctx.beginPath()
          ctx.moveTo(this.previous[i][0], this.previous[i][1])
          ctx.lineTo(x(points[i]), y(points[i]))
          ctx.stroke()
        })
        this.texture.needsUpdate = true
      }
      this.previous = points.map(p => [x(p), y(p)])
      this.stampedAt = now
    }
    this.touching = !!contact
    const opacity = attack && this.cracked ? .94 : Math.max(0, 1 - (now - this.stampedAt) / (PALM_PRINT_FADE_S * 1000))
    this.mesh.visible = opacity > 0 && (!attack || now - player.entered < 2000)
    this.mesh.material.opacity = opacity
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.texture.dispose()
  }
}
