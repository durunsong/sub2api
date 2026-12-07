import axios, { type AxiosAdapter } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api/client'
import { generateImages } from './api'

vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))
const originalAdapter = apiClient.defaults.adapter
const request = { model_id: '7:gpt-image-2', prompt: 'Private prompt', n: 1 }
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
const token = (id: number, suffix = 'fixture') => `fixture.${btoa(JSON.stringify({ user_id: id }))}.${suffix}`
function login(id: number) {
  localStorage.setItem('auth_user', JSON.stringify({ id }))
  localStorage.setItem('auth_token', token(id))
}
beforeEach(() => { localStorage.clear(); login(7) })
afterEach(() => { apiClient.defaults.adapter = originalAdapter; localStorage.clear() })

describe('image request session ownership', () => {
  it.each(['token', 'user', 'logout'])('rejects another tab changing %s before transport, without a billable request', async change => {
    const transport = vi.fn<AxiosAdapter>()
    apiClient.defaults.adapter = transport
    if (change === 'token') localStorage.setItem('auth_token', token(8))
    if (change === 'user') localStorage.setItem('auth_user', JSON.stringify({ id: 8 }))
    if (change === 'logout') localStorage.clear()
    // The real request interceptor attaches the latest shared token before the session check.
    const error = await generateImages(request, new AbortController().signal, 7).catch(error => error)
    expect(axios.isCancel(error)).toBe(true)
    expect(transport).not.toHaveBeenCalled()
  })

  it('allows a refreshed token belonging to the same user', async () => {
    localStorage.setItem('auth_token', token(7, 'refreshed'))
    const transport = vi.fn<AxiosAdapter>(async config => ({ data: { code: 0, data: { images: [{ b64_json: png, mime_type: 'image/png' }] } }, status: 200, statusText: 'OK', headers: {}, config }))
    apiClient.defaults.adapter = transport
    expect((await generateImages(request, new AbortController().signal, 7)).images).toHaveLength(1)
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport.mock.calls[0][0].headers.get('Authorization')).toBe(`Bearer ${token(7, 'refreshed')}`)
  })

  it.each([false, true])('discards an old response after a cross-tab login without clearing the new login (401: %s)', async unauthorized => {
    let finish!: () => void
    apiClient.defaults.adapter = async config => {
      await new Promise<void>(resolve => { finish = resolve })
      const response = { data: { code: 0, data: { images: [{ b64_json: png, mime_type: 'image/png' }] } }, status: unauthorized ? 401 : 200, statusText: '', headers: {}, config }
      if (unauthorized) throw new axios.AxiosError('Expired', 'ERR_BAD_REQUEST', config, undefined, response)
      return response
    }
    const result = generateImages(request, new AbortController().signal, 7).catch(error => error)
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    login(8)
    finish()
    expect(axios.isCancel(await result)).toBe(true)
    expect(localStorage.getItem('auth_token')).toBe(token(8))
    expect(JSON.parse(localStorage.getItem('auth_user')!).id).toBe(8)
  })
})
