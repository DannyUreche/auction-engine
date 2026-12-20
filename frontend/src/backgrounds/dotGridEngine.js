// Drawing engine of the magnetic dot grid (see DotGridBackground.jsx). It knows nothing about the DOM, so it runs
// either in a Web Worker on an OffscreenCanvas (the usual case: the page's main thread never draws the background
// and a moving grid doesn't make the browser rebuild the page's frame) or, where workers can't draw, on the main
// thread with a normal canvas. The component forwards the cursor, clicks, scrolling, resizes, theme and live bids.
// The rising dust keeps the loop running, so it is only drawn in the worker (options.dust); while nothing but the
// dust moves the grid is redrawn at 20 frames per second. The look follows the site's palette (options.palette):
// the neon one runs from indigo to fuchsia with sky blue for live bids; the yellow one is a quiet print raster in one
// muted ink (black by day, yellow at night) whose dots only swell under the cursor and in the waves, in place, with
// no lines, light, dust or shooting stars over the text.

const WAVE_LIFE = 2.6 // seconds
const WAVE_SPEED = 430 // px per second
const LENS_RADIUS = 160
const INDIGO = [99, 102, 241]
const FUCHSIA = [217, 70, 239]
const SKY = [56, 189, 248]
const BLACK = [0, 0, 0]
const WHITE = [255, 255, 255]
const YELLOW = [255, 209, 0]

const rgba = ([r, g, b], a) => `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(3)})`
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

// The colours of one look: resting dots, the cursor light, the two ends of the lit-dot gradient (left -> right),
// live-bid waves, dust and shooting stars. The raster has only its ink and how strong it gets at rest and at most.
const colorsFor = (palette, dark) => {
  if (palette === 'galben') {
    const ink = dark ? YELLOW : BLACK
    const restAlpha = dark ? 0.2 : 0.16
    return { raster: true, ink, restAlpha, peakAlpha: dark ? 0.46 : 0.3, rest: rgba(ink, restAlpha) }
  }
  return {
    rest: dark ? 'rgba(165,180,252,0.2)' : 'rgba(100,116,139,0.26)',
    light: dark ? 'rgba(129,140,248,0.16)' : 'rgba(99,102,241,0.09)',
    lightEnd: 'rgba(99,102,241,0)',
    left: INDIGO,
    right: FUCHSIA,
    bid: SKY,
    dust: [SKY, FUCHSIA],
    meteors: [INDIGO, FUCHSIA],
    head: WHITE,
    strength: dark ? 1.3 : 1,
  }
}

// options: { width, height, ratio, touch, small, reduceMotion, dust, dark, palette, scrollY, makeCanvas(w, h) }
export function createDotGrid(canvas, options) {
  const { ratio, touch, reduceMotion, makeCanvas } = options
  const ctx = canvas.getContext('2d')
  // Touch screens have no cursor to play with the grid and are often slower: fewer dots, fewer frames
  const spacing = touch ? 34 : options.small ? 24 : 28
  const frameMs = 1000 / (touch ? 24 : 40)
  const raf = globalThis.requestAnimationFrame?.bind(globalThis) ?? ((callback) => setTimeout(() => callback(performance.now()), 16))
  const caf = globalThis.cancelAnimationFrame?.bind(globalThis) ?? clearTimeout
  let lastDraw = 0
  let isDark = options.dark
  let palette = options.palette
  let colors = colorsFor(palette, isDark)
  let scrollY = options.scrollY
  const base = makeCanvas(1, 1)
  const baseCtx = base.getContext('2d')
  let baseColors = null // the colours the resting grid was drawn in

  let width = 0
  let height = 0
  let count = 0
  let cols = 0
  let baseX, baseY, offX, offY, glow, posX, posY
  const setup = (w, h) => {
    width = w
    height = h
    if (!width || !height) return
    canvas.width = width * ratio
    canvas.height = height * ratio
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    cols = Math.ceil(width / spacing) + 1
    const rows = Math.ceil(height / spacing) + 2
    const startX = (width - (cols - 1) * spacing) / 2
    const startY = (height - (rows - 1) * spacing) / 2
    count = cols * rows
    baseX = new Float32Array(count)
    baseY = new Float32Array(count)
    offX = new Float32Array(count)
    offY = new Float32Array(count)
    glow = new Float32Array(count)
    posX = new Float32Array(count)
    posY = new Float32Array(count)
    for (let r = 0, i = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++, i++) {
        baseX[i] = startX + c * spacing
        baseY[i] = startY + r * spacing
      }
    }
    baseColors = null
  }
  setup(options.width, options.height)
  // The resting grid, one spacing taller above and below so the parallax shift never shows an edge
  const drawBase = () => {
    base.width = width * ratio
    base.height = (height + 2 * spacing) * ratio
    baseCtx.setTransform(ratio, 0, 0, ratio, 0, spacing * ratio)
    baseCtx.beginPath()
    for (let i = 0; i < count; i++) {
      baseCtx.moveTo(baseX[i] + 1.1, baseY[i])
      baseCtx.arc(baseX[i], baseY[i], 1.1, 0, Math.PI * 2)
    }
    baseCtx.fillStyle = colors.rest
    baseCtx.fill()
    baseColors = colors
  }

  let frame = 0
  let wakeTimer = 0
  // Start the loop again after it went to sleep
  const wake = () => {
    if (!frame) frame = raf(draw)
  }

  const mouse = { x: -9999, y: -9999, sx: -9999, sy: -9999, active: false }
  const waves = []
  const meteors = []
  const launchMeteor = (bright = false) => {
    if (reduceMotion || colors.raster) return
    // from somewhere along the top or the right edge, falling down-left
    const fromTop = Math.random() < 0.6
    const angle = Math.PI * (0.72 + Math.random() * 0.12)
    meteors.push({
      x: fromTop ? width * (0.3 + Math.random() * 0.7) : width + 20,
      y: fromTop ? -20 : height * Math.random() * 0.5,
      vx: Math.cos(angle) * (bright ? 1100 : 800),
      vy: Math.sin(angle) * (bright ? 1100 : 800),
      start: performance.now(),
      life: 1.3,
      color: bright ? colors.bid : colors.meteors[Math.floor(Math.random() * colors.meteors.length)],
    })
    if (meteors.length > 4) meteors.shift()
  }
  const wave = (x, y, strength = 1, bid = false) => {
    if (reduceMotion) return
    waves.push({ x, y, start: performance.now(), strength, color: bid ? colors.bid : null })
    if (waves.length > 6) waves.shift()
    if (bid) launchMeteor(true)
    wake()
  }
  let nextAmbient = performance.now() + 2500
  let nextMeteor = performance.now() + 4000 + Math.random() * 5000
  // Dust: a few soft specks rising slowly and swaying
  const dust = reduceMotion || !options.dust
    ? []
    : Array.from({ length: touch ? 10 : 28 }, () => ({
        x: Math.random() * (width || 1000),
        y: Math.random() * (height || 800),
        r: 0.8 + Math.random() * 1.8,
        speed: 6 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        hue: Math.random(),
      }))
  let lastTime = performance.now()
  let dustOnly = false

  let calm = true // every dot at rest on the last frame
  let lastShift = null
  const shiftFor = (y) => (reduceMotion ? 0 : -((y * 0.25) % spacing))
  const draw = (now) => {
    frame = 0
    // A background doesn't need 60 frames per second (and slow dust alone needs even fewer)
    if (now - lastDraw < (dustOnly ? 50 : frameMs)) {
      frame = raf(draw)
      return
    }
    lastDraw = now
    // A tab opened in the background can start with a 0 x 0 window: wait for a resize
    if (!width || !height) return
    const dt = Math.min(0.1, (now - lastTime) / 1000)
    lastTime = now
    const raster = colors.raster
    if (baseColors !== colors) drawBase()
    // Parallax: the grid scrolls at 25% of the page speed (wrapped to one cell, so it never runs out)
    const shiftY = shiftFor(scrollY)
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(base, 0, shiftY - spacing, width, height + 2 * spacing)
    lastShift = shiftY

    if (!reduceMotion && now > nextMeteor) {
      launchMeteor()
      nextMeteor = now + 7000 + Math.random() * 9000
    }

    if (!reduceMotion && now > nextAmbient) {
      wave(Math.random() * width, Math.random() * height, 0.55)
      nextAmbient = now + 4000 + Math.random() * 4000
    }
    for (let w = waves.length - 1; w >= 0; w--) {
      if ((now - waves[w].start) / 1000 > WAVE_LIFE) waves.splice(w, 1)
    }

    mouse.sx += (mouse.x - mouse.sx) * 0.15
    mouse.sy += (mouse.y - mouse.sy) * 0.15

    const lit = []
    const busy = mouse.active || waves.length > 0 || !calm
    calm = true
    ctx.beginPath()
    for (let i = 0; busy && i < count; i++) {
      let tx = 0
      let ty = 0
      let energy = 0
      let tint = null

      const by = baseY[i] + shiftY
      if (mouse.active) {
        const dx = baseX[i] - mouse.sx
        const dy = by - mouse.sy
        const d2 = dx * dx + dy * dy
        if (d2 < LENS_RADIUS * LENS_RADIUS) {
          const d = Math.sqrt(d2) || 1
          const f = 1 - d / LENS_RADIUS
          if (raster) {
            energy = f * f * (3 - 2 * f) // the raster swells in place, fading out softly towards the edge
          } else {
            const push = f * f * 26
            tx = (dx / d) * push
            ty = (dy / d) * push
            energy = f
          }
        }
      }
      for (const w of waves) {
        const age = (now - w.start) / 1000
        const wx = baseX[i] - w.x
        const wy = by - w.y
        const wd = Math.sqrt(wx * wx + wy * wy) || 1
        const band = Math.abs(wd - age * WAVE_SPEED)
        if (band < 46) {
          const a = (1 - band / 46) * (1 - age / WAVE_LIFE) * w.strength
          if (!raster) {
            tx += (wx / wd) * a * 11
            ty += (wy / wd) * a * 11
          }
          if (a > energy) {
            energy = a
            tint = w.color
          }
        }
      }

      offX[i] += (tx - offX[i]) * 0.2
      offY[i] += (ty - offY[i]) * 0.2
      glow[i] += (Math.min(energy, 1) - glow[i]) * 0.16
      const moved = Math.abs(offX[i]) > 0.05 || Math.abs(offY[i]) > 0.05
      if (!moved && glow[i] < 0.03) {
        offX[i] = 0
        offY[i] = 0
        continue // still drawn by the resting grid
      }
      calm = false
      const x = baseX[i] + offX[i]
      const y = by + offY[i]
      posX[i] = x
      posY[i] = y
      // hide its resting copy, then draw it where it is now
      ctx.clearRect(baseX[i] - 1.6, by - 1.6, 3.2, 3.2)
      if (glow[i] < 0.03) {
        ctx.moveTo(x + 1.1, y)
        ctx.arc(x, y, 1.1, 0, Math.PI * 2)
      } else {
        lit.push(i, x, y, tint)
      }
    }
    // Soft light that follows the cursor: after the moved dots' resting copies were cleared, so it covers those holes
    if (mouse.active && colors.light) {
      const light = ctx.createRadialGradient(mouse.sx, mouse.sy, 0, mouse.sx, mouse.sy, 300)
      light.addColorStop(0, colors.light)
      light.addColorStop(1, colors.lightEnd)
      ctx.fillStyle = light
      ctx.fillRect(mouse.sx - 300, mouse.sy - 300, 600, 600)
    }
    ctx.fillStyle = colors.rest
    ctx.fill()

    // Raster: each dot grows and darkens with its energy, in the one ink and nothing else
    if (raster) {
      ctx.fillStyle = rgba(colors.ink, 1)
      for (let k = 0; k < lit.length; k += 4) {
        const g = glow[lit[k]]
        ctx.globalAlpha = colors.restAlpha + g * (colors.peakAlpha - colors.restAlpha)
        ctx.beginPath()
        ctx.arc(lit[k + 1], lit[k + 2], 1.1 + g * 3.2, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      lit.length = 0 // drawn, so the neon lines and halos below have nothing to do
    }

    // Constellation: strongly lit neighbours (right and below) are joined by thin lines
    ctx.lineWidth = 1
    for (let k = 0; k < lit.length; k += 4) {
      const i = lit[k]
      if (glow[i] < 0.28) continue
      for (const j of [i + 1, i + cols, i + cols + 1]) {
        if (j >= count || glow[j] < 0.28 || (j === i + 1 && j % cols === 0)) continue
        const alpha = Math.min(glow[i], glow[j]) * (isDark ? 0.55 : 0.4)
        ctx.strokeStyle = rgba(mix(colors.left, colors.right, posX[i] / width), alpha)
        ctx.beginPath()
        ctx.moveTo(posX[i], posY[i])
        ctx.lineTo(posX[j], posY[j])
        ctx.stroke()
      }
    }

    // Lit dots: colour along the site gradient (left -> right), bigger and with a halo
    for (let k = 0; k < lit.length; k += 4) {
      const i = lit[k]
      const x = lit[k + 1]
      const y = lit[k + 2]
      const g = glow[i]
      const color = lit[k + 3] ?? mix(colors.left, colors.right, x / width)
      const size = 1.1 + g * 2.6
      ctx.fillStyle = rgba(color, (0.12 + g * 0.2) * colors.strength)
      ctx.beginPath()
      ctx.arc(x, y, size * 2.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = rgba(color, 0.35 + g * 0.65)
      ctx.beginPath()
      ctx.arc(x, y, size, 0, Math.PI * 2)
      ctx.fill()
    }

    // Dust rising (not in the raster, where nothing drifts over the text)
    const dusty = dust.length > 0 && !raster
    for (let s = 0; dusty && s < dust.length; s++) {
      const speck = dust[s]
      speck.y -= speck.speed * dt
      speck.phase += dt * 0.8
      if (speck.y < -10) {
        speck.y = height + 10
        speck.x = Math.random() * width
      }
      const sx = speck.x + Math.sin(speck.phase) * 12
      ctx.fillStyle = rgba(mix(colors.dust[0], colors.dust[1], speck.hue), isDark ? 0.35 : 0.22)
      ctx.beginPath()
      ctx.arc(sx, speck.y, speck.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Shooting stars: a bright head with a fading tail
    for (let m = meteors.length - 1; m >= 0; m--) {
      const meteor = meteors[m]
      const age = (now - meteor.start) / 1000
      if (age > meteor.life) {
        meteors.splice(m, 1)
        continue
      }
      const hx = meteor.x + meteor.vx * age
      const hy = meteor.y + meteor.vy * age
      const tail = 0.16
      const fade = 1 - age / meteor.life
      const gradient = ctx.createLinearGradient(hx, hy, hx - meteor.vx * tail, hy - meteor.vy * tail)
      gradient.addColorStop(0, rgba(meteor.color, (isDark ? 0.9 : 0.6) * fade))
      gradient.addColorStop(1, rgba(meteor.color, 0))
      ctx.strokeStyle = gradient
      ctx.lineWidth = 2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(hx, hy)
      ctx.lineTo(hx - meteor.vx * tail, hy - meteor.vy * tail)
      ctx.stroke()
      ctx.fillStyle = rgba(colors.head, (isDark ? 0.9 : 0.7) * fade)
      ctx.beginPath()
      ctx.arc(hx, hy, 1.8, 0, Math.PI * 2)
      ctx.fill()
    }

    // Keep going while something moves; otherwise sleep until the next ambient wave or star (or an event)
    const scrolled = shiftFor(scrollY) !== lastShift
    const moving = mouse.active || waves.length || meteors.length || !calm || scrolled
    dustOnly = !moving && dusty
    if (moving || dusty) {
      frame = raf(draw)
    } else if (!reduceMotion) {
      clearTimeout(wakeTimer)
      const next = raster ? nextAmbient : Math.min(nextAmbient, nextMeteor)
      wakeTimer = setTimeout(wake, Math.max(0, next - performance.now()))
    }
  }
  wake()

  return {
    pointer(x, y) {
      mouse.x = x
      mouse.y = y
      if (!mouse.active) {
        mouse.sx = x
        mouse.sy = y
      }
      mouse.active = true
      wake()
    },
    leave() {
      mouse.active = false
    },
    wave,
    scroll(y) {
      scrollY = y
      wake()
    },
    resize(w, h) {
      setup(w, h)
      wake()
    },
    // A theme change redraws the (otherwise sleeping) grid in the new colours
    dark(value) {
      isDark = value
      colors = colorsFor(palette, isDark)
      wake()
    },
    palette(value) {
      palette = value
      colors = colorsFor(palette, isDark)
      meteors.length = 0 // a star in flight belongs to the old look (the raster has none)
      wake()
    },
    destroy() {
      caf(frame)
      clearTimeout(wakeTimer)
      frame = -1 // never wakes again
    },
  }
}
