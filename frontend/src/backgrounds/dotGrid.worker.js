import { createDotGrid } from './dotGridEngine.js'

// The dot grid drawn off the main thread: the page transfers its canvas here once ({type: 'init'}), then sends
// {type: <engine method>, args} for the cursor, clicks, scrolling, resizes, theme and live bids.
let grid = null

self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    grid = createDotGrid(data.canvas, { ...data.options, dust: true, makeCanvas: (w, h) => new OffscreenCanvas(w, h) })
  } else {
    grid?.[data.type]?.(...(data.args ?? []))
  }
}
