import { splitPoem } from './poem'
import { formatRocDate } from './roc'

export interface AmuletData {
  number: number | string
  ganzhi?: string | null
  poem?: string | null
  note?: string | null
  date?: Date
  temple?: string
}

export function cardDetails(data: AmuletData) {
  const note = Array.from(data.note?.trim().replace(/\s+/g, ' ') || '')
  return {
    number: String(data.number),
    ganzhi: data.ganzhi || '',
    poem: splitPoem(data.poem).join('\n'),
    note: note.length > 42 ? note.slice(0, 41).join('') + '…' : note.join(''),
    dateLabel: formatRocDate(data.date || new Date()),
    temple: data.temple || '籤好運・線上祈福'
  }
}
export type Card = ReturnType<typeof cardDetails>

// Only the visible inscription travels with the link. Keep it out of HTTP requests.
export function cardLink(card: Card) {
  const bytes = new TextEncoder().encode(JSON.stringify(card))
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_')
  return new URL('/amulet#' + token, import.meta.env.VITE_PUBLIC_ORIGIN || location.origin).href
}

export function readCard(hash: string): Card | null {
  if (hash.length > 3000) return null
  try {
    const raw = atob(hash.slice(1).replace(/-/g, '+').replace(/_/g, '/'))
    const value = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))))
    if (!Object.keys(cardDetails({ number: '' })).every(key => typeof value?.[key] === 'string')) return null
    return value.number && value.poem ? value : null
  } catch {
    return null
  }
}

/* 用籤號當種子的小型偽隨機。
   要的是「同一支籤每次都畫出同一張符」，所以不能用 Math.random（舊版的做舊
   缺口就是用它，同一支籤每次都不一樣）。 */
function seedFrom(number: number | string): () => number {
  let seed = 0
  for (const ch of String(number)) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647
  seed = seed || 1
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

// ── 廟宇語彙的幾個裝飾（都沿用舊版的路徑數值）──

function drawCloudMotif(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  opacity: number,
  color: string
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.strokeStyle = color
  ctx.globalAlpha = opacity
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(-40, 10)
  ctx.bezierCurveTo(-44, -4, -30, -14, -18, -10)
  ctx.bezierCurveTo(-14, -22, 4, -24, 12, -14)
  ctx.bezierCurveTo(26, -18, 40, -8, 34, 4)
  ctx.bezierCurveTo(40, 12, 32, 22, 20, 18)
  ctx.bezierCurveTo(16, 26, 2, 28, -4, 20)
  ctx.bezierCurveTo(-14, 26, -30, 20, -26, 10)
  ctx.bezierCurveTo(-32, 12, -38, 8, -40, 10)
  ctx.closePath()
  ctx.stroke()
  ctx.restore()
}

/** 燕尾脊剪影：台灣廟宇屋脊兩端向上翹起的曲線 */
function drawSwallowtailRoof(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  width: number,
  color: string,
  opacity: number
) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.globalAlpha = opacity
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(cx - width / 2 - 26, y - 46)
  ctx.quadraticCurveTo(cx - width / 2, y + 6, cx - width / 2 + 30, y)
  ctx.quadraticCurveTo(cx - width / 4, y - 16, cx, y - 8)
  ctx.quadraticCurveTo(cx + width / 4, y - 16, cx + width / 2 - 30, y)
  ctx.quadraticCurveTo(cx + width / 2, y + 6, cx + width / 2 + 26, y - 46)
  ctx.stroke()
  // 兩端翹起的燕尾尖端小點綴
  ;[cx - width / 2 - 26, cx + width / 2 + 26].forEach((px) => {
    ctx.beginPath()
    ctx.arc(px, y - 46, 3.5, 0, Math.PI * 2)
    ctx.fill()
  })
  ctx.restore()
}

/** 八卦圖騰：外八卦框 + 中央太極（示意性圖案，非嚴謹卦位排序） */
function drawBagua(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  opacity: number,
  rotation: number
) {
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + rotation
    const bx = cx + Math.cos(ang) * r
    const by = cy + Math.sin(ang) * r
    ctx.save()
    ctx.translate(bx, by)
    ctx.rotate(ang + Math.PI / 2)
    const broken = i % 2 === 0
    for (let line = 0; line < 3; line++) {
      const yy = -9 + line * 9
      if (broken) {
        ctx.beginPath()
        ctx.moveTo(-9, yy)
        ctx.lineTo(-2, yy)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(2, yy)
        ctx.lineTo(9, yy)
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.moveTo(-9, yy)
        ctx.lineTo(9, yy)
        ctx.stroke()
      }
    }
    ctx.restore()
  }
  // 中央太極
  const tr = r * 0.42
  ctx.beginPath()
  ctx.arc(cx, cy, tr, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, tr, Math.PI / 2, Math.PI * 1.5)
  ctx.fillStyle = color
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cx, cy - tr / 2, tr / 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cx, cy + tr / 2, tr / 2, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.restore()
}

/** 硃砂印章：帶做舊缺口的紅色方印，印文四字 */
function drawSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  text: string,
  rand: () => number
) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(-0.08 + (rand() - 0.5) * 0.1)
  ctx.strokeStyle = 'rgba(196,42,30,0.88)'
  ctx.lineWidth = 4
  const half = size / 2
  ctx.strokeRect(-half, -half, size, size)
  // 做舊邊緣：缺口位置由籤號決定，同一支籤永遠一樣
  for (let i = 0; i < 14; i++) {
    ctx.clearRect(-half + rand() * size, -half + rand() * size, 2 + rand() * 3, 2 + rand() * 3)
  }
  ctx.fillStyle = '#fdf3e2'
  ctx.font = `bold ${size * 0.32}px "Noto Serif TC", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const positions: [number, number][] = [
    [-half * 0.42, -half * 0.42],
    [half * 0.42, -half * 0.42],
    [-half * 0.42, half * 0.42],
    [half * 0.42, half * 0.42]
  ]
  Array.from(text).forEach((ch, i) => {
    const [px, py] = positions[i] ?? [0, 0]
    ctx.fillText(ch, px, py)
  })
  ctx.restore()
}

/** 逐字斷行（中文沒有空白可斷，只能量寬度） */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  let line = ''
  let cy = y
  let used = 1
  for (const ch of text) {
    const test = line + ch
    if (ctx.measureText(test).width > maxWidth && line) {
      if (used >= maxLines) {
        ctx.fillText(`${line.slice(0, -1)}…`, x, cy)
        return cy
      }
      ctx.fillText(line, x, cy)
      line = ch
      cy += lineHeight
      used += 1
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, x, cy)
  return cy
}

// 600 × 1066⅔ design units, exported at 1350 × 2400.
export function renderAmulet(card: Card) {
  const rand = seedFrom(card.number)
  function layer() {
    const canvas = document.createElement('canvas')
    canvas.width = 1350
    canvas.height = 2400
    const ctx = canvas.getContext('2d')!
    ctx.scale(2.25, 2.25)
    ctx.textAlign = 'center'
    return ctx
  }
  const base = layer()
  const temple = layer()
  const foil = layer()
  const ink = layer()
  const gold = '#edcb8c'
  const metal = foil.createLinearGradient(0, 0, 600, 180)
  ;['#a76a35', '#ffe8b0', '#cd944d', '#fff4cb', '#dfad65', '#ffedbc'].forEach((color, i) =>
    metal.addColorStop(i / 5, color))
  const lacquer = base.createRadialGradient(280, 212, 30, 300, 340, 760)
  lacquer.addColorStop(0, '#b33829')
  lacquer.addColorStop(.46, '#811d20')
  lacquer.addColorStop(1, '#370d17')
  base.fillStyle = lacquer
  base.fillRect(0, 0, 600, 1067)

  // Concentric wave brocade
  base.strokeStyle = '#ffd18e16'
  for (let y = 0; y < 1120; y += 24) {
    base.beginPath()
    for (let x = (y % 48) * 2; x < 680; x += 96) {
      for (let r = 6; r <= 48; r += 6) {
        base.moveTo(x - r, y)
        base.arc(x, y, r, Math.PI, 2 * Math.PI)
      }
    }
    base.stroke()
  }
  foil.strokeStyle = metal
  foil.fillStyle = metal
  foil.shadowColor = '#310710'
  foil.shadowOffsetY = 3
  foil.shadowBlur = 3
  for (const inset of [15, 24, 36]) {
    foil.lineWidth = inset === 24 ? 4 : 1
    foil.beginPath()
    foil.roundRect(inset, inset, 600 - inset * 2, 1067 - inset * 2, 30)
    foil.stroke()
  }
  for (const x of [0, 600]) {
    for (const y of [0, 1067]) {
      foil.save()
      foil.translate(x, y)
      foil.scale(x ? -1 : 1, y ? -1 : 1)
      foil.lineWidth = 2
      foil.stroke(new Path2D('M36 152V98H61V61H98V36H152 M36 120H80V80H120V36 M48 48H70V70H48Z'))
      foil.restore()
    }
  }

  // Sun disc, radiating lines and double swallowtail eaves
  temple.strokeStyle = gold
  temple.save()
  temple.translate(300, 189)
  for (let i = 0; i < 120; i++) {
    temple.rotate(Math.PI / 60)
    temple.globalAlpha = .32
    temple.beginPath()
    temple.moveTo(59, 0)
    temple.lineTo(i % 5 ? 75 : 91, 0)
    temple.stroke()
  }
  temple.restore()
  temple.fillStyle = '#f9c674'
  temple.beginPath()
  temple.arc(300, 189, 51, 0, Math.PI * 2)
  temple.fill()
  temple.fillStyle = '#741b1c'
  temple.fill(new Path2D('M130 182 Q300 133 470 182 L507 216 H93 Z'))
  for (const offset of [0, 6, 12]) {
    drawSwallowtailRoof(temple, 300, 192 + offset, 285, gold, .95)
    drawSwallowtailRoof(temple, 300, 237 + offset, 382, gold, .85)
  }
  for (const x of [146, 168, 239, 361, 432, 454]) {
    temple.strokeRect(x, 246, 5, 26)
  }
  drawCloudMotif(temple, 122, 294, .8, .58, gold)
  drawCloudMotif(temple, 478, 294, -.8, .58, gold)
  foil.font = 'bold 26px "Noto Serif TC", serif'
  foil.fillText('籤 好 運', 300, 88)
  foil.font = 'bold 44px "Noto Serif TC", serif'
  foil.fillText('數 位 平 安 符', 300, 329)
  foil.font = '25px "Noto Serif TC", serif'
  foil.fillText(['第 ' + card.number + ' 籤', card.ganzhi].filter(Boolean).join('   ·   '), 300, 381, 410)
  for (const y of [408, 717]) {
    foil.lineWidth = 1
    foil.stroke(new Path2D('M100 ' + y + 'h185m30 0h185'))
    foil.fill(new Path2D('M300 ' + (y - 7) + 'l7 7 -7 7 -7 -7Z'))
  }
  ink.fillStyle = '#fff3da'
  const lines = splitPoem(card.poem)
  const step = Math.min(62, 264 / lines.length)
  ink.font = 'bold ' + Math.min(36, step * .75) + 'px "Noto Serif TC", serif'
  lines.forEach((line, i) => ink.fillText(Array.from(line).join(' '), 300,
    575 + (i - (lines.length - 1) / 2) * step, 440))
  ink.font = '23px "Noto Serif TC", serif'
  wrapText(ink, card.note, 300, 765, 418, 34, 3)
  drawBagua(temple, 300, 912, 60, gold, .7, rand() * Math.PI)
  const wishes = ['平安如意', '守心得安', '順時而行', '福祿雙全', '諸事大吉']
  const wish = wishes[Math.floor(rand() * wishes.length)]!
  ink.fillStyle = '#951e1b'
  ink.fillRect(263, 875, 74, 74)
  drawSeal(ink, 300, 912, 68, wish, rand)
  ink.fillStyle = gold
  ink.font = '19px "Noto Serif TC", serif'
  ink.fillText(card.dateLabel, 300, 1009)

  const art = [base, temple, foil, ink].map(ctx => ctx.canvas.toDataURL())
  for (const ctx of [temple, foil, ink]) base.drawImage(ctx.canvas, 0, 0, 600, 2400 / 2.25)
  return { art, png: base.canvas.toDataURL(), wish }
}

/** 下載用的檔名 */
export function amuletFileName(data: AmuletData): string {
  return `籤好運-平安符-第${data.number}籤.png`
}
