<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { computeVideoSize, inferVideoRatio, type VideoOptions } from '../parameters';
import type { VideoParameters } from '../types';
const props = defineProps<{
    modelValue: VideoParameters;
    options: VideoOptions;
}>();
const emit = defineEmits<{
    'update:modelValue': [
        value: VideoParameters
    ];
}>();
const { t } = useI18n();
const ratio = computed(() => inferVideoRatio(props.modelValue.size));
function update(patch: Partial<VideoParameters>) { emit('update:modelValue', { ...props.modelValue, ...patch }); }
function resolution(value: string) { update({ resolution: value, size: computeVideoSize(value, ratio.value) }); }
</script>
<template>
<div class="video-settings space-y-5">
  <fieldset>
<legend>{{t('videoStudio.resolution')}}</legend>
<div class="grid grid-cols-4 gap-2">
<button v-for="p in options.resolutions" :key="p" type="button" class="video-pill" :aria-pressed="modelValue.resolution===p" @click="resolution(p)">{{p}}p</button>
</div>
</fieldset>
  <fieldset>
<legend>{{t('videoStudio.ratio')}}</legend>
<div class="grid grid-cols-4 gap-2">
<button v-for="r in options.ratios" :key="r" type="button" class="video-ratio disabled:opacity-50" :disabled="options.ratioLocked" :aria-pressed="ratio===r" @click="update({size:computeVideoSize(modelValue.resolution,r)})">
<span v-if="r!=='auto'" class="ratio-shape" :style="{aspectRatio:r.replace(':','/'),width:Number(r.split(':')[0])>=Number(r.split(':')[1])?'26px':'18px'}">
</span>
<span>{{r==='auto'?t('videoStudio.auto'):r}}</span>
</button>
</div>
</fieldset>
  <p v-if="options.ratioLocked" class="text-xs">{{t('videoStudio.sourceRatio')}}</p>
  <fieldset>
<legend>{{t('videoStudio.seconds')}}</legend>
<div class="flex items-center gap-3">
<input class="min-w-0 flex-1 accent-primary-600" type="range" min="4" :max="options.maxSeconds" :value="modelValue.seconds" :aria-label="t('videoStudio.seconds')" @input="update({seconds:Number(($event.target as HTMLInputElement).value)})" />
<input class="input w-16" type="number" min="4" :max="options.maxSeconds" :value="modelValue.seconds" :aria-label="t('videoStudio.secondsInput')" @change="update({seconds:Number(($event.target as HTMLInputElement).value)})" />
<span>s</span>
</div>
</fieldset>
  <fieldset>
<legend>{{t('videoStudio.mode')}}</legend>
<div class="grid grid-cols-2 gap-2">
<button v-for="mode in options.modes" :key="mode" type="button" class="video-pill" :aria-pressed="modelValue.mode===mode" @click="update({mode})">{{t(`videoStudio.${mode}`)}}</button>
</div>
</fieldset>
  <p class="text-xs leading-5 text-gray-600 dark:text-gray-400">{{t('videoStudio.providerParameters')}}</p>
 </div>
</template>
<style scoped>
legend {
  @apply mb-2.5 text-xs font-medium text-gray-600 dark:text-gray-400}
.video-pill {
  @apply min-h-9 rounded-full border border-gray-300 px-2 text-sm hover:bg-gray-100 focus-visible:outline-primary-500 dark:border-dark-600 dark:hover:bg-dark-700}
.video-pill[aria-pressed=true],.video-ratio[aria-pressed=true] {
  @apply border-gray-900 dark:border-gray-100}
.video-ratio {
  @apply flex h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-gray-300 text-sm hover:bg-gray-100 dark:border-dark-600 dark:hover:bg-dark-700}
.ratio-shape {
  @apply max-h-[26px] rounded-sm border-2 border-current}
</style>
