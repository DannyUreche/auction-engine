import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { formatPrice } from '../api.js'
import { findCategory, useCategories } from '../categories.js'
import { CategoryIcon, Icon } from '../components/icons.jsx'
import ItemImage from '../components/ItemImage.jsx'
import { useT } from '../i18n.jsx'
import { afterLoadIdle, reducedMotion, useLite } from '../perf.js'

// "Showcase" hero: the real active auctions as cards on a 3D carousel (CSS 3D transforms, no WebGL).
// It spins slowly, follows the cursor, can be dragged, and every 10-15 s (or when an item gets a live bid)
// one card turns to the front and pops out with its price. Clicking a card opens the item.

const PLACEHOLDER_CODES = ['TELEFOANE_GADGETURI', 'CALCULATOARE_BIROTICA', 'IMBRACAMINTE_INCALTAMINTE', 'TURISM_DIVERTISMENT', 'SPORT_SANATATE', 'TRANSPORT']
// Auto-rotation: 0.09 degrees per frame at 60 fps, i.e. one full turn in about 67 s
const CRUISE_STEP = 0.09
const CRUISE_MS = (360 / CRUISE_STEP / 60) * 1000

function ShowcaseScene({ items, onLiveBid }) {
  const t = useT()
  const navigate = useNavigate()
  const categories = useCategories()
  const stageRef = useRef(null)
  const ringRef = useRef(null)
  const veilRefs = useRef([])
  const [featured, setFeatured] = useState(null)
  const [compact, setCompact] = useState(() => window.innerWidth < 640)

  // At least 6 cards so the ring looks full (repeat the items if there are few)
  const cards = useMemo(() => {
    const list = (items ?? []).slice(0, 10)
    if (list.length === 0) return PLACEHOLDER_CODES.map((code) => ({ placeholder: true, category: code, name: 'Obiectul tau aici' }))
    const result = []
    while (result.length < Math.max(6, list.length)) result.push(...list)
    return result.slice(0, Math.max(6, list.length))
  }, [items])
  const cardsRef = useRef(cards)
  useEffect(() => {
    cardsRef.current = cards
  }, [cards])

  const count = cards.length
  const stepDeg = 360 / count
  const width = compact ? 118 : 158
  const height = compact ? 166 : 218
  const radius = Math.round(width / 2 / Math.tan(Math.PI / count) + (compact ? 24 : 42))
  const lite = useLite()
  const state = useRef({ angle: 0, velocity: 0, tiltX: -6, tiltY: 0, targetTiltX: -6, targetTiltY: 0, target: null, dragging: false, lastX: 0, moved: 0, downCard: null })

  // Featured card: rotate it to the front, pop it out for a few seconds
  const featureRef = useRef(null)
  useEffect(() => {
    const st = state.current
    let releaseTimer
    let featureTimer
    featureRef.current = (index) => {
      clearTimeout(releaseTimer)
      setFeatured(index)
      turnRef.current((angle) => angle + ((((-index * stepDeg - angle) % 360) + 540) % 360) - 180)
      releaseTimer = setTimeout(() => {
        setFeatured(null)
        st.target = null
        kickRef.current()
      }, 4500)
    }
    const schedule = (delay) => {
      featureTimer = setTimeout(() => {
        featureRef.current(Math.floor(Math.random() * cardsRef.current.length))
        schedule(10000 + Math.random() * 5000)
      }, delay)
    }
    if (!reducedMotion()) schedule(3000)
    onLiveBid.current = (event) => {
      const index = cardsRef.current.findIndex((card) => card.id === event.itemId)
      if (index >= 0) featureRef.current(index)
    }
    return () => {
      clearTimeout(releaseTimer)
      clearTimeout(featureTimer)
      onLiveBid.current = null
    }
  }, [stepDeg, onLiveBid, lite])

  // Motion. The slow auto-rotation ("cruise", one turn per CRUISE_MS) and the turn to a featured card run as Web
  // Animations on transform and opacity, which the compositor plays without the main thread, so a carousel nobody
  // touches costs nothing there. The cursor tilt, dragging and its inertia need a JS loop: any interaction reads the
  // current angle back from the running animation and the loop takes over until things are still again. Off screen
  // everything stops; in economy / reduced-motion mode there is no auto-rotation at all.
  const kickRef = useRef(() => {})
  const turnRef = useRef(() => {})
  useEffect(() => {
    const st = state.current
    const still = reducedMotion()
    let frame = 0
    let visible = true
    let motion = null // the running Web Animations: { animations, from, to } (angles include the tilt)
    const shades = []
    const ringTransform = (angle) => `translateZ(${-radius}px) rotateX(${st.tiltX}deg) rotateY(${angle}deg)`
    // Back cards get darker: a black veil with opacity (1 - cos(angle from the front)) / 2
    const shadeAt = (i, angle) => ((1 - Math.cos(((i * stepDeg + angle) * Math.PI) / 180)) * 0.5).toFixed(2)

    // Ring from one angle to another, the veils following it (sampled every ~10 degrees)
    const animate = (from, to, timing) => {
      const ring = ringRef.current
      if (!ring) return null
      const animations = [ring.animate([{ transform: ringTransform(from) }, { transform: ringTransform(to) }], timing)]
      const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 10))
      for (let i = 0; i < count; i++) {
        const veil = veilRefs.current[i]
        if (!veil) continue
        const frames = []
        for (let k = 0; k <= steps; k++) frames.push({ opacity: shadeAt(i, from + ((to - from) * k) / steps), offset: k / steps })
        animations.push(veil.animate(frames, timing))
      }
      return { animations, from, to }
    }
    const startCruise = () => {
      if (motion) return
      const from = st.angle + st.tiltY
      motion = animate(from, from + 360, { duration: CRUISE_MS, iterations: Infinity, easing: 'linear' })
    }
    // Where the running animation has the ring now (progress includes the easing), then hand over to the inline style
    const stopMotion = () => {
      if (!motion) return
      const progress = motion.animations[0].effect.getComputedTiming().progress ?? 1
      st.angle = motion.from + (motion.to - motion.from) * progress - st.tiltY
      motion.animations.forEach((animation) => animation.cancel())
      motion = null
      shades.length = 0
      paint()
    }
    // Turn to the angle chosen by pick(current angle): eased by the compositor, unless the JS loop is busy anyway
    turnRef.current = (pick) => {
      const looping = frame !== 0
      stopMotion()
      st.target = pick(st.angle)
      if (looping || st.dragging || !visible) {
        kick()
        return
      }
      const from = st.angle + st.tiltY
      motion = animate(from, st.target + st.tiltY, { duration: 1800, easing: 'cubic-bezier(0.25, 0.8, 0.25, 1)', fill: 'forwards' })
      const current = motion
      if (current) {
        current.animations[0].onfinish = () => {
          if (motion !== current) return
          motion.animations.forEach((animation) => animation.cancel())
          motion = null
          st.angle = st.target ?? st.angle
          shades.length = 0
          paint()
        }
      }
    }
    const paint = () => {
      if (ringRef.current) ringRef.current.style.transform = ringTransform(st.angle + st.tiltY)
      for (let i = 0; i < count; i++) {
        const shade = shadeAt(i, st.angle + st.tiltY)
        // only touch the style when the shade visibly changes
        if (shades[i] !== shade && veilRefs.current[i]) {
          shades[i] = shade
          veilRefs.current[i].style.opacity = shade
        }
      }
    }
    const kick = () => {
      stopMotion()
      if (!frame && visible) frame = requestAnimationFrame(loop)
    }
    kickRef.current = kick
    const loop = () => {
      frame = 0
      if (!st.dragging) {
        if (st.target != null) st.angle += (st.target - st.angle) * 0.07
        else {
          st.angle += st.velocity
          st.velocity *= 0.94
        }
      }
      st.tiltX += (st.targetTiltX - st.tiltX) * 0.06
      st.tiltY += (st.targetTiltY - st.tiltY) * 0.06
      paint()
      const moving = st.dragging || Math.abs(st.velocity) >= 0.002
        || Math.abs(st.targetTiltX - st.tiltX) >= 0.05 || Math.abs(st.targetTiltY - st.tiltY) >= 0.05
        || (st.target != null && Math.abs(st.target - st.angle) >= 0.05)
      if (moving) {
        // the auto-rotation goes on while the cursor tilts the ring
        if (!still && st.target == null && !st.dragging) st.angle += CRUISE_STEP
        frame = requestAnimationFrame(loop)
      } else if (!still && st.target == null && visible) {
        startCruise()
      }
      // else: the featured card stays in front until featureRef releases it (and kicks the loop)
    }
    // The ring stands at its angle at once; building the cruise animations (a keyframe list per card) waits until
    // the page has loaded, so it doesn't lengthen the busiest moment of the start
    paint()
    const cancelStart = afterLoadIdle(kick)
    // Off screen (scrolled past the hero): no frames at all
    const observer = new IntersectionObserver(([entry]) => {
      // the first report usually just confirms that it is on screen: restarting then built the animations twice
      if (entry.isIntersecting === visible) return
      visible = entry.isIntersecting
      if (visible) kick()
      else {
        stopMotion()
        cancelAnimationFrame(frame)
        frame = 0
      }
    })
    if (stageRef.current) observer.observe(stageRef.current)

    const onMove = (event) => {
      const rect = stageRef.current?.getBoundingClientRect()
      if (!rect) return
      const mx = Math.max(-1.5, Math.min(1.5, ((event.clientX - rect.left) / rect.width) * 2 - 1))
      const my = Math.max(-1.5, Math.min(1.5, ((event.clientY - rect.top) / rect.height) * 2 - 1))
      st.targetTiltX = -6 - my * 8
      st.targetTiltY = mx * 12
      kick()
    }
    const onResize = () => setCompact(window.innerWidth < 640)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('resize', onResize)
    return () => {
      cancelStart()
      cancelAnimationFrame(frame)
      motion?.animations.forEach((animation) => animation.cancel())
      turnRef.current = () => {}
      observer.disconnect()
      kickRef.current = () => {}
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('resize', onResize)
    }
  }, [count, stepDeg, radius, lite])

  // Drag to spin; a press without movement on a card opens it
  const onPointerDown = (event) => {
    const st = state.current
    st.dragging = true
    st.lastX = event.clientX
    st.moved = 0
    st.target = null
    st.downCard = event.target.closest('[data-card]')?.dataset.card ?? null
    event.currentTarget.setPointerCapture(event.pointerId)
    kickRef.current()
  }
  const onPointerMove = (event) => {
    const st = state.current
    if (!st.dragging) return
    const dx = event.clientX - st.lastX
    st.lastX = event.clientX
    st.angle += dx * 0.35
    st.velocity = dx * 0.35
    st.moved += Math.abs(dx)
  }
  const onPointerUp = () => {
    const st = state.current
    st.dragging = false
    const card = st.downCard != null ? cardsRef.current[Number(st.downCard)] : null
    if (st.moved < 6 && card) navigate(card.placeholder ? '/sell' : `/items/${card.id}`)
  }

  const featuredCard = featured != null ? cards[featured] : null

  return (
    <div
      ref={stageRef}
      className="absolute inset-0 cursor-grab touch-pan-y select-none active:cursor-grabbing"
      style={{ perspective: '1100px' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="pointer-events-none absolute inset-x-[12%] bottom-[9%] h-16 rounded-[100%] bg-indigo-500/35 blur-2xl" />
      <div className="absolute top-[46%] left-1/2" style={{ transformStyle: 'preserve-3d' }}>
        <div ref={ringRef} style={{ transformStyle: 'preserve-3d' }}>
          {cards.map((card, i) => {
            const category = findCategory(categories, card.category)
            const isFeatured = featured === i
            return (
              <div
                key={i}
                className="absolute"
                style={{
                  width,
                  height,
                  left: -width / 2,
                  top: -height / 2,
                  transformStyle: 'preserve-3d',
                  transform: `rotateY(${i * stepDeg}deg) translateZ(${radius + (isFeatured ? 70 : 0)}px) scale(${isFeatured ? 1.08 : 1})`,
                  transition: 'transform 0.7s cubic-bezier(0.2, 0.8, 0.2, 1)',
                }}
              >
                <div
                  data-card={i}
                  className={`absolute inset-0 overflow-hidden rounded-2xl bg-slate-900 shadow-2xl [backface-visibility:hidden] [&_img]:pointer-events-none ${
                    isFeatured ? 'ring-2 ring-amber-300 shadow-[0_0_40px_rgba(252,211,77,0.45)]' : 'ring-1 ring-white/15'
                  }`}
                >
                  {card.placeholder ? (
                    <div className="grid h-[58%] place-items-center bg-gradient-to-br from-indigo-500/40 to-fuchsia-500/30">
                      <CategoryIcon category={category} size={compact ? 40 : 52} />
                    </div>
                  ) : (
                    <ItemImage item={card} className="h-[58%] w-full" />
                  )}
                  <div className="p-2.5 sm:p-3">
                    <p className="flex items-center gap-1 truncate text-[10px] text-indigo-200/80">
                      <CategoryIcon category={category} size={12} /> {t(category.label)}
                    </p>
                    <p className="mt-0.5 truncate text-xs leading-snug font-semibold text-white sm:text-sm">{card.name}</p>
                    {!card.placeholder && (
                      <p key={card.currentPrice} className="mt-1 origin-left animate-price-flash text-sm font-bold text-white sm:text-base">
                        {formatPrice(card.currentPrice)}
                      </p>
                    )}
                  </div>
                  {/* Cards turning away get darker */}
                  <div
                    ref={(el) => {
                      veilRefs.current[i] = el
                    }}
                    className="pointer-events-none absolute inset-0 bg-slate-950"
                    style={{ opacity: ((1 - Math.cos((i * stepDeg * Math.PI) / 180)) * 0.5).toFixed(2) }}
                  />
                </div>
                <div className="absolute inset-0 grid place-items-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-700 to-fuchsia-700 ring-1 ring-white/10 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  <Icon name="gavel" size={compact ? 34 : 44} mono className="text-white/60" />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {featuredCard && !featuredCard.placeholder && (
        <Link
          key={featured}
          to={`/items/${featuredCard.id}`}
          onPointerDown={(event) => event.stopPropagation()}
          className="absolute top-2 left-1/2 flex max-w-[90%] -translate-x-1/2 animate-fade-up items-center gap-2 rounded-full bg-amber-300/15 px-3 py-1.5 text-xs text-amber-100 ring-1 ring-amber-300/40 backdrop-blur transition hover:bg-amber-300/25 sm:text-sm"
        >
          <Icon name="sparkles" size={16} />
          <span className="truncate">
            {t('In prim-plan:')} <b className="text-white">{featuredCard.name}</b> · {formatPrice(featuredCard.currentPrice)}
          </span>
          <span className="shrink-0 font-semibold text-amber-200">{t('Liciteaza')} →</span>
        </Link>
      )}
    </div>
  )
}

// Memoized: the hero re-renders on every refresh of the latest bids (the ticker under the ring), the ring's cards
// only when its items change
export default memo(ShowcaseScene)
