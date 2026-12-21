<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { readCard } from '@/utils/amulet'
import AmuletCard from '../components/AmuletCard.vue'

const route = useRoute()
const router = useRouter()
const card = computed(() => readCard(route.hash))
</script>

<template>
  <AmuletCard v-if="card" :card="card" @close="router.replace('/')" />
  <p v-else>平安符連結不完整，請重新掃描。<RouterLink to="/">回首頁</RouterLink></p>
</template>
