<template>
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <rect v-for="i in 12" :key="i" x="19" y="1" width="10" height="18" rx="5" :transform="`rotate(${i * 30} 24 24)`" :fill="i % 2 ? '#ff5927' : '#ff8428'" />
    <circle cx="24" cy="24" r="11" fill="#ffdf48" />
    <path d="M20 20v2m8-2v2m-9 4q5 7 10 0" stroke="#291d15" stroke-width="2" stroke-linecap="round" fill="none" />
  </svg>
</template>
