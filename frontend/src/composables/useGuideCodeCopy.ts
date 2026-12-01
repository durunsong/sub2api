import { h, render, watch, type Ref } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'

/** Attach controls after sanitization, without allowing buttons in authored HTML. */
export function useGuideCodeCopy(body: Ref<HTMLElement | undefined>, content: () => unknown) {
  const { t, locale } = useI18n()
  const { copyToClipboard } = useClipboard()
  watch([body, content, () => locale?.value], (_, __, cleanup) => {
    const disposers: (() => void)[] = []
    for (const code of body.value?.querySelectorAll('pre > code') ?? []) {
      if (!code.textContent) continue
      const pre = code.parentElement!
      const container = document.createElement('div')
      container.className = 'guide-code-block'
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'guide-code-copy'
      const icon = document.createElement('span')
      icon.setAttribute('aria-hidden', 'true')
      const label = document.createElement('span')
      label.className = 'sr-only'
      label.setAttribute('aria-live', 'polite')
      button.append(icon, label)
      const showState = (state: 'copy' | 'copied' | 'copyFailed') => {
        label.textContent = t(`common.${state}`)
        button.title = label.textContent
        button.dataset.state = state
        render(h(Icon, { name: state === 'copied' ? 'check' : 'clipboard', size: 'md' }), icon)
      }
      showState('copy')
      pre.replaceWith(container)
      container.append(pre, button)
      let active = true
      let timer: ReturnType<typeof setTimeout> | undefined
      const copy = async () => {
        if (button.disabled) return
        clearTimeout(timer)
        const hadFocus = document.activeElement === button
        button.disabled = true
        const success = await copyToClipboard(code.textContent ?? '')
        if (!active) return
        button.disabled = false
        showState(success ? 'copied' : 'copyFailed')
        // The legacy clipboard fallback temporarily focuses a textarea.
        if (hadFocus && document.activeElement === document.body) button.focus({ preventScroll: true })
        timer = setTimeout(() => showState('copy'), 2000)
      }
      button.addEventListener('click', copy)
      disposers.push(() => {
        active = false
        clearTimeout(timer)
        button.removeEventListener('click', copy)
        render(null, icon)
        container.replaceWith(pre)
      })
    }
    cleanup(() => disposers.forEach(dispose => dispose()))
  }, { flush: 'post', immediate: true })
}
