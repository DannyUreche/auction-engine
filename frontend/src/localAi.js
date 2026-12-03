// AI that runs in the visitor's browser (transformers.js, WebGPU when available, otherwise WebAssembly): free, no
// API key, and the photo never leaves the device. The library (and each model, downloaded once and cached by the
// browser) is loaded only when the seller clicks a button.
//   removeBackground: ormbg (Apache-2.0, ~44 MB, made for any object, not only people) cuts the object out;
//                     we put it on a soft "studio" background
//   guessCategory:    MobileNetV4 small (ImageNet, ~8 MB) names the object; its label is mapped to our categories

// The WebAssembly runtime (onnxruntime-web) is served by our own server, not by a CDN: the Content-Security-Policy
// only allows scripts from this site. Vite copies the two files into the build and gives us their URLs.
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

const BACKGROUND_MODEL = 'onnx-community/ormbg-ONNX'
const CLASSIFIER_MODEL = 'onnx-community/mobilenetv4_conv_small.e2400_r224_in1k'

const pipelines = {}

// Precision per model: the 8-bit MobileNetV4 gives wrong labels, its fp16 file (7.6 MB) is right; ormbg is fine in 8 bits
const DTYPES = { 'background-removal': 'q8', 'image-classification': 'fp16' }

async function getPipeline(task, model, onProgress) {
  pipelines[task] ??= (async () => {
    const { env, pipeline } = await import('@huggingface/transformers')
    env.allowLocalModels = false // models come from the Hugging Face hub, not from /models on our server
    env.backends.onnx.wasm.wasmPaths = { mjs: ortMjs, wasm: ortWasm }
    env.useWasmCache = false // otherwise the runtime is re-imported from a blob: URL, which the CSP forbids
    const progress_callback = (info) => {
      if (info.status === 'progress_total') onProgress?.(Math.round(info.progress))
    }
    const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator
    try {
      return await pipeline(task, model, { device: webgpu ? 'webgpu' : 'wasm', dtype: DTYPES[task], progress_callback })
    } catch (error) {
      if (!webgpu) throw error
      // WebGPU present but not usable (old driver, blocked): the same model on the CPU
      return pipeline(task, model, { device: 'wasm', dtype: DTYPES[task], progress_callback })
    }
  })().catch((error) => {
    delete pipelines[task]
    throw error
  })
  return pipelines[task]
}

// ---------- Background removal ----------

// The photo goes to the model as pixels read from the File (no blob: URL to fetch, which the CSP forbids)
async function readImage(file) {
  const { RawImage } = await import('@huggingface/transformers')
  return RawImage.fromBlob(file)
}

export async function removeBackground(file, onProgress) {
  const segmenter = await getPipeline('background-removal', BACKGROUND_MODEL, onProgress)
  const cutout = await segmenter(await readImage(file)) // RawImage with the object's alpha mask
  return onStudioBackground(cutout.toCanvas(), file.name)
}

// The cut-out object centered on a light gradient with a soft shadow under it, as a JPEG file
async function onStudioBackground(cutout, name) {
  const box = opaqueBox(cutout)
  const size = Math.round(Math.max(box.width, box.height) * 1.25)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const g = canvas.getContext('2d')
  const light = g.createRadialGradient(size / 2, size * 0.42, size * 0.05, size / 2, size / 2, size * 0.75)
  light.addColorStop(0, '#ffffff')
  light.addColorStop(1, '#e6e9f0')
  g.fillStyle = light
  g.fillRect(0, 0, size, size)

  const x = (size - box.width) / 2
  const y = (size - box.height) / 2
  g.save()
  g.filter = 'blur(12px)'
  g.fillStyle = 'rgba(15, 23, 42, 0.22)'
  g.beginPath()
  g.ellipse(size / 2, y + box.height - size * 0.005, box.width * 0.4, size * 0.022, 0, 0, Math.PI * 2)
  g.fill()
  g.restore()
  g.drawImage(cutout, box.x, box.y, box.width, box.height, x, y, box.width, box.height)

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  return new File([blob], `${name.replace(/\.[^.]+$/, '')}-studio.jpg`, { type: 'image/jpeg' })
}

// The rectangle around the pixels that are not transparent
function opaqueBox(canvas) {
  const { width, height } = canvas
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      if (data[(py * width + px) * 4 + 3] > 24) {
        if (px < left) left = px
        if (px > right) right = px
        if (py < top) top = py
        if (py > bottom) bottom = py
      }
    }
  }
  if (right < 0) return { x: 0, y: 0, width, height }
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

// ---------- Category ----------

// ImageNet label words -> our categories (first match wins; the rest falls into DIVERSE)
export const CATEGORY_WORDS = [
  ['IMBRACAMINTE_INCALTAMINTE', /watch|clock|necklace|\bring\b|chain mail|stopwatch|jersey|sweatshirt|cardigan|coat|suit|gown|miniskirt|jean|sock|shoe|loafer|clog|sandal|boot|sunglass|\bhat\b|sombrero|bonnet|bow tie|windsor tie|purse|backpack|wallet|umbrella|kimono|abaya|bikini|trunks|brassiere|apron|poncho|pajama|mitten|stole|vest|wig/],
  ['AGRICULTURA', /tractor|harvester|thresher|plow|lawn mower|barrow|hose|greenhouse|hay/],
  ['TRANSPORT', /\bcar\b|sports car|\bcab\b|convertible|jeep|limousine|minivan|pickup|truck|\bvan\b|bus|moped|racer|go-kart|snowmobile|ambulance|fire engine|grille|beach wagon|car wheel|tow truck|trailer|motorcycle|recreational vehicle/],
  ['SPORT_SANATATE', /bicycle|bike|unicycle|tricycle|scooter|\bball\b|basketball|volleyball|soccer|rugby|tennis|racket|golf|ski\b|dumbbell|barbell|helmet|punching bag|balance beam|parallel bars|horizontal bar|canoe|paddle|snorkel|scuba|sleeping bag/],
  ['INSTRUMENTE_MUZICALE', /guitar|violin|cello|piano|harp|drum|banjo|accordion|cornet|trombone|sax|flute|oboe|bassoon|harmonica|marimba|gong|maraca|chime|ocarina|panpipe|organ/],
  ['TELEFOANE_GADGETURI', /phone|cellular|ipod|hand-held computer/],
  ['CALCULATOARE_BIROTICA', /laptop|notebook|computer|monitor|screen|keyboard|mouse|printer|hard disc|modem|calculator/],
  ['AUDIO_VIDEO_FOTO', /television|radio|camera|reflex|lens|headphone|loudspeaker|projector|joystick|remote control|cassette|phonograph|tape player|cd player/],
  ['TEHNICA_UZ_CASNIC', /toaster|microwave|refrigerator|washer|vacuum|\biron\b|dishwasher|stove|sewing|espresso|coffeemaker|waffle|rotisserie/],
  ['CONSTRUCTII_REPARATII', /hammer|screwdriver|chain saw|power drill|shovel|plane|carpenter|wrench|plunger/],
  ['LUMEA_COPIILOR', /teddy|doll|crib|cradle|puzzle|jigsaw|pinwheel|toyshop|bassinet|stroller|baby/],
  ['FRUMUSETE_INGRIJIRE', /lipstick|perfume|lotion|hair spray|face powder|hand blower|sunscreen|hair slide/],
  ['SARBATORI', /christmas|stocking|balloon|pinata|candle/],
  ['TURISM_DIVERTISMENT', /book|library|comic|totem|throne|altar|bust|statue|obelisk|pedestal|coin|medal|stamp|tent|binoculars|telescope/],
  ['MOBILA_INTERIOR', /lamp|chair|table|couch|desk|wardrobe|bookcase|cabinet|quilt|pillow|curtain|vase|lampshade|bench|rocking|fountain|bathtub/],
  ['CASA_OFICIU', /teapot|mug|cup|plate|\bpot\b|frying pan|wok|kettle|ladle|spatula|pitcher|bottle|bucket|broom|ashtray|binder|envelope|paper towel/],
]

export function categoryOf(label) {
  const text = label.toLowerCase()
  return CATEGORY_WORDS.find(([, words]) => words.test(text))?.[0] ?? 'DIVERSE'
}

// [{ code, score (0-1), seen: the model's label }], best first
export async function guessCategory(file, onProgress) {
  const classifier = await getPipeline('image-classification', CLASSIFIER_MODEL, onProgress)
  const labels = await classifier(await readImage(file), { top_k: 15 })
  const scores = {}
  const seen = {}
  for (const { label, score } of labels) {
    const code = categoryOf(label)
    scores[code] = (scores[code] ?? 0) + score
    seen[code] ??= label.split(',')[0]
  }
  const total = Object.values(scores).reduce((a, b) => a + b, 0) || 1
  return Object.entries(scores)
    .map(([code, score]) => ({ code, score: score / total, seen: seen[code] }))
    .sort((a, b) => b.score - a.score)
}
