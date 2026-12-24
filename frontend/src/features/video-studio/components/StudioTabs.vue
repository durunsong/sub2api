<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
const props = defineProps<{
    modelValue: 'image' | 'video' | 'ecommerce';
    compact?: boolean;
    ecommerce?: boolean;
}>();
const emit = defineEmits<{
    'update:modelValue': [
        value: 'image' | 'video' | 'ecommerce'
    ];
}>();
const { t } = useI18n();
const tabs = computed(() => props.ecommerce ? ['image', 'ecommerce', 'video'] as const : ['image', 'video'] as const);
function keyboard(event: KeyboardEvent) { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const current = tabs.value.findIndex(tab => tab === props.modelValue);
    const next = event.key === 'Home' ? tabs.value[0] : event.key === 'End' ? tabs.value[tabs.value.length - 1] : tabs.value[(current + (event.key === 'ArrowRight' ? 1 : tabs.value.length - 1)) % tabs.value.length];
    emit('update:modelValue', next);
    (event.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`[data-studio-tab=${next}]`)?.focus();
} }
</script>
<template>
<div :class="compact ? 'shrink-0' : '-mt-2 mb-3 flex flex-wrap items-center justify-between gap-3 md:-mt-3 lg:-mt-4'">
<div role="tablist" :aria-label="t('videoStudio.title')" class="inline-flex gap-1 rounded-xl border border-gray-200 bg-white p-1 dark:border-dark-700 dark:bg-dark-900" @keydown="keyboard">
<button v-for="tab in tabs" :id="`studio-tab-${tab}`" :key="tab" type="button" role="tab" :data-studio-tab="tab" :aria-selected="modelValue===tab" :aria-controls="`studio-panel-${tab}`" :tabindex="modelValue===tab?0:-1" class="rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-primary-500" :class="modelValue===tab?'bg-gray-100 text-gray-900 dark:bg-dark-700 dark:text-white':'text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-dark-800'" @click="emit('update:modelValue',tab)">{{t(tab === 'ecommerce' ? 'videoStudio.ecommerceTab' : `videoStudio.${tab}Tab`)}}</button>
</div>
<slot />
</div>
</template>
