// Drafts only. Availability comes from bound accounts and the group's public allowlist.
const families = {
  openai: ['gpt-image-2', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'Nano Banana', 'Nano Banana Pro', 'Nano Banana 2', 'Nano Banana 2.1', 'Nano Banana 2.1 4K', 'Seedream 5.0 Pro', 'Seedream 5.5', 'Midjourney V7', 'Midjourney V8.2'],
  grok: ['grok-imagine-image', 'grok-imagine-image-2.0'],
  gemini: ['gemini-2.5-flash-image', 'gemini-3-pro-image', 'gemini-3.1-flash-image'],
} as const

export const imageRouteOptions = Object.values(families).flatMap(models => [...models].map(value => ({ label: value, value })))
export function imageRouteDraft(model: unknown) {
  for (const platform of Object.keys(families) as Array<keyof typeof families>) {
    if (typeof model === 'string' && (families[platform] as readonly string[]).includes(model)) {
      return { public_model: model, upstream_model: model, target_platform: platform, match_type: 'exact', endpoint: 'images', enabled: false } as const
    }
  }
}
