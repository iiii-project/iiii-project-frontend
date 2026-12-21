<script setup lang="ts">
import { computed, ref } from 'vue'
import { cardDetails, type AmuletData } from '@/utils/amulet'
import AmuletCard from './AmuletCard.vue'

const props = defineProps<{ data: AmuletData; ghost?: boolean; label?: string }>()
const open = ref(false)
const card = computed(() => cardDetails(props.data))
</script>

<template>
  <button class="amulet-trigger" :class="{ ghost }" type="button" @click="open = true">
    <!-- 小硃印記號：比 emoji 收斂，也跟站上的印章語彙一致 -->
    <svg class="amulet-mark" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.6" y="1.6" width="12.8" height="12.8" rx="1.6" />
      <path d="M8 4.4v7.2M5.2 7.2h5.6" />
    </svg>
    {{ label ?? '求 平 安 符' }}
  </button>

  <AmuletCard v-if="open" :card="card" @close="open = false" />
</template>

<style scoped>
.amulet-trigger {
  appearance: none;
  border: 0;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: auto;
  min-height: 40px;
  padding: 9px 18px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12.5px;
  letter-spacing: 0.16em;
  text-indent: 0.16em;
  color: #7a5410;
  background: rgba(255, 253, 246, 0.9);
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.6);
  transition: transform 0.2s ease, background 0.2s ease;
}
.amulet-trigger:hover { background: rgba(212, 175, 55, 0.16); transform: translateY(-1px); }
/* ghost 是給「已經有一排主要按鈕」的地方用的，更淡一階 */
.amulet-trigger.ghost {
  background: rgba(255, 255, 255, 0.7);
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.45);
}
.amulet-mark {
  width: 13px;
  height: 13px;
  flex: none;
  text-indent: 0;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.3;
  opacity: 0.75;
}
</style>
