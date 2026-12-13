import { apiClient } from './client'

// Keep this order for the multiline text shared with support.
export const invoiceLimits = {
  account_name: 200,
  bank_name: 200,
  bank_account: 80,
  credit_code: 64,
  bank_address: 300,
  company_address: 300,
  phone: 64
} as const
export type InvoiceField = keyof typeof invoiceLimits
export const invoiceKeys = Object.keys(invoiceLimits) as InvoiceField[]
export type InvoiceFields = Record<InvoiceField, string>
export type InvoiceProfile = InvoiceFields & { user_id: number; version: number; account: string }

function path(adminId?: number) {
  return adminId === undefined ? '/user/invoice' : `/admin/users/${adminId}/invoice`
}

export async function getInvoice(signal: AbortSignal, adminId?: number) {
  return (await apiClient.get<InvoiceProfile>(path(adminId), { signal })).data
}

export async function saveInvoice(data: Omit<InvoiceProfile, 'account'>, signal: AbortSignal, adminId?: number) {
  return (await apiClient.put<{ version: number }>(path(adminId), data, { signal })).data
}
