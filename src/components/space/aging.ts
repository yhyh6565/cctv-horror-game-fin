import * as THREE from 'three'

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

function seeded(seed: number) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function texture(ctx: CanvasRenderingContext2D, srgb = true) {
  const map = new THREE.CanvasTexture(ctx.canvas)
  map.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  map.anisotropy = 8
  return map
}

/** Two periods of Metal009 in each direction; the stains span the larger 1.4 × 2 m tile. */
export function agedSteelMaps(color: HTMLImageElement, roughness: HTMLImageElement, fingerprints: HTMLImageElement) {
  const width = 1024
  const height = 1536
  const pigment = surface(width, height)
  const response = surface(width, height)
  for (const [ctx, source] of [[pigment, color], [response, roughness]] as const) {
    for (const x of [0, width / 2]) {
      for (const y of [0, height / 2]) ctx.drawImage(source, x, y, width / 2, height / 2)
    }
  }

  const random = seeded(2732)
  const weather = surface(width, height)
  // Broken boundaries and narrow gravity trails, with sparse deposits at the dried edge.
  const deposits = weather.createImageData(width, height)
  for (let i = 0; i < 71; i++) {
    const x = Math.round(50 + random() * (width - 100))
    const y = Math.round(100 + random() * (height - 200))
    const large = i % 8 === 0
    const radius = Math.round((large ? 16 : 3) + random() ** 1.9 * 29)
    const length = Math.round((large ? 36 : 12) + random() ** 1.3 * 64)
    const strength = large ? 0.55 : 0.10 + random() * 0.21
    const phase = random() * Math.PI * 2
    for (let dy = -length; dy <= length; dy++) {
      const v = dy / length
      const drift = Math.sin(v * 2.7 + phase) * 0.25 + v * 0.16
      for (let dx = -radius; dx <= radius; dx++) {
        const u = dx / radius - drift
        const uneven = 0.74 + Math.cos(dx * 0.27 + dy * 0.095 + phase) * 0.15 + Math.sin(dy * 0.39 - phase) * 0.07
        const border = (u * u + v * v) / uneven
        const patch = Math.max(0, 1 - border) ** 0.76
        const grain = random()
        const crust = Math.max(0, 1 - Math.abs(border - 0.79) * 8) * grain ** 8 * 0.48
        const index = ((y + dy) * width + x + dx) * 4
        const alpha = Math.round(255 * strength * (patch * (0.35 + grain * 0.4) + crust))
        deposits.data[index] = deposits.data[index + 1] = deposits.data[index + 2] = 255
        deposits.data[index + 3] = Math.max(alpha, deposits.data[index + 3])
      }
    }
  }
  weather.putImageData(deposits, 0, 0)
  for (let i = 0; i < 79; i++) {
    const x = 22 + random() * (width - 44)
    const y = 15 + random() * (height - 165)
    const length = 16 + random() ** 2 * 100
    const streak = weather.createLinearGradient(x, y, x, y + length)
    streak.addColorStop(0, 'transparent')
    streak.addColorStop(0.2, i % 9 === 0 ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.19)')
    streak.addColorStop(1, 'transparent')
    weather.strokeStyle = streak
    weather.lineWidth = 0.7 + random() * 2.6
    weather.beginPath()
    weather.moveTo(x, y)
    weather.quadraticCurveTo(x - 2.3, y + length * 0.57, x + 1.7, y + length)
    weather.stroke()
  }
  const stain = surface(width, height)
  stain.drawImage(weather.canvas, 0, 0)
  stain.globalCompositeOperation = 'source-in'
  stain.fillStyle = '#62594b'
  stain.fillRect(0, 0, width, height)
  pigment.drawImage(stain.canvas, 0, 0)
  response.globalAlpha = 0.33
  response.drawImage(weather.canvas, 0, 0)

  // A cropped sample from the existing fingerprint map breaks up worn wipe paths.
  const wipe = surface(220, 238)
  const fade = wipe.createRadialGradient(110, 119, 18, 110, 119, 108)
  fade.addColorStop(0, 'rgba(255,255,255,0.58)')
  fade.addColorStop(1, 'transparent')
  for (const [x, y, sx, sy] of [[187, 438, 384, 291], [675, 892, 56, 399], [407, 1196, 627, 241]]) {
    wipe.clearRect(0, 0, 220, 238)
    wipe.globalCompositeOperation = 'source-over'
    wipe.drawImage(fingerprints, sx, sy, 240, 230, 0, 0, 220, 238)
    wipe.globalCompositeOperation = 'destination-in'
    wipe.fillStyle = fade
    wipe.fillRect(0, 0, 220, 238)
    pigment.globalAlpha = 0.26
    pigment.drawImage(wipe.canvas, x, y, 260, 170)
    response.globalAlpha = 0.45
    response.drawImage(wipe.canvas, x, y, 260, 170)
  }
  const result = [texture(pigment), texture(response, false)] as const
  for (const map of result) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.repeat.set(1 / 1.4, 1 / 2)
  }
  return result
}

export function dustMap(horror: boolean) {
  const ctx = surface(256, 256)
  const image = ctx.createImageData(256, 256)
  const random = seeded(747)
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const edge = Math.min(x + 0.5, y + 0.5, 255.5 - x, 255.5 - y)
      const accumulation = 5 * Math.sin(x * 0.073 + y * 0.11)
      const deposits = 0.52 + 0.27 * Math.cos(x * 0.104 + y * 0.067) + 0.21 * Math.cos(x * 0.26 - y * 0.19)
      const height = y / 255
      const settling = 0.11 + height ** 2 * 0.89
      const width = horror ? 2 + (3 + 13 * deposits) * settling : 8 + accumulation
      const weight = Math.max(0, 1 - edge / width) ** (horror ? 1.48 : 1.7)
      const grain = random()
      const i = (y * 256 + x) * 4
      const tone = horror ? 18 : 0
      const alpha = horror ? (64 + grain ** 3 * 158) * (0.21 + 0.42 * deposits + 0.37 * settling) : 52 + grain ** 5 * 163
      image.data.set([119 + tone + 60 * grain, 113 + tone + 52 * grain, 101 + tone + 53 * grain,
        Math.round(weight * alpha)], i)
    }
  }
  ctx.putImageData(image, 0, 0)
  return texture(ctx)
}

export function buttonWearMap() {
  const ctx = surface(64, 64)
  const finish = ctx.createRadialGradient(33, 36, 0, 33, 36, 31)
  finish.addColorStop(0, '#858585')
  finish.addColorStop(0.5, '#aaaaaa')
  finish.addColorStop(1, '#ffffff')
  ctx.fillStyle = finish
  ctx.fillRect(0, 0, 64, 64)
  return texture(ctx, false)
}

export function fingerMarkMap() {
  const ctx = surface(128, 256)
  const random = seeded(443)
  // Separate atlas halves for each leaf. U≈0.49 is the bend onto the front.
  const fingers = [
    [34, 22, 99, 8, 6, 1], [58, 40, 87, 11, 4.4, 0.73], [75, 30, 63, 2, 3.8, 0.51],
    [169, 18, 74, -6, 4.4, 0.79], [191, 25, 104, -11, 5.8, 1], [211, 45, 80, -9, 3.1, 0.61],
  ]
  for (const [y, start, end, lean, width, strength] of fingers) {
    for (let i = 0; i < 340; i++) {
      const t = random()
      const x = start + t * (end - start)
      const cross = (random() + random() - 1) * width * (1.88 - t)
      const pressure = Math.sin(Math.PI * (t * 0.9 + 0.08)) * (x < 64 ? 1 : 0.86)
      const v = y + cross + t * lean + Math.sin(t * 5) * width * 0.39
      ctx.fillStyle = `rgba(${96 + Math.round(random() * 39)},${41 + Math.round(random() * 15)},31,${pressure * strength * (0.16 + random() * 0.57)})`
      ctx.beginPath()
      ctx.ellipse(x, v, 0.45 + random() * 2.4, 0.3 + random() * 1.9, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return texture(ctx)
}

