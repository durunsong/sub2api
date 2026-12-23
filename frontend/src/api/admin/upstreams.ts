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
  async details(params: UsageFilter & { parent: string }) {
    return (await apiClient.get<UsageDetails>(`${path}/usage/details`, { params })).data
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
  group_by?: ReportGroup
  sort?: ReportSort
  direction?: 'asc' | 'desc'
  page?: number
  page_size?: number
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
  row_count: number
  rows: ReportRow[]
}

export type ReportGroup = 'supplier' | 'account' | 'model'
export type ReportSort = 'tokens' | 'requests'
export interface UsageCell extends Totals {
  supplier_id: number
  account_id: number
  supplier: string
  account: string
  model: string
}
export interface UsageDetails {
  accounts: ReportRow[]
  models: ReportRow[]
  rows: UsageCell[]
  row_count: number
  total: Totals
}
