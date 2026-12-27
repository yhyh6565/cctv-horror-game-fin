// On the 3F landing the light comes from behind the mist. Stroke coordinates
// are in 0..9 cells. A slash lifts the fingertip, a space continues its path.
const GLYPHS: Record<string, string> = {
  돌: '71 21 23 73/52 54/14 84/26 76 77 27 29 79',
  아: '31 12 04 15 36 55 54 52 31/71 79/74 94',
  갈: '11 41 34/61 64/62 82/25 75 77 27 29 79',
  수: '51 43 14/43 74/16 86/56 59',
  있: '21 11 02 13 33 42 31 21/61 64/35 27 09/27 48/65 57 49/57 89',
  다: '51 11 17 57/71 79/74 94',
  반: '11 14 44 41/12 42/61 66/63 83/26 29 79',
  드: '72 22 26 76/18 88',
  시: '31 24 07/24 57/71 79',
  살: '31 22 04/22 44/61 64/62 82/25 75 77 27 29 79',
  잘: '01 51/31 22 04/22 44/61 64/62 82/25 75 77 27 29 79',
  너: '11 17 57/44 74/71 79',
  는: '21 24 74/15 85/27 29 79',
  거: '11 41 36 17/44 74/71 79',
  울: '41 21 12 23 63 72 61 41/14 84/54 55/26 76 77 27 29 79',
  속: '51 32 13/42 73/43 45/15 85/27 77 79',
  손: '51 32 13/42 73/43 45/15 85/27 29 79',
  을: '41 21 12 23 63 72 61 41/14 84/26 76 77 27 29 79',
  이: '31 12 04 15 36 55 54 52 31/71 79',
  겼: '01 41 34/42 72/43 73/71 74/35 27 09/27 48/65 57 49/57 89',
  '.': '27 28',
}

export function wipeAnswer(ctx: CanvasRenderingContext2D, text: string, progress: number) {
  const chars = [...text]
  const cell = (c: string) => c === ' ' ? .43 : c === '.' ? .45 : 1
  const cells = chars.reduce((sum, c) => sum + cell(c), 0)
  const size = Math.min(96, (ctx.canvas.width - 110) / cells)
  const count = chars.reduce((sum, c) => sum + (c === ' ' ? 0 : GLYPHS[c]?.split('/').length ?? 1), 0)
  let left = (ctx.canvas.width - size * cells) / 2
  let remaining = progress * count
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.fillStyle = '#102225'
  for (const [index, c] of chars.entries()) {
    if (remaining <= 0) break
    const top = 92 - size / 2 + 3 * Math.sin(index * 2.68)
    if (c !== ' ' && !GLYPHS[c]) {
      ctx.font = 'bold ' + size + 'px Batang, serif'
      ctx.fillText(c, left, top + size)
      remaining--
    }
    for (const stroke of GLYPHS[c]?.split('/') ?? []) {
      if (remaining <= 0) break
      const points = stroke.split(' ').map(([x, y]) =>
        [left + (+x + .12 * (9 - +y)) * size / 10.5, top + +y * size / 9.5])
      const stop = Math.min(remaining--, 1) * (points.length - 1)
      ctx.beginPath()
      ctx.moveTo(points[0][0], points[0][1])
      for (let j = 0; j < stop; j++) {
        const [x, y] = points[j]
        const [u, v] = points[j + 1]
        const k = Math.min(1, stop - j)
        const dx = (u - x) * k
        const dy = (v - y) * k
        ctx.quadraticCurveTo(x + dx * .47 + 1, y + dy * .47 + Math.sin(j + index), x + dx, y + dy)
      }
      ctx.shadowBlur = 4
      ctx.shadowOffsetY = 2
      ctx.shadowColor = '#ffffffcb'
      ctx.lineWidth = size * .115
      ctx.strokeStyle = '#486463a8'
      ctx.stroke()
      ctx.shadowBlur = ctx.shadowOffsetY = 0
      ctx.shadowColor = 'transparent'
      ctx.lineWidth = size * .082
      ctx.strokeStyle = '#102225ef'
      ctx.stroke()
      if (stop === points.length - 1) {
        const [x, y] = points.at(-1)!
        ctx.fillStyle = '#263f4180'
        ctx.beginPath()
        ctx.ellipse(x, y + 5, 1.8, 4.8, .1, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#e9fffc'
        ctx.fillRect(x - 1, y + 7, 2, 1.4)
      }
    }
    left += size * cell(c)
  }
}
