import { apiClient } from '@/api/client'

export const dimensions = ['ip', 'browser', 'pair', 'device', 'networks', 'burst'] as const
export type Dimension = typeof dimensions[number]
export type SignupRule = { enabled: boolean; minutes: number; limit: number; action: 'record' | 'verify' | 'deny' }
export type SignupPolicy = Record<Dimension, SignupRule> & {
  enabled: boolean
  mode: 'observe' | 'gentle' | 'strict'
  login_captcha: boolean
  captcha: 'all' | 'off' | 'smart'
  missing: boolean
  unusual: boolean
  fast_key: boolean
  hold_minutes: number
}
export function defaultPolicy(): SignupPolicy {
  const rule = (limit: number, minutes = 1440): SignupRule => ({ enabled: true, minutes, limit, action: 'verify' })
  return {
    enabled: true, mode: 'observe', login_captcha: true, captcha: 'all',
    ip: rule(20), browser: rule(3), device: rule(5), pair: rule(3), networks: rule(5, 60), burst: rule(10, 1),
    missing: true, unusual: true, fast_key: true, hold_minutes: 60
  }
}

// Only a coarse, site-bound hint. Do not probe canvas, fonts, GPU or storage.
async function deviceHint(): Promise<string> {
  try {
    const { width, height } = window.screen
    const values = [location.origin, navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone,
      Math.round(Math.min(width, height) / 100), Math.round(Math.max(width, height) / 100), navigator.userAgent.split(' ')[0]]
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(values)))
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
  } catch { return '' }
}
export async function registrationChallenge(mode?: string, scene: 'issue' | 'register' = 'register'): Promise<boolean> {
  if (!mode) return true // older server
  try {
    const hint = await deviceHint()
    const { data } = await apiClient.post<{ required: boolean }>('/auth/registration-check', { hint }, {
      params: { scene }, timeout: 3500
    })
    return mode === 'smart' ? data.required : mode === 'all'
  } catch { return mode !== 'off' }
}
