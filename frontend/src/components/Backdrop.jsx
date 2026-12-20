import { useEffect, useState } from 'react'
import DotGridBackground from '../backgrounds/DotGridBackground.jsx'

// Animated background behind every page: soft floating color blobs and the magnetic dot grid,
// which reacts to the cursor, clicks and live bids. Fixed behind the page and never blocks clicks
// (the grid listens to the cursor on window).
export default function Backdrop() {
  // The dot grid animates every frame: start it once the page has loaded and the browser is idle, so it never
  // competes with the first paint (it fades in)
  const [grid, setGrid] = useState(false)
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 600))
    const start = () => idle(() => setGrid(true), { timeout: 2000 })
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })
    return () => window.removeEventListener('load', start)
  }, [])
  return (
    <div aria-hidden="true" className="site-backdrop pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-slate-50">
      <div className="backdrop-aurora absolute" />
      <div className="backdrop-blob absolute -top-40 -left-32 h-[34rem] w-[34rem] animate-float rounded-full bg-indigo-300/30 blur-3xl" />
      <div className="backdrop-blob absolute top-1/3 -right-40 h-[30rem] w-[30rem] animate-float-slow rounded-full bg-fuchsia-300/25 blur-3xl" />
      <div className="backdrop-blob absolute -bottom-48 left-1/4 h-[32rem] w-[32rem] animate-float rounded-full bg-sky-300/25 blur-3xl [animation-delay:-9s]" />
      {grid && (
        <div className="absolute inset-0 animate-fade-in">
          <DotGridBackground />
        </div>
      )}
    </div>
  )
}
