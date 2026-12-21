<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from 'vue'
import { useRoute } from 'vue-router'
import { wsService } from '@/live2d/websocketService'
import { useLive2DChatStore } from '@/stores/live2dChatStore'

/* Live2D 小夥伴整套引擎（webSDK Framework 與音訊播放 composable）目前是
   全站最大的一塊前端程式碼。改成動態 import 讓它獨立成一個 chunk，
   不再跟著 App.vue 一起塞進進站就要下載、解析的主 bundle——
   不然每一頁（含還沒用到小夥伴的頁面）都要先扛著這包重量才能開始渲染。 */
const Live2DCompanionWidget = defineAsyncComponent(() => import('@/live2d/Live2DCompanionWidget.vue'))

const route = useRoute()
const chat = useLive2DChatStore()
const isImmersiveRoute = computed(() => route.meta.immersive === true)

watch(
  isImmersiveRoute,
  (isImmersive) => document.body.classList.toggle('is-immersive-route', isImmersive),
  { immediate: true }
)

watch(
  () => route.path,
  (path, previous) => {
    if (path === '/' && previous !== '/' && chat.currentHistoryUid && wsService.getCurrentState() === 'OPEN') {
      wsService.sendMessage({ type: 'create-new-history' })
    }
  },
  { flush: 'post' }
)

</script>

<template>
  <template v-if="!isImmersiveRoute">
    <div class="temple-backdrop" aria-hidden="true">
      <div class="temple-vignette"></div>
      <div class="temple-cloud temple-cloud-left"></div>
      <div class="temple-cloud temple-cloud-right"></div>
      <div class="temple-dragon temple-dragon-left"></div>
      <div class="temple-dragon temple-dragon-right"></div>
    </div>
    <header class="app-header">
      <RouterLink class="brand" to="/">AI 求籤互動系統</RouterLink>
      <nav>
        <RouterLink to="/oracle">求籤</RouterLink>
        <RouterLink to="/donation">捐款</RouterLink>
        <RouterLink to="/history">歷史</RouterLink>
      </nav>
    </header>
  </template>
  <main :class="{ 'immersive-main': isImmersiveRoute }">
    <RouterView v-slot="{ Component }">
      <!-- 沉浸式頁面自己有光幕與雲霧轉場，不再包 router 層的 Transition：
           mode="out-in" 會先卸載舊頁、再用 requestAnimationFrame 掛上新頁，
           一旦那個 frame 沒發生（例如分頁沒在合成畫面），main 就會永遠空著變成白畫面。 -->
      <component :is="Component" v-if="isImmersiveRoute" />
      <Transition v-else name="page-fade" mode="out-in">
        <component :is="Component" />
      </Transition>
    </RouterView>
  </main>
  <Live2DCompanionWidget />
</template>
