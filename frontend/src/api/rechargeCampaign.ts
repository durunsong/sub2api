import { apiClient } from './client'

export interface CampaignTier { amount: number; gift: number }
export interface CampaignConfig {
  revision: number; campaign: number; locked: boolean; enabled: boolean
  dashboard: boolean; checkout: boolean; expanded: boolean; preheat: boolean
  hide_keys?: boolean; hide_subscriptions?: boolean; hide_orders?: boolean; hide_redeem?: boolean
  ended_early?: boolean
  hide_usage?: boolean; hide_countdown?: boolean; start_label?: string; end_label?: string
  start: string; end: string; days: number; percent: number; multiplier: number; budget?: number
  groups: number[]; tiers: CampaignTier[]; focus: number; theme: 'ruby' | 'jade'
  before_text: string; closed_text: string; details_text: string; wallet_text: string
  name: string; title: string; progress: string; cap: string; action: string; intro: string; note: string
}
export interface CampaignOrder {
  order_id: number; name: string; granted: number; used: number; revoked: number; withheld: number
  principal: number; refunded: number; created_at: string; expires_at: string; expired: boolean
  percent: number; groups: string[]; frozen: boolean
}
export interface CampaignView {
  server_now?: string; today_used?: number; next_transition?: string
  templates?: CampaignConfig[]
  has_history: boolean; next_expiry?: string
  credit_cents?: Record<number, number>; unfunded?: number[]
  config?: CampaignConfig
  state: string; principal_fen: number; granted: number; available: number
  used: number; revoked: number; expired: number; withheld: number
  group_names?: Record<number, string>; orders?: CampaignOrder[]
  spends?: { order_id: number; amount: number; created_at: string; group_id: number }[]
}
export type LedgerKind = 'grant' | 'spend'
export interface CampaignLedgerEntry {
  name: string; kind: LedgerKind; order_id: number; amount: number; created_at: string
  group_id?: number; api_key_id?: number; request_id?: string; expires_at?: string; revoked?: number
}
export interface CampaignLedgerQuery {
  kind: LedgerKind | ''; start_date: string; end_date: string; page: number; page_size: number; as_of?: string
}
const path = '/payment/recharge-campaign'
export const campaignAPI = {
  mine: (history = false) => apiClient.get<CampaignView>(path, { params: { history } }),
  ledger: (params: CampaignLedgerQuery) => apiClient.get<{ items: CampaignLedgerEntry[]; total: number; as_of: string }>(`${path}/ledger`, { params }),
  admin: () => apiClient.get<CampaignView>('/admin' + path),
  save: (config: CampaignConfig) => apiClient.put<CampaignConfig>('/admin' + path, config),
}
export function campaignDate(value: string, seconds = false) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, seconds ? 19 : 16).replace('T', ' ')
}
export const campaignStates: Record<string, string> = {
  syncing: '正在更新活动状态', active: '进行中', paused: '已暂停', before: '即将开始', draft: '未发布', ended: '已结束',
  exhausted: '剩余预算不足', incompatible: '当前充值规则不参与',
}
export function tierCredit(tier: CampaignTier, config: CampaignConfig, view?: CampaignView) {
  const cents = view?.credit_cents?.[tier.amount]
  if (cents != null) return cents / 100
  return Math.round(tier.gift * config.multiplier * 100) / 100
}
export const campaignPages = {
  dashboard: '仪表盘', keys: 'API 密钥', usage: '使用记录页', subscriptions: '我的订阅',
  checkout: '余额充值页', orders: '我的订单', redeem: '兑换页',
} as const
export type CampaignPage = keyof typeof campaignPages
// New placements use negative flags so already published campaigns work without republishing.
export function pageEnabled(c: CampaignConfig, page: CampaignPage) {
  return page === 'dashboard' || page === 'checkout' ? c[page] : !c[`hide_${page}`]
}
export function campaignVisible(view: CampaignView | undefined, page: CampaignPage) {
  const c = view?.config
  if (!view || !c?.locked || !c.enabled) return false
  if (view.state !== 'active' && !(view.state === 'before' && c.preheat)) return false
  return pageEnabled(c, page)
}
export function campaignQuote(view: CampaignView | undefined, amount: number) {
  if (!view?.config || view.state !== 'active' || !campaignVisible(view, 'checkout') || amount <= 0) return 0
  const fen = view.principal_fen + Math.round(amount * 100)
  const tier = [...view.config.tiers].reverse().find(t => t.amount * 100 <= fen)
  if (!tier || view.unfunded?.includes(tier.amount)) return 0
  return Math.max(0, Math.round((tierCredit(tier, view.config, view) - view.granted) * 100) / 100)
}

// The server decides which boundary applies; never trust the device calendar.
export function campaignRemaining(view: CampaignView) {
  if (!view.server_now || view.state === 'draft' || view.state === 'ended') return
  const target = view.state === 'before' ? view.next_transition ?? view.config?.start : view.config?.end
  if (!target) return
  const ms = Date.parse(target) - Date.parse(view.server_now)
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined
}
