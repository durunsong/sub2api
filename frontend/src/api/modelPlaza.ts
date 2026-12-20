/**
 * Model Plaza API（公开端点，可匿名访问）
 * 以分组为中心的模型目录：只返回分组、倍率标签和可用模型信息，不返回任何价格。
 * 带 token 请求时后端会额外返回该用户有权限查看的专属分组。
 */

import { apiClient } from './client'
import type { UserPricingInterval, UserSupportedModelPricing } from './channels'

/** 官方参考价（USD per token，与计费目录同源；字段缺失 = 目录未覆盖）。 */
export interface PlazaOfficialPricing {
  input_price: number | null
  output_price: number | null
  /** 5m 缓存写入（= LiteLLM cache_creation）。 */
  cache_write_price: number | null
  /** 1h 缓存写入（LiteLLM cache_creation_above_1hr），多数模型缺失。 */
  cache_write_1h_price?: number | null
  cache_write_12h_price?: number | null
  cache_read_price: number | null
  /** 官方上下文阶梯，或按 billing_unit 计价的媒体规格（tier_label + per_request_price）。 */
  intervals?: UserPricingInterval[]
}

/**
 * 多档时的计价基准：
 * - whole_request：整单按所在档单价计价（目录阶梯、渠道区间）；
 * - marginal：仅超出阈值的部分按该档单价计价（平台旧规则）。
 */
export type PlazaLongContextBasis = 'whole_request' | 'marginal'

/** 分时倍率时段：配置时区当天 [start_time, end_time) 内整单实付乘 multiplier。 */
export interface PlazaTimePricingPeriod {
  start_time: string
  end_time: string
  multiplier: number
}

/** 计费会生效的分时倍率（仅倍率 ≠ 1 的时段，已按开始时间升序）。 */
export interface PlazaTimePricing {
  /** IANA 时区名，如 Asia/Shanghai。 */
  timezone: string
  /** true 时时段仅周一至周五生效，周末整天按标准价计费。 */
  weekdays_only?: boolean
  periods: PlazaTimePricingPeriod[]
}

export type PlazaType = 'text' | 'image' | 'video'
export type PlazaUnit = 'token' | 'image' | 'request' | 'second'

export interface PlazaModel {
  /** 独立于本站报价；旧接口未返回时只根据已公开的计费模式降级。 */
  model_type?: PlazaType
  billing_unit?: PlazaUnit
  /** 视频按秒报价中的按次例外，仅本站报价可见时提供。 */
  request_tiers?: string[]
  name: string
  platform: string
  /** 旧版响应兼容类型；当前模型广场接口不会返回价格字段。 */
  pricing?: UserSupportedModelPricing | null
  /** 旧版响应兼容类型；当前模型广场接口不会返回价格字段。 */
  official_pricing?: PlazaOfficialPricing | null
  /** 旧版响应兼容类型；当前模型广场接口不会返回计费参数。 */
  long_context_basis?: PlazaLongContextBasis
  /** 旧版响应兼容类型；当前模型广场接口不会返回计费参数。 */
  time_pricing?: PlazaTimePricing
}

export interface ModelPlazaGroup {
  id: number
  name: string
  /** 旧版响应兼容字段；当前接口只返回目录信息。 */
  description?: string
  platform: string
  /** 'standard' | 'subscription' */
  subscription_type?: string
  /** 模型广场筛选回退使用的分组实际费率；展示倍率未配置时生效。 */
  rate_multiplier?: number
  /** 仅用户展示与模型广场筛选使用，不参与计费。 */
  display_multiplier?: number
  /** 登录且管理员为该用户配了专属倍率时返回；生效倍率 = user_rate ?? rate_multiplier。 */
  user_rate_multiplier?: number
  peak_rate_enabled?: boolean
  peak_start?: string
  peak_end?: string
  peak_rate_multiplier?: number
  is_exclusive: boolean
  image_rate_independent?: boolean
  image_rate_multiplier?: number
  video_rate_independent?: boolean
  video_rate_multiplier?: number
  long_context_pricing_enabled?: boolean
  models: PlazaModel[]
}

export interface ModelPlazaResponse {
  /** 旧版目录说明兼容字段；当前接口不返回管理员价格说明。 */
  description?: string
  groups: ModelPlazaGroup[]
}

/** 获取模型广场数据。开关未启用时后端返回 404。 */
export async function getModelPlaza(options?: { signal?: AbortSignal }): Promise<ModelPlazaResponse> {
  const { data } = await apiClient.get<ModelPlazaResponse>('/model-plaza', {
    signal: options?.signal
  })
  return data
}

export const modelPlazaAPI = { getModelPlaza }

export default modelPlazaAPI
