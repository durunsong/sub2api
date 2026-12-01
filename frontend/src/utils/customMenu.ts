import type { CustomMenuItem } from '@/types'

export function resolveCustomMenuLabel(item: Pick<CustomMenuItem, 'label' | 'visibility'>, tutorialLabel: string): string {
  return item.visibility === 'user' && item.label.trim() === '文档'
    ? tutorialLabel
    : item.label
}

/** Historical user-facing tutorial menus remain reachable at their custom-page URLs. */
export function isLegacyGuideMenu(item: Pick<CustomMenuItem, 'label' | 'visibility'>): boolean {
  return item.visibility === 'user' && ['文档', '使用教程'].includes(item.label.trim())
}
