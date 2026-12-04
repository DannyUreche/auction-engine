// AI that runs in the visitor's browser (transformers.js, WebGPU when available, otherwise WebAssembly): free, no
// API key, and the photo never leaves the device. The library (and each model, downloaded once and cached by the
// browser) is loaded only when the seller clicks a button.
//   removeBackground: ormbg (Apache-2.0, ~44 MB, made for any object, not only people) cuts the object out;
//                     we put it on a soft "studio" background
//   guessCategory:    MobileNetV4 small (ImageNet, ~8 MB) names the object; its label is mapped to our
//                     categories and, where the label is precise enough, to a group / subcategory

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

// ImageNet label words -> our categories (first match wins; the rest falls into DIVERSE). Animals come first: dog
// breeds like "curly-coated retriever" would otherwise match clothing words.
export const CATEGORY_WORDS = [
  ['ANIMALE_PLANTE', /retriever|terrier|spaniel|shepherd|sheepdog|poodle|collie|hound|beagle|\bpug\b|chihuahua|husky|malamute|samoyed|pomeranian|corgi|dalmatian|rottweiler|doberman|great dane|saint bernard|shih-tzu|boxer|bulldog|mastiff|schnauzer|(?<!hot )\bdog\b(?! sle)|\bcat\b|macaw|cockatoo|lorikeet|african grey|budgerigar|goldfish|hamster|guinea pig|flowerpot/],
  ['IMBRACAMINTE_INCALTAMINTE', /watch|clock|necklace|\bring\b|chain mail|stopwatch|jersey|sweatshirt|cardigan|coat|suit|gown|miniskirt|jean|sock|shoe|loafer|clog|sandal|boot|sunglass|\bhat\b|sombrero|bonnet|bow tie|windsor tie|purse|backpack|wallet|umbrella|kimono|abaya|bikini|trunks|brassiere|apron|poncho|pajama|mitten|stole|vest|wig/],
  ['AGRICULTURA', /tractor|harvester|thresher|plow|lawn mower|barrow|hose|greenhouse|hay/],
  ['TRANSPORT', /\bcar\b|sports car|\bcab\b|convertible|jeep|limousine|minivan|pickup|truck|\bvan\b|bus|moped|motor scooter|racer|go-kart|snowmobile|ambulance|fire engine|grille|beach wagon|car wheel|tow truck|trailer|motorcycle|recreational vehicle|model t\b/],
  ['SPORT_SANATATE', /bicycle|bike|unicycle|tricycle|scooter|\bball\b|basketball|volleyball|soccer|rugby|tennis|racket|golf|ski\b|dumbbell|barbell|helmet|punching bag|balance beam|parallel bars|horizontal bar|canoe|paddle|snorkel|scuba|sleeping bag|\breel\b/],
  ['INSTRUMENTE_MUZICALE', /guitar|violin|cello|piano|harp|drum|banjo|accordion|cornet|trombone|sax|flute|oboe|bassoon|harmonica|marimba|gong|maraca|chime|ocarina|panpipe|organ/],
  ['TELEFOANE_GADGETURI', /phone|cellular|ipod|hand-held computer/],
  ['CALCULATOARE_BIROTICA', /laptop|notebook|computer|monitor|screen|keyboard|mouse|printer|hard disc|modem|calculator/],
  ['AUDIO_VIDEO_FOTO', /television|radio|camera|reflex|lens|headphone|loudspeaker|microphone|projector|joystick|remote control|cassette|phonograph|tape player|cd player/],
  ['TEHNICA_UZ_CASNIC', /toaster|microwave|refrigerator|washer|vacuum|\biron\b|dishwasher|stove|sewing|espresso|coffeemaker|waffle|rotisserie|crock pot|space heater|electric fan/],
  ['CONSTRUCTII_REPARATII', /hammer|screwdriver|chain saw|power drill|shovel|plane|carpenter|wrench|plunger/],
  ['LUMEA_COPIILOR', /teddy|doll|crib|cradle|puzzle|jigsaw|pinwheel|toyshop|bassinet|stroller|baby/],
  ['FRUMUSETE_INGRIJIRE', /lipstick|perfume|lotion|hair spray|face powder|hand blower|sunscreen|hair slide/],
  ['SARBATORI', /christmas|stocking|balloon|pinata|candle/],
  ['TURISM_DIVERTISMENT', /book|library|comic|totem|throne|altar|bust|statue|obelisk|pedestal|coin|medal|stamp|tent|binoculars|telescope/],
  ['MOBILA_INTERIOR', /lamp|chandelier|chair|table|couch|desk|wardrobe|bookcase|cabinet|chiffonier|four-poster|quilt|pillow|curtain|vase|lampshade|bench|rocking|hammock|\brug\b|fountain|bathtub/],
  ['CASA_OFICIU', /teapot|mug|cup|plate|\bpot\b|frying pan|wok|dutch oven|caldron|kettle|ladle|spatula|wooden spoon|pitcher|bottle|bucket|broom|\bmop\b|ashtray|binder|envelope|paper towel/],
]

export function categoryOf(label) {
  const text = label.toLowerCase()
  return CATEGORY_WORDS.find(([, words]) => words.test(text))?.[0] ?? 'DIVERSE'
}

// ImageNet label words -> a group or subcategory slug (GET /api/categories/tree) inside the category categoryOf
// gives. Only where the photo really tells: "running shoe" is sneakers, but a coat says nothing about men / women.
// First match wins, so the more specific words come first ("waffle iron" before "iron").
export const SUBCATEGORY_WORDS = [
  ['ANIMALE_PLANTE', 'pisici-toate', /\bcat\b/],
  ['ANIMALE_PLANTE', 'pasari-rozatoare-pesti-pasari-de-companie', /macaw|cockatoo|lorikeet|african grey|budgerigar/],
  ['ANIMALE_PLANTE', 'pasari-rozatoare-pesti-pesti-si-acvarii', /goldfish/],
  ['ANIMALE_PLANTE', 'pasari-rozatoare-pesti-rozatoare', /hamster|guinea pig/],
  ['ANIMALE_PLANTE', 'plante-plante-de-camera', /flowerpot/],
  ['ANIMALE_PLANTE', 'caini-toate', /./],
  ['IMBRACAMINTE_INCALTAMINTE', 'ceasuri-si-bijuterii-ceasuri', /watch/],
  ['IMBRACAMINTE_INCALTAMINTE', 'ceasuri-si-bijuterii-coliere-si-lantisoare', /necklace/],
  ['IMBRACAMINTE_INCALTAMINTE', 'ceasuri-si-bijuterii-inele', /\bring\b/],
  ['IMBRACAMINTE_INCALTAMINTE', 'haine-femei-rochii', /gown|miniskirt|overskirt/],
  ['IMBRACAMINTE_INCALTAMINTE', 'incaltaminte-adidasi', /running shoe/],
  ['IMBRACAMINTE_INCALTAMINTE', 'incaltaminte-pantofi', /loafer/],
  ['IMBRACAMINTE_INCALTAMINTE', 'incaltaminte-sandale-si-papuci', /sandal|clog/],
  ['IMBRACAMINTE_INCALTAMINTE', 'incaltaminte-ghete-si-cizme', /boot/],
  ['IMBRACAMINTE_INCALTAMINTE', 'accesorii-ochelari-de-soare', /sunglass/],
  ['IMBRACAMINTE_INCALTAMINTE', 'accesorii-palarii-si-sepci', /\bhat\b|sombrero|bonnet/],
  ['IMBRACAMINTE_INCALTAMINTE', 'accesorii-esarfe-si-fulare', /stole/],
  ['IMBRACAMINTE_INCALTAMINTE', 'genti-si-rucsacuri-rucsacuri', /backpack/],
  ['IMBRACAMINTE_INCALTAMINTE', 'genti-si-rucsacuri-portofele', /wallet/],
  ['IMBRACAMINTE_INCALTAMINTE', 'genti-si-rucsacuri-genti', /purse/],
  ['AGRICULTURA', 'utilaje-agricole-mici-motosape-si-motocoase', /lawn mower/],
  ['AGRICULTURA', 'utilaje-agricole-mici-sere', /greenhouse/],
  ['AGRICULTURA', 'utilaje-agricole-mici-sisteme-de-irigatii', /hose/],
  ['TRANSPORT', 'autoturisme-coupe-si-cabrio', /sports car|convertible/],
  ['TRANSPORT', 'autoturisme-suv-si-crossover', /jeep/],
  ['TRANSPORT', 'autoturisme-monovolum', /minivan/],
  ['TRANSPORT', 'autoturisme-break', /beach wagon|station wagon/],
  ['TRANSPORT', 'autoturisme-autoturisme-clasice', /model t\b/],
  ['TRANSPORT', 'autoturisme-sedan', /limousine|\bcab\b/],
  ['TRANSPORT', 'moto-scutere', /moped|motor scooter/],
  ['TRANSPORT', 'transport-comercial-microbuze-si-dube', /minibus|moving van|police van/],
  ['TRANSPORT', 'transport-comercial-camioane', /trailer truck|tow truck|garbage truck|fire engine/],
  ['TRANSPORT', 'piese-si-accesorii-anvelope-si-jante', /car wheel/],
  ['TRANSPORT', 'piese-si-accesorii-piese-auto', /grille/],
  ['SPORT_SANATATE', 'biciclete-si-trotinete-biciclete-mtb', /mountain bike/],
  ['SPORT_SANATATE', 'biciclete-si-trotinete-biciclete-de-oras', /bicycle-built-for-two/],
  ['SPORT_SANATATE', 'fitness-gantere-si-greutati', /dumbbell|barbell/],
  ['SPORT_SANATATE', 'fitness-aparate-fitness', /punching bag/],
  ['SPORT_SANATATE', 'sporturi-cu-mingea-si-racheta-fotbal', /soccer/],
  ['SPORT_SANATATE', 'sporturi-cu-mingea-si-racheta-baschet-si-volei', /basketball|volleyball/],
  ['SPORT_SANATATE', 'sporturi-cu-mingea-si-racheta-tenis-si-padel', /tennis|racket/],
  ['SPORT_SANATATE', 'sporturi-de-iarna-schiuri', /ski\b/],
  ['SPORT_SANATATE', 'turism-si-camping-corturi-si-saci-de-dormit', /sleeping bag/],
  ['SPORT_SANATATE', 'turism-si-camping-pescuit', /\breel\b/],
  ['INSTRUMENTE_MUZICALE', 'chitare-chitare-acustice', /acoustic guitar/],
  ['INSTRUMENTE_MUZICALE', 'chitare-chitare-electrice', /electric guitar/],
  ['INSTRUMENTE_MUZICALE', 'instrumente-cu-coarde-viori', /violin/],
  ['INSTRUMENTE_MUZICALE', 'instrumente-cu-coarde-violoncele', /cello/],
  ['INSTRUMENTE_MUZICALE', 'clape-piane-si-piane-digitale', /piano/],
  ['INSTRUMENTE_MUZICALE', 'clape-sintetizatoare-si-orgi', /organ/],
  ['INSTRUMENTE_MUZICALE', 'tobe-si-percutie-tobe-acustice', /drum/],
  ['INSTRUMENTE_MUZICALE', 'instrumente-de-suflat-saxofoane', /sax/],
  ['INSTRUMENTE_MUZICALE', 'instrumente-de-suflat-flaute', /flute/],
  ['INSTRUMENTE_MUZICALE', 'instrumente-de-suflat-trompete', /cornet|trumpet/],
  ['INSTRUMENTE_MUZICALE', 'instrumente-de-suflat', /trombone|oboe|bassoon/],
  ['TELEFOANE_GADGETURI', 'telefoane-mobile-smartphone-uri', /cellular|hand-held computer/],
  ['TELEFOANE_GADGETURI', 'telefoane-mobile-telefoane-cu-butoane', /dial telephone/],
  ['TELEFOANE_GADGETURI', 'gadgeturi-alte-gadgeturi', /ipod/],
  ['CALCULATOARE_BIROTICA', 'laptopuri-toate', /laptop|notebook/],
  ['CALCULATOARE_BIROTICA', 'calculatoare-pc-desktop', /desktop computer/],
  ['CALCULATOARE_BIROTICA', 'periferice-tastaturi', /keyboard/],
  ['CALCULATOARE_BIROTICA', 'periferice-mouse-uri', /mouse/],
  ['CALCULATOARE_BIROTICA', 'imprimante-si-consumabile-imprimante-si-scannere', /printer/],
  ['CALCULATOARE_BIROTICA', 'componente-pc-ssd-si-hdd', /hard disc/],
  ['CALCULATOARE_BIROTICA', 'retelistica-routere', /modem/],
  ['CALCULATOARE_BIROTICA', 'monitoare-toate', /monitor|screen/],
  ['AUDIO_VIDEO_FOTO', 'televizoare', /television/],
  ['AUDIO_VIDEO_FOTO', 'foto-si-video-aparate-foto', /reflex camera|polaroid/],
  ['AUDIO_VIDEO_FOTO', 'foto-si-video-obiective', /lens/],
  ['AUDIO_VIDEO_FOTO', 'audio-boxe', /loudspeaker/],
  ['AUDIO_VIDEO_FOTO', 'audio-casti', /headphone/],
  ['AUDIO_VIDEO_FOTO', 'audio-microfoane', /microphone/],
  ['AUDIO_VIDEO_FOTO', 'audio-pick-up-uri', /phonograph/],
  ['AUDIO_VIDEO_FOTO', 'audio-sisteme-hi-fi', /radio|cassette|tape player|cd player/],
  ['AUDIO_VIDEO_FOTO', 'proiectoare-toate', /projector/],
  ['AUDIO_VIDEO_FOTO', 'console-si-jocuri-accesorii-gaming', /joystick/],
  ['TEHNICA_UZ_CASNIC', 'electrocasnice-de-bucatarie-multicookere-si-friteuze', /crock pot|rotisserie/],
  ['TEHNICA_UZ_CASNIC', 'electrocasnice-de-bucatarie', /waffle|toaster/],
  ['TEHNICA_UZ_CASNIC', 'electrocasnice-de-bucatarie-cuptoare-cu-microunde', /microwave/],
  ['TEHNICA_UZ_CASNIC', 'electrocasnice-de-bucatarie-espressoare', /espresso|coffeemaker/],
  ['TEHNICA_UZ_CASNIC', 'electrocasnice-mari-frigidere-si-congelatoare', /refrigerator/],
  ['TEHNICA_UZ_CASNIC', 'electrocasnice-mari-masini-de-spalat-vase', /dishwasher/],
  ['TEHNICA_UZ_CASNIC', 'electrocasnice-mari-masini-de-spalat-rufe', /washer/],
  ['TEHNICA_UZ_CASNIC', 'electrocasnice-mari-aragazuri-si-cuptoare', /stove/],
  ['TEHNICA_UZ_CASNIC', 'ingrijirea-casei-aspiratoare', /vacuum/],
  ['TEHNICA_UZ_CASNIC', 'ingrijirea-casei-fiare-de-calcat', /\biron\b/],
  ['TEHNICA_UZ_CASNIC', 'ingrijirea-casei-masini-de-cusut', /sewing/],
  ['TEHNICA_UZ_CASNIC', 'climatizare', /space heater|electric fan/],
  ['CONSTRUCTII_REPARATII', 'scule-si-unelte-scule-electrice', /chain saw|power drill/],
  ['CONSTRUCTII_REPARATII', 'scule-si-unelte-scule-manuale', /./],
  ['LUMEA_COPIILOR', 'jucarii-papusi-si-plusuri', /teddy|doll/],
  ['LUMEA_COPIILOR', 'mobilier-copii-patuturi', /crib|cradle|bassinet/],
  ['LUMEA_COPIILOR', 'jucarii-jocuri-educative', /puzzle|jigsaw/],
  ['LUMEA_COPIILOR', 'carucioare-si-scaune-auto-carucioare', /stroller/],
  ['FRUMUSETE_INGRIJIRE', 'cosmetica-machiaj', /lipstick|face powder/],
  ['FRUMUSETE_INGRIJIRE', 'parfumuri', /perfume/],
  ['FRUMUSETE_INGRIJIRE', 'cosmetica-ingrijirea-tenului', /lotion|sunscreen/],
  ['FRUMUSETE_INGRIJIRE', 'cosmetica-ingrijirea-parului', /hair spray|hair slide/],
  ['FRUMUSETE_INGRIJIRE', 'aparate-de-ingrijire-uscatoare-si-placi-de-par', /hand blower/],
  ['SARBATORI', 'craciun-brazi-si-decoratiuni', /christmas|stocking/],
  ['SARBATORI', 'petreceri-baloane-si-decor', /balloon|pinata/],
  ['TURISM_DIVERTISMENT', 'carti', /book|comic/],
  ['TURISM_DIVERTISMENT', 'arta-sculptura', /bust|statue/],
  ['TURISM_DIVERTISMENT', 'antichitati-si-colectii-monede', /coin/],
  ['TURISM_DIVERTISMENT', 'antichitati-si-colectii-insigne-si-medalii', /medal/],
  ['TURISM_DIVERTISMENT', 'antichitati-si-colectii-timbre', /stamp/],
  ['TURISM_DIVERTISMENT', 'hobby-astronomie', /telescope/],
  ['MOBILA_INTERIOR', 'iluminat-candelabre', /chandelier/],
  ['MOBILA_INTERIOR', 'iluminat-lampi-si-veioze', /lamp/],
  ['MOBILA_INTERIOR', 'mobila-de-birou-birouri', /desk/],
  ['MOBILA_INTERIOR', 'mobila-de-gradina-sezlonguri-si-hamace', /hammock/],
  ['MOBILA_INTERIOR', 'mobila-pentru-casa-mese-si-scaune', /chair|table/],
  ['MOBILA_INTERIOR', 'mobila-pentru-casa-canapele-si-fotolii', /couch/],
  ['MOBILA_INTERIOR', 'mobila-pentru-casa-dulapuri-si-comode', /wardrobe|cabinet|chiffonier/],
  ['MOBILA_INTERIOR', 'mobila-pentru-casa-biblioteci-si-rafturi', /bookcase/],
  ['MOBILA_INTERIOR', 'mobila-pentru-casa-paturi-si-saltele', /four-poster/],
  ['MOBILA_INTERIOR', 'textile-si-decor-lenjerii-si-paturi', /quilt|pillow/],
  ['MOBILA_INTERIOR', 'textile-si-decor-perdele-si-draperii', /curtain/],
  ['MOBILA_INTERIOR', 'textile-si-decor-vaze-si-decoratiuni', /vase/],
  ['MOBILA_INTERIOR', 'textile-si-decor-covoare', /\brug\b/],
  ['CASA_OFICIU', 'bucatarie-vase-si-tigai', /frying pan|wok|dutch oven|caldron|\bpot\b|kettle/],
  ['CASA_OFICIU', 'bucatarie-ustensile-de-bucatarie', /ladle|spatula|wooden spoon/],
  ['CASA_OFICIU', 'curatenie-ustensile-de-curatenie', /broom|\bmop\b|bucket/],
  ['CASA_OFICIU', 'birotica-si-papetarie-papetarie', /binder|envelope/],
  ['CASA_OFICIU', 'bucatarie', /teapot|mug|cup|plate|pitcher/],
]

// The group / subcategory slug a label points to, or null; `code` = the label's category (categoryOf)
export function subcategoryOf(label, code = categoryOf(label)) {
  const text = label.toLowerCase()
  return SUBCATEGORY_WORDS.find(([category, , words]) => category === code && words.test(text))?.[1] ?? null
}

// [{ code, score (0-1), seen: the model's label, sub: group / subcategory slug or null }], best first
export async function guessCategory(file, onProgress) {
  const classifier = await getPipeline('image-classification', CLASSIFIER_MODEL, onProgress)
  const labels = await classifier(await readImage(file), { top_k: 15 })
  const scores = {}
  const seen = {}
  const subs = {}
  for (const { label, score } of labels) {
    const code = categoryOf(label)
    scores[code] = (scores[code] ?? 0) + score
    seen[code] ??= label.split(',')[0]
    subs[code] ??= subcategoryOf(label, code) // labels come best first: the strongest one that names a subcategory
  }
  const total = Object.values(scores).reduce((a, b) => a + b, 0) || 1
  return Object.entries(scores)
    .map(([code, score]) => ({ code, score: score / total, seen: seen[code], sub: subs[code] }))
    .sort((a, b) => b.score - a.score)
}
