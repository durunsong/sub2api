import { h, render, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from './useClipboard'

/** Add trusted controls after Markdown sanitization; authored HTML cannot add buttons. */
export function useGuideHeadingLinks(body: Ref<HTMLElement | undefined>, content: () => string) {
  const route = useRoute()
  const router = useRouter()
  const { t, locale } = useI18n()
  const { copyToClipboard } = useClipboard()
  watch([body, content, () => route.path, () => locale.value], (_, __, cleanup) => {
    if (!body.value || route.name !== 'Guides') return
    const disposers: (() => void)[] = []
    for (const heading of body.value?.querySelectorAll<HTMLElement>('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]') ?? []) {
      const title = heading.textContent ?? ''
      const location = { path: route.path, hash: `#${heading.id}` }
      const href = router.resolve(location).href
      const controls = document.createElement('span')
      controls.className = 'guide-heading-actions'
      const anchor = document.createElement('a')
      anchor.className = 'guide-heading-link'
      anchor.href = href
      anchor.textContent = '#'
      anchor.title = t('guideReader.sectionLink', { title })
      anchor.setAttribute('aria-label', anchor.title)
      const navigate = async (event: MouseEvent) => {
        if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
        event.preventDefault()
        let currentHash = route.hash
        try { currentHash = decodeURIComponent(currentHash) } catch { /* Navigate malformed fragments normally. */ }
        if (currentHash !== location.hash) await router.push(location)
        if (heading.isConnected) heading.scrollIntoView?.({ block: 'start' })
      }
      anchor.addEventListener('click', navigate)
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'guide-heading-copy'
      button.title = t('guideReader.copySectionLink', { title })
      button.setAttribute('aria-label', button.title)
      render(h(Icon, { name: 'link', size: 'sm', 'aria-hidden': 'true' }), button)
      const copy = async () => {
        const focused = document.activeElement === button
        await copyToClipboard(new URL(href, window.location.origin).href)
        if (focused && button.isConnected && document.activeElement === document.body) button.focus({ preventScroll: true })
      }
      button.addEventListener('click', copy)
      controls.append(anchor, button)
      heading.append(controls)
      disposers.push(() => {
        anchor.removeEventListener('click', navigate)
        button.removeEventListener('click', copy)
        render(null, button)
        controls.remove()
      })
    }
    cleanup(() => disposers.forEach(dispose => dispose()))
  }, { flush: 'post', immediate: true })
}
