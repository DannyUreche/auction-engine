import { useEffect, useRef } from 'react'
import { useIsDark } from '../useIsDark.js'
import { useAuctionEvents } from '../events.jsx'
import { reducedMotion, useLite } from '../perf.js'

// "Magnetic grid" background: a regular grid of small dots. Near the cursor the dots are pushed away
// (like iron filings around a magnet), light up in the site gradient and join into a little constellation of
// lines. Waves run through the grid on every click, on every live bid and, quietly, every few seconds; now and
// then a shooting star crosses the screen (always on a live bid), fine dust drifts upwards, and the grid moves a
// little slower than the page while scrolling (parallax) - so the page always feels alive.
//
// Cost: the resting grid is drawn once into an offscreen canvas and copied in one call per frame; only the dots that
// move or glow are drawn on top. With nothing moving (no cursor, waves, stars or dust) the loop stops and waits for
// the next event, so a still page costs nothing. Economy mode / reduced motion: a still grid, drawn once.

const WAVE_LIFE = 2.6 // seconds
const WAVE_SPEED = 430 // px per second
const LENS_RADIUS = 160
const INDIGO = [99, 102, 241]
const FUCHSIA = [217, 70, 239]
const SKY = [56, 189, 248]

export default function DotGridBackground() {
  const containerRef = useRef(null)
  const dark = useIsDark()
  const darkRef = useRef(dark)
  const waveRef = useRef(null)
  const wakeRef = useRef(null)
  const lite = useLite()

  useEffect(() => {
    darkRef.current = dark
  }, [dark])

  useAuctionEvents((event) => {
    if (event.type === 'bid') waveRef.current?.(Math.random() * window.innerWidth, Math.random() * window.innerHeight, 1, true)
  })

  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.className = 'absolute inset-0 h-full w-full'
    containerRef.current.appendChild(canvas)
    const ctx = canvas.getContext('2d')
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    // Touch screens have no cursor to play with the grid and are often slower: fewer dots, fewer frames
    const touch = !window.matchMedia('(hover: hover) and (pointer: fine)').matches
    const spacing = touch ? 34 : window.innerWidth < 640 ? 24 : 28
    const frameMs = 1000 / (touch ? 24 : 40)
    let lastDraw = 0
    const reduceMotion = reducedMotion()
    // Weak or reduced-motion devices: no cursor lens either, just the still grid
    const interactive = !reduceMotion
    const base = document.createElement('canvas')
    const baseCtx = base.getContext('2d')
    let baseDark = null

    let width = 0
    let height = 0
    let count = 0
    let cols = 0
    let baseX, baseY, offX, offY, glow, posX, posY
    const setup = () => {
      width = window.innerWidth
      height = window.innerHeight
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
      baseDark = null
    }
    setup()
    // The resting grid, one spacing taller above and below so the parallax shift never shows an edge
    const drawBase = (isDark) => {
      base.width = width * ratio
      base.height = (height + 2 * spacing) * ratio
      baseCtx.setTransform(ratio, 0, 0, ratio, 0, spacing * ratio)
      baseCtx.beginPath()
      for (let i = 0; i < count; i++) {
        baseCtx.moveTo(baseX[i] + 1.1, baseY[i])
        baseCtx.arc(baseX[i], baseY[i], 1.1, 0, Math.PI * 2)
      }
      baseCtx.fillStyle = isDark ? 'rgba(165,180,252,0.2)' : 'rgba(100,116,139,0.26)'
      baseCtx.fill()
      baseDark = isDark
    }

    let frame = 0
    let wakeTimer = 0
    // Start the loop again after it went to sleep
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw)
    }

    const mouse = { x: -9999, y: -9999, sx: -9999, sy: -9999, active: false }
    const waves = []
    const meteors = []
    const launchMeteor = (bright = false) => {
      if (reduceMotion) return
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
        color: bright ? SKY : Math.random() < 0.5 ? INDIGO : FUCHSIA,
      })
      if (meteors.length > 4) meteors.shift()
    }
    waveRef.current = (x, y, strength = 1, bid = false) => {
      waves.push({ x, y, start: performance.now(), strength, color: bid ? SKY : null })
      if (waves.length > 6) waves.shift()
      if (bid) launchMeteor(true)
      wake()
    }
    let nextAmbient = performance.now() + 2500
    let nextMeteor = performance.now() + 4000 + Math.random() * 5000
    // Dust: a few soft specks rising slowly and swaying
    const dust = reduceMotion
      ? []
      : Array.from({ length: touch ? 10 : 28 }, () => ({
          x: Math.random() * window.innerWidth,
          y: Math.random() * window.innerHeight,
          r: 0.8 + Math.random() * 1.8,
          speed: 6 + Math.random() * 14,
          phase: Math.random() * Math.PI * 2,
          hue: Math.random(),
        }))
    let lastTime = performance.now()

    const onMove = (event) => {
      wake()
      mouse.x = event.clientX
      mouse.y = event.clientY
      if (!mouse.active) {
        mouse.sx = mouse.x
        mouse.sy = mouse.y
      }
      mouse.active = true
    }
    const onLeave = () => {
      mouse.active = false
    }
    const onDown = (event) => waveRef.current?.(event.clientX, event.clientY, 1.2)
    if (interactive) {
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerdown', onDown)
      window.addEventListener('scroll', wake, { passive: true })
    } else {
      waveRef.current = null
    }
    const onResize = () => {
      setup()
      wake()
    }
    window.addEventListener('resize', onResize)
    document.addEventListener('mouseleave', onLeave)

    const rgba = ([r, g, b], a) => `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(3)})`
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

    let calm = true // every dot at rest on the last frame
    let lastShift = null
    const draw = (now) => {
      frame = 0
      // A background doesn't need 60 frames per second: skip frames to leave the main thread to the page
      if (now - lastDraw < frameMs) {
        frame = requestAnimationFrame(draw)
        return
      }
      lastDraw = now
      // A tab opened in the background can start with a 0 x 0 window: measure again once it has a size
      if (!width || !height) {
        setup()
        if (!width || !height) return
      }
      const isDark = darkRef.current
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now
      if (baseDark !== isDark) drawBase(isDark)
      // Parallax: the grid scrolls at 25% of the page speed (wrapped to one cell, so it never runs out)
      const shiftY = reduceMotion ? 0 : -((window.scrollY * 0.25) % spacing)
      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(base, 0, shiftY - spacing, width, height + 2 * spacing)
      lastShift = shiftY

      if (!reduceMotion && now > nextMeteor) {
        launchMeteor()
        nextMeteor = now + 7000 + Math.random() * 9000
      }

      if (!reduceMotion && now > nextAmbient) {
        waveRef.current?.(Math.random() * width, Math.random() * height, 0.55)
        nextAmbient = now + 4000 + Math.random() * 4000
      }
      for (let w = waves.length - 1; w >= 0; w--) {
        if ((now - waves[w].start) / 1000 > WAVE_LIFE) waves.splice(w, 1)
      }

      // Soft light that follows the cursor
      mouse.sx += (mouse.x - mouse.sx) * 0.15
      mouse.sy += (mouse.y - mouse.sy) * 0.15
      if (mouse.active) {
        const light = ctx.createRadialGradient(mouse.sx, mouse.sy, 0, mouse.sx, mouse.sy, 300)
        light.addColorStop(0, isDark ? 'rgba(129,140,248,0.16)' : 'rgba(99,102,241,0.09)')
        light.addColorStop(1, 'rgba(99,102,241,0)')
        ctx.fillStyle = light
        ctx.fillRect(mouse.sx - 300, mouse.sy - 300, 600, 600)
      }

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
            const push = f * f * 26
            tx = (dx / d) * push
            ty = (dy / d) * push
            energy = f
          }
        }
        for (const wave of waves) {
          const age = (now - wave.start) / 1000
          const wx = baseX[i] - wave.x
          const wy = by - wave.y
          const wd = Math.sqrt(wx * wx + wy * wy) || 1
          const band = Math.abs(wd - age * WAVE_SPEED)
          if (band < 46) {
            const a = (1 - band / 46) * (1 - age / WAVE_LIFE) * wave.strength
            tx += (wx / wd) * a * 11
            ty += (wy / wd) * a * 11
            if (a > energy) {
              energy = a
              tint = wave.color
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
      ctx.fillStyle = isDark ? 'rgba(165,180,252,0.2)' : 'rgba(100,116,139,0.26)'
      ctx.fill()

      // Constellation: strongly lit neighbours (right and below) are joined by thin lines
      ctx.lineWidth = 1
      for (let k = 0; k < lit.length; k += 4) {
        const i = lit[k]
        if (glow[i] < 0.28) continue
        for (const j of [i + 1, i + cols, i + cols + 1]) {
          if (j >= count || glow[j] < 0.28 || (j === i + 1 && j % cols === 0)) continue
          const alpha = Math.min(glow[i], glow[j]) * (isDark ? 0.55 : 0.4)
          ctx.strokeStyle = rgba(mix(INDIGO, FUCHSIA, posX[i] / width), alpha)
          ctx.beginPath()
          ctx.moveTo(posX[i], posY[i])
          ctx.lineTo(posX[j], posY[j])
          ctx.stroke()
        }
      }

      // Lit dots: color along the site gradient (left -> right), bigger and with a halo
      for (let k = 0; k < lit.length; k += 4) {
        const i = lit[k]
        const x = lit[k + 1]
        const y = lit[k + 2]
        const g = glow[i]
        const color = lit[k + 3] ?? mix(INDIGO, FUCHSIA, x / width)
        const size = 1.1 + g * 2.6
        ctx.fillStyle = rgba(color, (0.12 + g * 0.2) * (isDark ? 1.3 : 1))
        ctx.beginPath()
        ctx.arc(x, y, size * 2.6, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = rgba(color, 0.35 + g * 0.65)
        ctx.beginPath()
        ctx.arc(x, y, size, 0, Math.PI * 2)
        ctx.fill()
      }

      // Dust rising
      for (const speck of dust) {
        speck.y -= speck.speed * dt
        speck.phase += dt * 0.8
        if (speck.y < -10) {
          speck.y = height + 10
          speck.x = Math.random() * width
        }
        const sx = speck.x + Math.sin(speck.phase) * 12
        ctx.fillStyle = rgba(mix(SKY, FUCHSIA, speck.hue), isDark ? 0.35 : 0.22)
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
        ctx.fillStyle = rgba([255, 255, 255], (isDark ? 0.9 : 0.7) * fade)
        ctx.beginPath()
        ctx.arc(hx, hy, 1.8, 0, Math.PI * 2)
        ctx.fill()
      }

      // Keep going while something moves; otherwise sleep until the next ambient wave or star (or an event)
      const scrolled = !reduceMotion && -((window.scrollY * 0.25) % spacing) !== lastShift
      if (mouse.active || waves.length || meteors.length || dust.length || !calm || scrolled) {
        frame = requestAnimationFrame(draw)
      } else if (!reduceMotion) {
        clearTimeout(wakeTimer)
        wakeTimer = setTimeout(wake, Math.max(0, Math.min(nextAmbient, nextMeteor) - performance.now()))
      }
    }
    wakeRef.current = wake
    wake()

    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(wakeTimer)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', wake)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('mouseleave', onLeave)
      waveRef.current = null
      wakeRef.current = null
      canvas.remove()
    }
  }, [lite])

  // A theme change redraws the (otherwise sleeping) grid in the new colours
  useEffect(() => {
    wakeRef.current?.()
  }, [dark])

  return <div ref={containerRef} className="absolute inset-0" />
}
