// Confetti pentru momentele importante (ai castigat o licitatie). Fara biblioteci: un <canvas>
// temporar peste pagina, cu ~150 de bucati colorate care cad sub gravitatie si apoi dispare.
const COLORS = ['#6366f1', '#a855f7', '#ec4899', '#f59e0b', '#10b981', '#0ea5e9']

export function launchConfetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60'
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')

  const pieces = Array.from({ length: 150 }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 200,
    y: canvas.height / 3,
    vx: (Math.random() - 0.5) * 16,
    vy: Math.random() * -14 - 4,
    size: Math.random() * 7 + 5,
    rotation: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 0.3,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  }))

  const start = performance.now()
  function frame(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (const p of pieces) {
      p.vy += 0.35 // gravitatie
      p.vx *= 0.99
      p.x += p.vx
      p.y += p.vy
      p.rotation += p.spin
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rotation)
      ctx.fillStyle = p.color
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    if (now - start < 3500) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}

// A small burst from an element (a button that just succeeded): ~28 pieces fly out of its center and fade.
// shape 'confetti' = paper strips, 'hearts' = round particles in pink tones (watch button)
export function burstFrom(element, { count = 28, shape = 'confetti' } = {}) {
  if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const rect = element.getBoundingClientRect()
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  const palette = shape === 'hearts' ? ['#f43f5e', '#ec4899', '#f472b6', '#fbbf24', '#d946ef'] : COLORS
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span')
    const angle = shape === 'hearts' ? (i / count) * Math.PI * 2 : Math.random() * Math.PI * 2
    const distance = shape === 'hearts' ? 26 + Math.random() * 12 : 50 + Math.random() * 80
    const size = shape === 'hearts' ? 6 : 5 + Math.random() * 5
    piece.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${size}px;height:${shape === 'hearts' ? size : size * 1.6}px;border-radius:${shape === 'hearts' ? '50%' : '2px'};background:${palette[i % palette.length]};pointer-events:none;z-index:70`
    document.body.appendChild(piece)
    const fall = shape === 'hearts' ? 0 : 50
    piece
      .animate(
        [
          { transform: 'translate(-50%, -50%) rotate(0deg) scale(1)', opacity: 1 },
          { transform: `translate(calc(-50% + ${Math.cos(angle) * distance}px), calc(-50% + ${Math.sin(angle) * distance + fall}px)) rotate(${Math.random() * 540}deg) scale(${shape === 'hearts' ? 0 : 1})`, opacity: 0 },
        ],
        { duration: shape === 'hearts' ? 600 : 900 + Math.random() * 500, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
      )
      .finished.then(() => piece.remove())
  }
}
