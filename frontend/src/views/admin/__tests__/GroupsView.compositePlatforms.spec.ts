import { describe, expect, it } from 'vitest'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import { imageRouteDraft, imageRouteOptions } from '../compositeImagePresets'

describe('GroupsView Composite route options', () => {
  it('offers Kimi, Zhipu GLM, and DeepSeek as route targets', () => {
    expect(CONCRETE_PLATFORM_OPTIONS.map((option) => option.value)).toEqual(
      expect.arrayContaining(['kimi', 'zhipu', 'deepseek', 'minimax', 'opencode_go'])
    )
  })
})


describe('unified image route presets', () => {
  it('only drafts exact, disabled routes without changing prices or access', () => {
    expect(new Set(imageRouteOptions.map(o => o.value)).size).toBe(imageRouteOptions.length)
    for (const [model, platform] of [['gpt-image-2.6-flare','openai'],['Nano Banana Pro','openai'],['Seedream 5.5','openai'],['Midjourney V8.2','openai'],['grok-imagine-image','grok'],['gemini-3.1-flash-image','gemini']]) {
      expect(imageRouteDraft(model)).toEqual({ public_model:model, upstream_model:model, match_type:'exact', endpoint:'images', target_platform:platform, enabled:false })
    }
    expect(imageRouteDraft('unknown')).toBeUndefined()
  })
})
