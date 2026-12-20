import { platformLabel } from '@/utils/platformColors'

interface SubscriptionPlanBadgeSource {
  group_name?: string
  name?: string
  description?: string | null
}

function isOpenAICompatibleGlm(platform: string, plan?: SubscriptionPlanBadgeSource): boolean {
  return platform === 'openai'
    && [plan?.group_name, plan?.name, plan?.description]
      .some(value => String(value || '').toLowerCase().includes('glm'))
}

export const ZHIPU_PLAN_FILTER = 'zhipu-glm'
export const CLAUDE_PLAN_FILTER = 'claude'

export function subscriptionPlanPlatformFilter(platform: string, plan?: SubscriptionPlanBadgeSource): string {
  if (isOpenAICompatibleGlm(platform, plan)) return ZHIPU_PLAN_FILTER
  if (platform === 'kiro' || platform === 'anthropic') return CLAUDE_PLAN_FILTER
  return platform
}

export function subscriptionPlanBadgePlatform(platform: string, plan?: SubscriptionPlanBadgeSource): string {
  if (isOpenAICompatibleGlm(platform, plan)) return 'zhipu'
  if (platform === 'kiro' || platform === 'anthropic' || platform === 'claude') return 'anthropic'
  return platform
}

export function subscriptionPlanBadgeLabel(
  platform: string,
  plan?: { group_name?: string; name?: string; description?: string },
): string {
  if (platform === 'kiro' || platform === 'anthropic') return 'Claude Max'
  if (isOpenAICompatibleGlm(platform, plan)) return 'GLM'
  return subscriptionPlanFilterLabel(platform)
}

export function subscriptionPlanFilterLabel(platform: string): string {
  if (platform === 'kiro' || platform === 'anthropic' || platform === 'claude') return 'Claude Max'
  if (platform === 'openai') return 'OpenAI(ChatGPT-Pro 50x)'
  if (platform === 'gemini') return 'Gemini Ultra'
  return platformLabel(platform)
}
