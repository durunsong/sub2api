import { apiClient } from '../client'

export interface SupplierAccount {
  id: number
  name: string
  platform: string
}
export interface Supplier {
  id: number
  name: string
  version: number
  accounts: SupplierAccount[]
}
export interface SupplierDraft {
  name: string
  version: number
  account_ids: number[]
}
const path = '/admin/upstreams'
export const upstreams = {
  async usage(params: UsageFilter) {
    return (await apiClient.get<UsageReport>(`${path}/usage`, { params })).data
  },
  async list() {
    return (await apiClient.get<Supplier[]>(path)).data
  },
  async options(supplier_id: number, q: string, page: number, page_size: number) {
    return (
      await apiClient.get<SupplierAccount[]>(`${path}/account-options`, {
        params: { supplier_id, q, page, page_size }
      })
    ).data
  },
  async save(id: number, body: SupplierDraft) {
    const result = id
      ? await apiClient.put(`${path}/${id}`, body)
      : await apiClient.post(path, body)
    return result.data as { id: number }
  }
}

export interface UsageFilter {
  days: number
  supplier_id?: number
  q: string
  vendor: string
}
export interface Totals {
  tokens: number
  requests: number
  input: number
  output: number
  write: number
  read: number
}
export interface ReportRow extends Totals {
  key: string
  name: string
}
export interface UsageReport {
  start: string
  end: string
  total: Totals
  trend: ReportRow[]
  vendors: ReportRow[]
  rows: ReportRow[]
}
