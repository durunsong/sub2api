import { apiClient } from './client'

export interface AnnualReport {
  year: number
  preview: boolean
  from: string
  until: string
  member_days?: number
  days: number
  streak: number
  requests: number
  months: { days: number; requests: number; retained: boolean }[]
  tokens: [number, number, number, number]
  model_count: number
  models: { name: string; requests: number }[]
}

export interface AnnualStatus {
  available: boolean
  new: boolean
  invite: boolean
  banner: boolean
}

export type AnnualAction = 'open' | 'claim' | 'later' | 'dismiss'
const base = '/usage/annual-report'
export const annualAPI = {
  status: async () => (await apiClient.get<AnnualStatus>(`${base}/status`)).data,
  act: async (action: AnnualAction) =>
    (await apiClient.post<AnnualStatus & { report?: AnnualReport }>(`${base}/${action}`)).data
}
