import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

const load = () => import('../machineTranslate.js')

describe('machineTranslate', () => {
  it('sends only texts with some words', async () => {
    const { worthTranslating } = await load()
    expect(worthTranslating('Televizor LG 55 inch 4K')).toBe(true)
    expect(worthTranslating('danny')).toBe(false)
    expect(worthTranslating('1.510,00 RON')).toBe(false)
    expect(worthTranslating('e2e_shs_1797018829853')).toBe(false)
  })

  it('does nothing in browsers without a translator', async () => {
    const { machineTranslate } = await load()
    expect(machineTranslate('Televizor LG 55 inch 4K')).toBeNull()
  })

  it('translates once and then answers from memory', async () => {
    const translate = vi.fn(async (text) => (text === 'Televizor LG 55 inch 4K' ? 'LG 55 inch 4K TV' : text))
    vi.stubGlobal('Translator', { availability: async () => 'available', create: async () => ({ translate }) })
    const { machineTranslate } = await load()
    await expect(machineTranslate('Televizor  LG 55 inch 4K')).resolves.toBe('LG 55 inch 4K TV')
    expect(machineTranslate('Televizor LG 55 inch 4K')).toBe('LG 55 inch 4K TV')
    expect(translate).toHaveBeenCalledTimes(1)
  })

  it('waits for a click when the model still has to be downloaded', async () => {
    const create = vi.fn(async () => ({ translate: async () => 'Bicycle' }))
    vi.stubGlobal('Translator', { availability: async () => 'downloadable', create })
    const { machineTranslate, prepareMachineTranslation } = await load()
    await expect(machineTranslate('Bicicleta de oras')).resolves.toBeNull()
    expect(create).not.toHaveBeenCalled()
    prepareMachineTranslation()
    await expect(machineTranslate('Bicicleta de oras')).resolves.toBe('Bicycle')
  })

  it('tells the page when the downloaded translator is ready', async () => {
    vi.stubGlobal('Translator', { availability: async () => 'downloadable', create: async () => ({ translate: async () => 'x' }) })
    const { onMachineReady, prepareMachineTranslation } = await load()
    const ready = vi.fn()
    onMachineReady(ready)
    prepareMachineTranslation()
    await vi.waitFor(() => expect(ready).toHaveBeenCalledTimes(1))
  })
})
