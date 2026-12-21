/**
 * User Subscription API
 * API for regular users to view their own subscriptions and progress
 */

import { apiClient } from './client'
import type { UserSubscription, SubscriptionProgress, SubscriptionResetHistory, PaginatedResponse } from '@/types'

export async function getResetHistory(
  subscriptionId: number,
  page = 1,
  pageSize = 20,
  signal?: AbortSignal
): Promise<PaginatedResponse<SubscriptionResetHistory>> {
  const { data } = await apiClient.get<PaginatedResponse<SubscriptionResetHistory>>(
    `/subscriptions/${subscriptionId}/reset-history`,
    { params: { page, page_size: pageSize }, signal }
  )
  return data
}

/**
 * Subscription summary for user dashboard
 */
export interface SubscriptionSummary {
  active_count: number
  total_used_usd: number
  subscriptions: Array<{
    id: number
    group_id: number
    group_name: string
    status: string
    daily_used_usd?: number
    daily_limit_usd?: number
    weekly_used_usd?: number
    weekly_limit_usd?: number
    monthly_used_usd?: number
    monthly_limit_usd?: number
    expires_at?: string
  }>
}

/**
 * Get list of current user's subscriptions
 */
export async function setAutoReset(subscriptionId: number, enabled: boolean): Promise<UserSubscription> {
  const { data } = await apiClient.put<UserSubscription>(`/subscriptions/${subscriptionId}/auto-reset`, { enabled })
  return data
}

export async function getMySubscriptions(): Promise<UserSubscription[]> {
  const response = await apiClient.get<UserSubscription[]>('/subscriptions')
  return response.data
}

/**
 * Get current user's active subscriptions
 */
export async function getActiveSubscriptions(): Promise<UserSubscription[]> {
  const response = await apiClient.get<UserSubscription[]>('/subscriptions/active')
  return response.data
}

export interface SubscriptionProgressInfo {
  subscription: UserSubscription
  progress: SubscriptionProgress
}

/** Get the active subscriptions and progress calculated from the same snapshot. */
export async function getSubscriptionsProgress(): Promise<SubscriptionProgressInfo[]> {
  const response = await apiClient.get<SubscriptionProgressInfo[]>('/subscriptions/progress')
  return response.data
}

/**
 * Get subscription summary for dashboard display
 */
export async function getSubscriptionSummary(): Promise<SubscriptionSummary> {
  const response = await apiClient.get<SubscriptionSummary>('/subscriptions/summary')
  return response.data
}

/** Consume one reset card and restart the subscription for its validity period. */
export async function consumeResetCard(
  subscriptionId: number,
  validityDays: number,
  idempotencyKey: string
): Promise<UserSubscription> {
  const response = await apiClient.post<UserSubscription>(
    `/subscriptions/${subscriptionId}/reset-cards/consume`,
    { validity_days: validityDays },
    { headers: { 'Idempotency-Key': idempotencyKey } }
  )
  return response.data
}

/**
 * Get progress for a specific subscription
 */
export async function getSubscriptionProgress(
  subscriptionId: number
): Promise<SubscriptionProgress> {
  const response = await apiClient.get<SubscriptionProgress>(
    `/subscriptions/${subscriptionId}/progress`
  )
  return response.data
}

export default {
  getResetHistory,
  getMySubscriptions,
  getActiveSubscriptions,
  getSubscriptionsProgress,
  getSubscriptionSummary,
  consumeResetCard,
  setAutoReset,
  getSubscriptionProgress
}
