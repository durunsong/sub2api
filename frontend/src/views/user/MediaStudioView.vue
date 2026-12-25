<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import ImageStudioView from './ImageStudioView.vue';
import StudioTabs from '@/features/video-studio/components/StudioTabs.vue';
import EcommerceSkillCatalog from '@/features/image-studio/ecommerce/catalog/EcommerceSkillCatalog.vue';
import Icon from '@/components/icons/Icon.vue';
import EcommerceProjectsPanel from '@/features/image-studio/ecommerce/EcommerceProjectsPanel.vue';
import { useAuthStore } from '@/stores/auth';
const auth = useAuthStore();
const Production = defineAsyncComponent(() => import('@/features/video-studio/production/Production.vue'));
const professional = ref(false), visitedProduction = ref(false);
watch(professional, on => { if (on) visitedProduction.value = true; });
const VideoStudio = defineAsyncComponent(() => import('@/features/video-studio/components/VideoStudio.vue'));
const route = useRoute(), router = useRouter(), { t } = useI18n();
const routeTab = () => route.query.tab === 'video' || route.query.tab === 'ecommerce' ? route.query.tab : 'image';
const tab = ref<'image' | 'video' | 'ecommerce'>(routeTab()), visitedVideo = ref(tab.value === 'video'), fullscreen = ref(false);
watch(tab, value => { if (value === 'video')
    visitedVideo.value = true; void router.replace({ query: { ...route.query, tab: value } }); }, { immediate: true });
watch(() => route.query.tab, () => { tab.value = routeTab(); });
function escape(event: KeyboardEvent) { if (event.key === 'Escape' && tab.value !== 'image' && !document.querySelector('[role="dialog"]') && !event.defaultPrevented)
    fullscreen.value = false; }
document.addEventListener('keydown', escape);
onBeforeUnmount(() => document.removeEventListener('keydown', escape));
</script>
<template>
<ImageStudioView :inactive="tab!=='image'" v-model:workspace-fullscreen="fullscreen">
<template #workspace-tabs>
<StudioTabs v-model="tab" compact ecommerce />
</template>
<template #workspace-actions>
<div v-if="tab==='video'" class="flex gap-1 rounded-lg bg-gray-100 p-1 dark:bg-dark-800">
<button v-for="mode in (['quick','pro'] as const)" :key="mode" type="button" class="rounded-md px-3 py-1.5 text-sm" :class="professional===(mode==='pro') && 'bg-white shadow-sm dark:bg-dark-600'" :aria-pressed="professional===(mode==='pro')" @click="professional=mode==='pro'">{{ t(`production.${mode}`) }}</button>
</div>
<button v-if="tab!=='image'" type="button" class="inline-flex min-h-11 items-center gap-2 px-3 text-sm text-primary-700 dark:text-primary-400" :aria-pressed="fullscreen" @click="fullscreen=!fullscreen">
<Icon :name="fullscreen?'minimize':'maximize'" size="md" />{{t(fullscreen?'videoStudio.exitFullscreen':'videoStudio.fullscreen')}}</button>

</template>
<template #ecommerce-workspace>
<div v-if="tab==='ecommerce' && auth.user?.id" :key="auth.user.id" id="studio-panel-ecommerce" role="tabpanel" aria-labelledby="studio-tab-ecommerce" class="ecommerce-workspace">
<div class="workspace-grid">
<EcommerceProjectsPanel :userID="auth.user.id" />
<EcommerceSkillCatalog :userID="auth.user.id" />
</div>
</div>
</template>
<template #video-workspace>
<div v-if="visitedVideo" v-show="tab==='video'" id="studio-panel-video" role="tabpanel" aria-labelledby="studio-tab-video" :class="{'video-fullscreen':fullscreen}">
<VideoStudio v-show="!professional" :active="tab==='video' && !professional" />
<Production v-if="visitedProduction && auth.user?.id" v-show="professional" :key="auth.user.id" :user="auth.user.id" :active="tab==='video' && professional" />
</div>
</template>
</ImageStudioView>
</template>
<style scoped>
.ecommerce-workspace { container: workspace / inline-size; }
.workspace-grid { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 12px; }
@container workspace (min-width: 960px) {
  .workspace-grid:has(> [data-editor-open="true"]) { grid-template-columns: clamp(294px, 24%, 344px) minmax(0, 1fr); }
}

.video-fullscreen :deep(.video-studio) {
  height:calc(100dvh - 132px)}
</style>
