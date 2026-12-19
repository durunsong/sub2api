<template>
  <header class="app-header sticky top-0 z-30 border-b border-gray-200 bg-white dark:border-dark-700 dark:bg-dark-900">
    <div class="header-row flex h-16 items-center gap-4 px-6">
      <div class="mr-auto flex min-w-0 items-center gap-2">
        <button
          class="btn-ghost btn-icon shrink-0 lg:hidden"
          :aria-label="t('common.toggleMenu')"
          @click="toggleMobileSidebar"
        >
          <Icon name="menu" />
        </button>
        <div class="min-w-0">
          <h1 :title="pageTitle" class="truncate text-lg font-semibold text-gray-900 dark:text-white">
            {{ pageTitle }}
          </h1>
          <p v-if="pageDescription" :title="pageDescription" class="page-description truncate text-xs text-gray-500 dark:text-dark-400">
            {{ pageDescription }}
          </p>
        </div>
      </div>

      <div class="header-actions flex shrink-0 items-center gap-4">
        <div ref="servicesRef" class="contents" @keydown.esc="dismissServices" @focusout="onServicesFocusOut">
          <button
            ref="moreRef"
            type="button"
            class="more-button service-link"
            :aria-label="t('common.more')"
            :aria-expanded="servicesOpen"
            :aria-controls="servicesId"
            @click="servicesOpen = !servicesOpen"
          >
            <Icon name="more" />
          </button>
          <div :id="servicesId" class="services" :class="{ 'is-open': servicesOpen }">
            <nav class="flex items-center gap-1" :aria-label="t('common.more')">
              <router-link
                v-if="user"
                to="/invoice"
                :title="t('invoice.title')"
                :aria-label="t('invoice.title')"
                class="service-link"
                active-class="service-active"
                @click="servicesOpen = false"
              >
                <Icon name="document" />
                <span>{{ t('invoice.title') }}</span>
              </router-link>
              <SupportContact />
              <router-link
                v-if="user"
                to="/guides"
                :title="t('nav.docs')"
                :aria-label="t('nav.docs')"
                class="service-link"
                active-class="service-active"
                @click="servicesOpen = false"
              >
                <Icon name="book" />
                <span>{{ t('nav.docs') }}</span>
              </router-link>
              <router-link
                v-if="user && modelPlazaEnabled"
                :to="{ path: '/model-plaza', query: { embedded: '1' } }"
                :title="t('nav.modelPlaza')"
                :aria-label="t('nav.modelPlaza')"
                class="service-link"
                active-class="service-active"
                @click="servicesOpen = false"
              >
                <Icon name="grid" />
                <span>{{ t('nav.modelPlaza') }}</span>
              </router-link>
            </nav>
            <LocaleSwitcher header />
            <!-- Mount once: the progress control fetches subscriptions on mount. -->
            <SubscriptionProgressMini v-if="user && subscriptionFeatureEnabled" class="header-subscription" />
          </div>
        </div>
        <AnnouncementBell v-if="user" />

        <div
          v-if="user"
          role="group"
          class="balance group relative flex items-center gap-2 rounded-lg bg-primary-50 px-3 py-1.5 text-sm font-semibold tabular-nums text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"
          tabindex="0"
          :aria-label="`${balanceAvailableText} ${formatHeaderMoney(availableBalance)}, ${balanceFrozenLabel}, ${balanceTotalText} ${formatHeaderMoney(totalBalance)}`"
        >
          <svg class="wallet-icon h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true">
            <path d="M19.5 8H5a2 2 0 0 1-.4-4l11-2a2 2 0 0 1 2.4 2v4M3 6v12a2.5 2.5 0 0 0 2.5 2.5h14A1.5 1.5 0 0 0 21 19V9.5A1.5 1.5 0 0 0 19.5 8Z" />
            <path d="M21 12h-4a2 2 0 1 0 0 4h4" />
          </svg>
          <span class="balance-amount truncate">{{ formatHeaderMoney(availableBalance) }}</span>
          <span
            v-if="frozenBalance > 0"
            class="frozen-amount max-w-40 truncate rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-200"
          >
            {{ balanceFrozenLabel }}
          </span>
          <div
            class="pointer-events-none absolute right-0 top-full mt-2 hidden w-56 rounded-lg border border-gray-200 bg-white p-3 text-xs font-normal shadow-lg group-hover:block group-focus:block dark:border-dark-700 dark:bg-dark-800"
          >
            <div class="flex items-center justify-between">
              <span class="text-gray-500 dark:text-dark-400">{{ balanceAvailableText }}</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ formatHeaderMoney(availableBalance) }}</span>
            </div>
            <div class="mt-2 flex items-center justify-between">
              <span class="text-gray-500 dark:text-dark-400">{{ balanceFrozenText }}</span>
              <span class="font-medium text-amber-700 dark:text-amber-200">{{ formatHeaderMoney(frozenBalance) }}</span>
            </div>
            <div class="mt-2 border-t border-gray-100 pt-2 dark:border-dark-700">
              <div class="flex items-center justify-between">
                <span class="text-gray-500 dark:text-dark-400">{{ balanceTotalText }}</span>
                <span class="font-semibold text-gray-900 dark:text-white">{{ formatHeaderMoney(totalBalance) }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- User Dropdown -->
        <div v-if="user" ref="dropdownRef" class="account relative" @keydown.esc="closeDropdown">
          <button
            @click="toggleDropdown"
            class="flex h-11 items-center gap-2 rounded-lg px-1 transition-colors hover:bg-gray-100 dark:hover:bg-dark-800"
            :aria-label="t('common.userMenu')"
            :aria-expanded="dropdownOpen"
          >
            <div class="flex h-[34px] w-[34px] items-center justify-center overflow-hidden rounded-full bg-primary-600 text-[13px] font-semibold text-white">
              <img
                v-if="avatarUrl"
                :src="avatarUrl"
                :alt="displayName"
                class="h-full w-full object-cover"
              >
              <span v-else>{{ userInitials }}</span>
            </div>
            <div class="account-name max-w-28 text-left">
              <div class="truncate text-sm font-medium text-gray-900 dark:text-white">
                {{ displayName }}
              </div>
              <div class="text-xs text-gray-500 dark:text-dark-400">
                {{ t('admin.users.roles.' + user.role) }}
              </div>
            </div>
            <Icon name="chevronDown" size="sm" class="account-chevron text-gray-400" />
          </button>

          <!-- Dropdown Menu -->
          <transition name="dropdown">
            <div v-if="dropdownOpen" class="dropdown right-0 mt-2 w-60 break-words">
              <!-- User Info -->
              <div class="border-b border-gray-100 px-4 py-3 dark:border-dark-700">
                <div class="text-sm font-medium text-gray-900 dark:text-white">
                  {{ displayName }}
                </div>
                <div class="text-xs text-gray-500 dark:text-dark-400">{{ user.email }}</div>
              </div>

              <!-- Full amounts remain available when the inline summary is compact. -->
              <div class="account-balance border-b border-gray-100 px-4 py-2 dark:border-dark-700">
                <div class="text-xs text-gray-500 dark:text-dark-400">
                  {{ t('common.balance') }}
                </div>
                <div class="text-sm font-semibold text-primary-600 dark:text-primary-400">
                  {{ formatHeaderMoney(availableBalance) }}
                </div>
                <div v-if="frozenBalance > 0" class="mt-1 text-xs text-amber-600 dark:text-amber-300">
                  {{ balanceFrozenText }} {{ formatHeaderMoney(frozenBalance) }}
                </div>
              </div>

              <div class="py-1">
                <router-link to="/profile" @click="closeDropdown" class="dropdown-item">
                  <Icon name="user" size="sm" />
                  {{ t('nav.profile') }}
                </router-link>

                <router-link to="/keys" @click="closeDropdown" class="dropdown-item">
                  <Icon name="key" size="sm" />
                  {{ t('nav.apiKeys') }}
                </router-link>

                <a
                  v-if="authStore.isAdmin"
                  href="https://github.com/Wei-Shaw/sub2api"
                  target="_blank"
                  rel="noopener noreferrer"
                  @click="closeDropdown"
                  class="dropdown-item"
                >
                  <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                    <path
                      fill-rule="evenodd"
                      clip-rule="evenodd"
                      d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.604-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.464-1.11-1.464-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0112 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z"
                    />
                  </svg>
                  {{ t('nav.github') }}
                </a>

              </div>

              <!-- Contact Support (only show if configured) -->
              <div
                v-if="contactInfo"
                class="border-t border-gray-100 px-4 py-2.5 dark:border-dark-700"
              >
                <div class="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                  <svg
                    class="h-3.5 w-3.5 flex-shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    stroke-width="1.5"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 01-.825-.242m9.345-8.334a2.126 2.126 0 00-.476-.095 48.64 48.64 0 00-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0011.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155"
                    />
                  </svg>
                  <span>{{ t('common.contactSupport') }}:</span>
                  <span class="font-medium text-gray-700 dark:text-gray-300">{{
                    contactInfo
                  }}</span>
                </div>
              </div>

              <div v-if="showOnboardingButton" class="border-t border-gray-100 py-1 dark:border-dark-700">
                <button @click="handleReplayGuide" class="dropdown-item w-full">
                  <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                    <path
                      d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 14a1 1 0 110 2 1 1 0 010-2zm1.07-7.75c0-.6-.49-1.25-1.32-1.25-.7 0-1.22.4-1.43 1.02a1 1 0 11-1.9-.62A3.41 3.41 0 0111.8 5c2.02 0 3.25 1.4 3.25 2.9 0 2-1.83 2.55-2.43 3.12-.43.4-.47.75-.47 1.23a1 1 0 01-2 0c0-1 .16-1.82 1.1-2.7.69-.64 1.82-1.05 1.82-2.06z"
                    />
                  </svg>
                  {{ $t('onboarding.restartTour') }}
                </button>
              </div>

              <div class="border-t border-gray-100 py-1 dark:border-dark-700">
                <button
                  @click="handleLogout"
                  class="dropdown-item w-full text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
                >
                  <svg
                    class="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    stroke-width="1.5"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75"
                    />
                  </svg>
                  {{ t('nav.logout') }}
                </button>
              </div>
            </div>
          </transition>
        </div>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { ref, computed, useId } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore, useAuthStore, useOnboardingStore } from '@/stores'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import SupportContact from '@/components/common/SupportContact.vue'
import SubscriptionProgressMini from '@/components/common/SubscriptionProgressMini.vue'
import AnnouncementBell from '@/components/common/AnnouncementBell.vue'
import Icon from '@/components/icons/Icon.vue'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveRouteMetaKeys } from '@/router/title'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { resolveCustomMenuLabel } from '@/utils/customMenu'

const router = useRouter()
const route = useRoute()
const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const adminSettingsStore = useAdminSettingsStore()
const onboardingStore = useOnboardingStore()

const user = computed(() => authStore.user)
const servicesId = useId()
const servicesRef = ref<HTMLElement | null>(null)
const moreRef = ref<HTMLButtonElement | null>(null)
const servicesOpen = ref(false)
const dropdownOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)
const contactInfo = computed(() => appStore.contactInfo.trim())
const modelPlazaEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.modelPlaza))
const avatarUrl = computed(() => user.value?.avatar_url?.trim() || '')
const availableBalance = computed(() => Number(user.value?.balance || 0))
const frozenBalance = computed(() => Number(user.value?.frozen_balance || 0))
const totalBalance = computed(() => availableBalance.value + frozenBalance.value)
const balanceAvailableText = computed(() => t('common.availableBalance') === 'common.availableBalance' ? '可用余额' : t('common.availableBalance'))
const balanceFrozenText = computed(() => t('common.frozenBalance') === 'common.frozenBalance' ? '冻结金额' : t('common.frozenBalance'))
const balanceTotalText = computed(() => t('common.totalBalance') === 'common.totalBalance' ? '总余额' : t('common.totalBalance'))
const balanceFrozenLabel = computed(() => `${balanceFrozenText.value} ${formatHeaderMoney(frozenBalance.value)}`)

// 只在标准模式的管理员下显示新手引导按钮
const showOnboardingButton = computed(() => {
  return !authStore.isSimpleMode && user.value?.role === 'admin'
})

const userInitials = computed(() => {
  if (!user.value) return ''
  // Prefer username, fallback to email
  if (user.value.username) {
    return user.value.username.substring(0, 2).toUpperCase()
  }
  if (user.value.email) {
    // Get the part before @ and take first 2 chars
    const localPart = user.value.email.split('@')[0]
    return localPart.substring(0, 2).toUpperCase()
  }
  return ''
})

const displayName = computed(() => {
  if (!user.value) return ''
  return user.value.username || user.value.email?.split('@')[0] || ''
})

// 订阅功能关闭时不挂载顶栏订阅徽章（组件 onMounted 会拉取订阅接口）。
const subscriptionFeatureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))

// /purchase 的标题/描述随站点计费模式切换，与 document.title 共用同一解析。
const routeMetaKeys = computed(() => resolveRouteMetaKeys(route, {
  billingMode: resolveSiteBillingMode(appStore.cachedPublicSettings),
}))

const pageTitle = computed(() => {
  // For custom pages, use the menu item's label instead of generic "自定义页面"
  if (route.name === 'CustomPage') {
    const id = route.params.id as string
    const publicItems = appStore.cachedPublicSettings?.custom_menu_items ?? []
    const menuItem = publicItems.find((item) => item.id === id)
      ?? (authStore.isAdmin ? adminSettingsStore.customMenuItems.find((item) => item.id === id) : undefined)
    if (menuItem?.label) return resolveCustomMenuLabel(menuItem, t('nav.docs'))
  }
  const titleKey = routeMetaKeys.value.titleKey
  if (titleKey) {
    return t(titleKey)
  }
  return (route.meta.title as string) || ''
})

const pageDescription = computed(() => {
  const descKey = routeMetaKeys.value.descriptionKey
  if (descKey) {
    return t(descKey)
  }
  return (route.meta.description as string) || ''
})

function toggleMobileSidebar() {
  appStore.toggleMobileSidebar()
}

function toggleDropdown() {
  dropdownOpen.value = !dropdownOpen.value
}

function closeDropdown() {
  dropdownOpen.value = false
}

async function handleLogout() {
  closeDropdown()
  try {
    await authStore.logout()
  } catch (error) {
    // Ignore logout errors - still redirect to login
    console.error('Logout error:', error)
  }
  await router.push('/login')
}

function handleReplayGuide() {
  closeDropdown()
  onboardingStore.replay()
}

function formatHeaderMoney(value: number) {
  if (!Number.isFinite(value)) return '$0.00'
  // Keep the existing rounding, including values near a half-cent.
  const [whole, fraction] = value.toFixed(2).split('.')
  if (!fraction) return `$${whole}`
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`
}

function dismissServices() {
  if (!servicesOpen.value) return
  servicesOpen.value = false
  moreRef.value?.focus()
}

function onServicesFocusOut(event: FocusEvent) {
  if (event.relatedTarget && !servicesRef.value?.contains(event.relatedTarget as Node)) {
    servicesOpen.value = false
  }
}

onClickOutside(servicesRef, () => { servicesOpen.value = false })
onClickOutside(dropdownRef, closeDropdown)
</script>

<style scoped>
.app-header {
  container-type: inline-size;
}

.services { display: contents; }
.services nav {
  @apply relative pr-4;
}
.services nav::after {
  @apply absolute right-0 h-5 w-px bg-gray-200 dark:bg-dark-700;
  content: '';
}
.service-link {
  @apply flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-dark-300 dark:hover:bg-dark-800 dark:hover:text-white;
}
.service-link > svg { width: 18px; height: 18px; stroke-width: 1.75; }
.service-link.service-active {
  @apply bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300;
}
.more-button, .account-balance { display: none; }
.balance-amount { max-width: 10rem; }
.header-subscription { order: 1; }
.balance, .account { order: 2; }

/* Width here is the space remaining after the expanded or collapsed sidebar. */
@container (max-width: 1380px) {
  .header-actions:has(.frozen-amount, .header-subscription) .account-name { display: none; }
}
@container (max-width: 1240px) {
  .header-actions { gap: 8px; }
  .frozen-amount { display: none; }
  .account-balance { display: block; }
}
@container (max-width: 1080px) {
  .account-name, .account-chevron { display: none; }
}
@container (720px < width <= 1080px) {
  .header-actions:has(.header-subscription) .service-link span,
  .header-actions:has(.header-subscription) :deep(.support-label) { display: none; }
}
@container (max-width: 930px) {
  .service-link span, .services :deep(.support-label), .services :deep(.locale-detail) { display: none; }
  .header-row { gap: 8px; padding-inline: 16px; }
  .services nav { padding-right: 8px; }
}
@container (max-width: 720px) {
  .header-row { padding-inline: 8px; }
  .header-row h1 { font-size: 16px; }
  .page-description, .wallet-icon, .services, .services nav::after { display: none; }
  .more-button { display: flex; }
  .header-actions { gap: 2px; }
  .services.is-open {
    @apply absolute right-2 top-full z-50 mt-1 flex w-60 flex-col gap-1 overflow-y-auto rounded-xl border border-gray-200 bg-white p-2 shadow-lg dark:border-dark-700 dark:bg-dark-800;
    max-height: calc(100dvh - 5rem);
  }
  .services nav { flex-direction: column; align-items: stretch; padding: 0; }
  .services.is-open .service-link span, .services.is-open :deep(.support-label),
  .services.is-open :deep(.locale-detail) { display: inline; }
  .services .service-link, .services :deep(button) { width: 100%; min-height: 40px; }
  /* Nested popovers expand in place so they stay inside the scrollable menu. */
  .services :deep([role="region"]), .services :deep(button + div.absolute) {
    position: static;
    width: 100%;
    margin-top: 0;
    box-shadow: none;
  }
  .balance { padding-inline: 7px; font-size: 13px; }
  .balance-amount { max-width: 28cqw; }
}
@container (max-width: 365px) {
  .balance { display: none; }
}

.dropdown-enter-active,
.dropdown-leave-active {
  transition: all 0.2s ease;
}

.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: scale(0.95) translateY(-4px);
}
</style>
