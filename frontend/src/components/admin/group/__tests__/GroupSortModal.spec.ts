import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { AdminGroup } from '@/types'
import GroupSortModal from '../GroupSortModal.vue'

const mocks = vi.hoisted(() => ({ getAll: vi.fn(), updateSortOrder: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { groups: mocks } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => mocks }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key} ${JSON.stringify(params)}` : key }) }))
enableAutoUnmount(afterEach)

const groups = [1, 2, 3, 4, 5].map(id => ({
  id, name: `Group ${id}`, platform: 'openai', sort_order: id * 10
})) as AdminGroup[]

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

async function open() {
  const wrapper = mount(GroupSortModal, { props: { show: true }, attachTo: document.body })
  await flushPromises()
  return wrapper
}
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-sort-row]')].map(el => Number(el.dataset.sortRow))
const control = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!
async function click(testid: string) { control(testid).click(); await flushPromises() }
async function select(id: number) { (document.querySelector(`[data-select-group="${id}"]`) as HTMLInputElement).click(); await flushPromises() }
async function search(testid: string, value: string) {
  const field = control(testid) as HTMLInputElement
  field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); await flushPromises()
}
function pointer(target: EventTarget, type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  target.dispatchEvent(event)
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getAll.mockResolvedValue([...groups].reverse())
  mocks.updateSortOrder.mockResolvedValue({ message: 'ok' })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = '' })

describe('GroupSortModal', () => {
  it('loads the full existing sort scope and keeps selection across source searches', async () => {
    await open()
    expect(mocks.getAll).toHaveBeenCalledTimes(1)
    expect(rows()).toEqual([1, 2, 3, 4, 5])
    await select(4)
    await search('group-sort-source-search', 'Group 2')
    await select(2)
    await click('group-sort-end')
    expect(rows()).toEqual([1, 3, 5, 2, 4])
    expect(mocks.updateSortOrder).not.toHaveBeenCalled()
    await click('group-sort-save')
    expect(mocks.updateSortOrder).toHaveBeenCalledWith([
      { id: 1, sort_order: 0 }, { id: 3, sort_order: 10 }, { id: 5, sort_order: 20 },
      { id: 2, sort_order: 30 }, { id: 4, sort_order: 40 }
    ])
  })

  it('places the whole selection relative to a target and undoes each move', async () => {
    await open(); await select(2); await select(4)
    await click('group-sort-after-3')
    expect(rows()).toEqual([1, 3, 2, 4, 5])
    await click('group-sort-start')
    expect(rows()).toEqual([2, 4, 1, 3, 5])
    await click('group-sort-undo')
    expect(rows()).toEqual([1, 3, 2, 4, 5])
    await click('group-sort-undo')
    expect(rows()).toEqual([1, 2, 3, 4, 5])
    expect((control('group-sort-save') as HTMLButtonElement).disabled).toBe(true)
  })

  it('does not save unchanged order or allow selected rows as placement targets', async () => {
    await open(); await select(1)
    expect((control('group-sort-before-1') as HTMLButtonElement).disabled).toBe(true)
    await click('group-sort-start'); await click('group-sort-save')
    expect(mocks.updateSortOrder).not.toHaveBeenCalled()
  })

  it('cancels without writing and discards the draft on reopening', async () => {
    const wrapper = await open(); await select(1); await click('group-sort-end'); await click('group-sort-cancel')
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(mocks.updateSortOrder).not.toHaveBeenCalled()
    await wrapper.setProps({ show: false }); await wrapper.setProps({ show: true }); await flushPromises()
    expect(rows()).toEqual([1, 2, 3, 4, 5])
    expect((control('group-sort-start') as HTMLButtonElement).disabled).toBe(true)
  })

  it('keeps the draft after a failed save and permits retry', async () => {
    const wrapper = await open(); await select(2); await click('group-sort-end')
    mocks.updateSortOrder.mockRejectedValueOnce(new Error('Save unavailable'))
    await click('group-sort-save')
    expect(rows()).toEqual([1, 3, 4, 5, 2])
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(document.body.textContent).toContain('Save unavailable')
    await click('group-sort-save')
    expect(mocks.updateSortOrder).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('saved')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('locks editing and closing while saving, and suppresses duplicate submission', async () => {
    const saving = deferred<{ message: string }>(); mocks.updateSortOrder.mockReturnValue(saving.promise)
    const wrapper = await open(); await select(1); await click('group-sort-end')
    await click('group-sort-save'); await click('group-sort-save'); await click('group-sort-cancel')
    expect((control('group-sort-start') as HTMLButtonElement).disabled).toBe(true)
    expect((document.querySelector('[data-select-group="2"]') as HTMLInputElement).disabled).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(mocks.updateSortOrder).toHaveBeenCalledTimes(1)
    saving.resolve({ message: 'ok' }); await flushPromises()
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  it('offers retry after a load failure and disables saving an empty list', async () => {
    mocks.getAll.mockRejectedValueOnce(new Error('Load unavailable')).mockResolvedValueOnce([])
    await open()
    expect(document.body.textContent).toContain('Load unavailable')
    await click('group-sort-retry')
    expect(rows()).toEqual([])
    expect((control('group-sort-save') as HTMLButtonElement).disabled).toBe(true)
  })

  it('ignores an old load after close and reopen', async () => {
    const oldLoad = deferred<AdminGroup[]>(); mocks.getAll.mockReturnValueOnce(oldLoad.promise)
    const wrapper = await open()
    await wrapper.setProps({ show: false }); await wrapper.setProps({ show: true }); await flushPromises()
    oldLoad.resolve([{ ...groups[0], id: 99 }]); await flushPromises()
    expect(rows()).toEqual([1, 2, 3, 4, 5])
  })

  it('locates matches without filtering the target order', async () => {
    await open(); await search('group-sort-target-search', 'Group 4'); await click('group-sort-locate')
    expect(rows()).toEqual([1, 2, 3, 4, 5])
    expect(document.querySelector('[data-sort-row="4"]')?.getAttribute('data-located')).toBe('true')
    await search('group-sort-target-search', 'missing'); await click('group-sort-locate')
    expect(document.body.textContent).toContain('admin.groups.batchSort.noMatch')
  })

  it('moves the batch by pointer drop after the hovered row', async () => {
    await open(); await select(2); await select(4)
    const row = document.querySelector('[data-sort-row="3"]')!
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 160, height: 60 } as DOMRect)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => row) })
    pointer(control('group-sort-drag'), 'pointerdown', 10, 10)
    pointer(window, 'pointermove', 300, 150)
    pointer(window, 'pointerup', 300, 150)
    await flushPromises()
    expect(rows()).toEqual([1, 3, 2, 4, 5])
  })

  it.each([163, 165])('accepts the full insertion line beside a selected neighbour at y=%s', async y => {
    await open(); await select(1); await select(4)
    const row = document.querySelector('[data-sort-row="3"]')!
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 160, height: 60 } as DOMRect)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => control('group-sort-target-list')) })
    pointer(control('group-sort-drag'), 'pointerdown', 10, 10)
    pointer(window, 'pointermove', 300, y)
    pointer(window, 'pointerup', 300, y)
    await flushPromises()
    expect(rows()).toEqual([2, 3, 1, 4, 5])
  })

  it.each(['pointercancel', 'blur', 'pointerup'])('clears the moving announcement after %s outside a target', async type => {
    await open(); await select(2)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => document.body) })
    pointer(control('group-sort-drag'), 'pointerdown', 10, 10)
    pointer(window, 'pointermove', 200, 200)
    await flushPromises()
    expect(document.body.textContent).toContain('admin.groups.batchSort.dragging')
    pointer(window, type, 200, 200)
    await flushPromises()
    expect(document.body.textContent).toContain('admin.groups.batchSort.dragCancelled')
    expect(document.body.textContent).not.toContain('admin.groups.batchSort.dragging')
    expect(rows()).toEqual([1, 2, 3, 4, 5])
  })

  it('cancels pointer drag on Escape without closing or changing the order', async () => {
    const wrapper = await open(); await select(2)
    pointer(control('group-sort-drag'), 'pointerdown', 10, 10)
    pointer(window, 'pointermove', 200, 200)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    pointer(window, 'pointerup', 200, 200); await flushPromises()
    expect(rows()).toEqual([1, 2, 3, 4, 5])
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('auto-scrolls the target near its lower edge and cancels animation on pointer cancellation', async () => {
    let frame: FrameRequestCallback | undefined
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { frame = cb; return 12 })
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    await open(); await select(2)
    const list = control('group-sort-target-list')
    vi.spyOn(list, 'getBoundingClientRect').mockReturnValue({ left: 200, right: 500, top: 100, bottom: 400 } as DOMRect)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => list) })
    pointer(control('group-sort-drag'), 'pointerdown', 10, 10)
    pointer(window, 'pointermove', 300, 395)
    frame?.(16)
    expect(list.scrollTop).toBeGreaterThan(0)
    pointer(window, 'pointercancel', 300, 395)
    expect(cancel).toHaveBeenCalledWith(12)
    expect(rows()).toEqual([1, 2, 3, 4, 5])
  })
})
