import { useEffect, useRef } from 'react'
import { useIsDark } from '../useIsDark.js'
import { usePalette } from '../theme.js'
import { useAuctionEvents } from '../events.jsx'
import { isLite, prefersReducedMotion, useLite } from '../perf.js'
import { createDotGrid } from './dotGridEngine.js'
import { onPageScroll, scrollTop } from '../pageScroll.js'

// "Magnetic grid" background: a regular grid of small dots. Near the cursor the dots are pushed away
// (like iron filings around a magnet), light up in the site gradient and join into a little constellation of
// lines. Waves run through the grid on every click, on every live bid and, quietly, every few seconds; now and
// then a shooting star crosses the screen (always on a live bid), fine dust drifts upwards, and the grid moves a
// little slower than the page while scrolling (parallax) - so the page always feels alive.
//
// Cost: the drawing (dotGridEngine.js) runs in a Web Worker on an OffscreenCanvas wherever the browser allows it, so
// the page's main thread never draws the background (otherwise every frame of the grid made the browser rebuild the
// whole page's frame too); elsewhere it runs here on a normal canvas. The resting grid is drawn once into an offscreen
// canvas and copied in one call per frame; only the dots that move or glow are drawn on top. With nothing moving (no
// cursor, waves or stars) the loop stops and waits for the next event. The dust (which never stops) is drawn only in
// the worker; the main-thread fallback leaves it out. Reduced motion (and economy mode without a worker): a still grid.
// In the yellow-and-black look it is a quiet print raster instead: one muted ink (black by day, yellow at night), dots
// that only swell in place under the cursor and in the waves, and nothing else drawn behind the text (no lines,
// light, dust or shooting stars).

export default function DotGridBackground() {
  const containerRef = useRef(null)
  const dark = useIsDark()
  const darkRef = useRef(dark)
  const palette = usePalette()
  const paletteRef = useRef(palette)
  const gridRef = useRef(null)
  const lite = useLite()

  // A theme change redraws the (otherwise sleeping) grid in the new colours
  useEffect(() => {
    darkRef.current = dark
    gridRef.current?.dark(dark)
  }, [dark])
  useEffect(() => {
    paletteRef.current = palette
    gridRef.current?.palette(palette)
  }, [palette])

  useAuctionEvents((event) => {
    if (event.type === 'bid') gridRef.current?.wave(Math.random() * window.innerWidth, Math.random() * window.innerHeight, 1, true)
  })

  useEffect(() => {
    // The grid stays magnetic in economy mode too when a worker draws it (it costs the page nothing then; the owner
    // wants it always on). Still only for the system's reduced-motion setting, and for economy mode on the main thread.
    const inWorker = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype
    const reduceMotion = prefersReducedMotion() || (isLite() && !inWorker)
    const options = {
      width: window.innerWidth,
      height: window.innerHeight,
      ratio: Math.min(window.devicePixelRatio || 1, 2),
      touch: !window.matchMedia('(hover: hover) and (pointer: fine)').matches,
      small: window.innerWidth < 640,
      reduceMotion,
      dark: darkRef.current,
      palette: paletteRef.current,
      // a page starts at the top; reading the scroll position here forced a layout of the whole page while it
      // was still loading. A restored position arrives as a scroll event.
      scrollY: 0,
    }
    const makeCanvas = () => {
      const canvas = document.createElement('canvas')
      canvas.className = 'absolute inset-0 h-full w-full'
      containerRef.current.appendChild(canvas)
      return canvas
    }
    let canvas = makeCanvas()
    let worker = null
    // Here on the main thread: the fallback, and the way back if the worker fails to start
    const drawHere = () => {
      gridRef.current = createDotGrid(canvas, { ...options, reduceMotion: reduceMotion || isLite(), makeCanvas: () => document.createElement('canvas') })
    }
    if (inWorker) {
      try {
        worker = new Worker(new URL('./dotGrid.worker.js', import.meta.url), { type: 'module' })
        const offscreen = canvas.transferControlToOffscreen()
        worker.postMessage({ type: 'init', canvas: offscreen, options }, [offscreen])
        const send = (type) => (...args) => worker.postMessage({ type, args })
        gridRef.current = { pointer: send('pointer'), leave: send('leave'), wave: send('wave'), scroll: send('scroll'), resize: send('resize'), dark: send('dark'), palette: send('palette'), destroy: () => worker.terminate() }
        worker.onerror = () => {
          // a transferred canvas can't be drawn here any more: start over with a new one
          worker.terminate()
          canvas.remove()
          canvas = makeCanvas()
          options.dark = darkRef.current
          options.palette = paletteRef.current
          drawHere()
        }
      } catch {
        worker?.terminate()
        canvas.remove()
        canvas = makeCanvas()
        drawHere()
      }
    } else {
      drawHere()
    }

    const grid = () => gridRef.current
    const onMove = (event) => grid()?.pointer(event.clientX, event.clientY)
    const onLeave = () => grid()?.leave()
    const onDown = (event) => grid()?.wave(event.clientX, event.clientY, 1.2)
    const onScroll = () => grid()?.scroll(scrollTop())
    const onResize = () => grid()?.resize(window.innerWidth, window.innerHeight)
    // Reduced motion (or economy mode without a worker): no cursor lens, waves or parallax, just the still grid
    let stopScroll = () => {}
    if (!reduceMotion) {
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('pointerdown', onDown, { passive: true })
      stopScroll = onPageScroll(onScroll)
      document.addEventListener('mouseleave', onLeave)
    }
    window.addEventListener('resize', onResize)

    return () => {
      gridRef.current?.destroy()
      gridRef.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      stopScroll()
      window.removeEventListener('resize', onResize)
      document.removeEventListener('mouseleave', onLeave)
      canvas.remove()
    }
  }, [lite])

  return <div ref={containerRef} className="absolute inset-0" />
}
