<script setup lang="ts">
/* 掃 QR 取籤頁：/fortune/:sessionId
   先出現一扇廟門（與首頁同一個 TempleGate 元件），推開之後才顯示籤詩。
   後端連不上時仍然要能推門、並給出可讀的說明，不會停在空白畫面。

   手機是這一頁的主場：籤紙在最上面，底下依序是白話、神明指點與農民曆，
   整頁一路往下滑即可，不再把內容壓成一個畫面、也不再讓解籤自己在框裡捲。
   字級由右上角的控制決定（會記住）。 */
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toUserMessage } from '@/api/client'
import { getDivination } from '@/api/divinationApi'
import type { DivinationSession } from '@/types/divination'
import { useFontScale } from '@/utils/fontScale'
import { fortuneShareUrl } from '@/utils/qr'
import AmuletButton from '../components/AmuletButton.vue'
import FontScaleControl from '../components/FontScaleControl.vue'
import FortunePoem from '../components/FortunePoem.vue'
import FortuneReading from '../components/FortuneReading.vue'
import TempleGate from '../components/TempleGate.vue'

const route = useRoute()
const router = useRouter()
const { scaleStyle } = useFontScale()

const sessionId = computed(() => String(route.params.sessionId || ''))
const session = ref<DivinationSession | null>(null)
const loadError = ref('')
const isOpened = ref(false)

const fortune = computed(() => session.value?.fortune ?? null)
const interpretation = computed(() => session.value?.interpretation ?? null)
const chatContext = computed(() => {
  if (!fortune.value) return ''
  const parts = []
  if (session.value?.question) parts.push(`使用者求籤時問的是：「${session.value.question}」。`)
  parts.push(`抽到第 ${fortune.value.number} 籤。`)
  if (fortune.value.poem) parts.push(`籤詩原文：${fortune.value.poem.replace(/\s+/g, ' ').trim()}`)
  if (fortune.value.translation) parts.push(`白話：${fortune.value.translation}`)
  if (interpretation.value?.overall_meaning) parts.push(`解籤結果：${interpretation.value.overall_meaning}`)
  if (interpretation.value?.relation_to_question) parts.push(interpretation.value.relation_to_question)
  return parts.join('\n')
})

/* 一進頁面就先在背景取資料——使用者還在推門的這 1.5 秒剛好拿來載入，
   門開的時候內容通常已經就緒。 */
async function load() {
  if (!sessionId.value) {
    loadError.value = '網址不完整，找不到這支籤。'
    return
  }
  try {
    session.value = await getDivination(sessionId.value)
  } catch (error) {
    loadError.value = toUserMessage(error)
  }
}

function onGateOpened() {
  isOpened.value = true
}

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="fortune-share" :class="{ opened: isOpened }" :style="scaleStyle">
    <!-- 背景：與站上其他頁同一套仙境調性 -->
    <div class="sky" aria-hidden="true"></div>
    <div class="godlight" aria-hidden="true"></div>
    <div class="haze h1" aria-hidden="true"></div>
    <div class="haze h2" aria-hidden="true"></div>

    <!-- 右上角字級（籤詩是要讀的，字級交給使用者決定）。門還沒推開時不出現 -->
    <FontScaleControl v-if="fortune && isOpened" />

    <main class="sheet">
      <p class="kicker">籤 詩 請 收</p>

      <template v-if="fortune">
        <FortunePoem
          class="paper"
          :hold="!isOpened"
          :poem="fortune.poem"
          :number="fortune.number"
          :ganzhi="fortune.ganzhi"
          :title="fortune.title"
        />

        <!-- 白話／解籤／農民曆：接在籤紙底下，一路往下滑 -->
        <FortuneReading
          class="reading-block"
          :translation="fortune.translation"
          :explanation="fortune.explanation"
          :interpretation="interpretation"
          :session-id="sessionId"
          :chat-context="chatContext"
        />
      </template>

      <!-- 取不到資料時仍然給得出交代 -->
      <template v-else-if="loadError">
        <h1 class="fallback-title">籤詩暫時取不回來</h1>
        <p class="lede">{{ loadError }}</p>
        <p class="soft">這支籤仍留在神明那裡，稍後再掃一次就看得到。</p>
      </template>

      <template v-else>
        <p class="lede">正在向神明取回這支籤…</p>
      </template>

      <div class="foot">
        <!-- 平安符：符面依這一支籤而不同，可下載或長按存到相簿 -->
        <AmuletButton
          v-if="fortune"
          class="foot-amulet"
          ghost
          label="平 安 符"
          :data="{
            number: fortune.number,
            ganzhi: fortune.ganzhi,
            poem: fortune.poem,
            note: fortune.translation,
            shareUrl: fortuneShareUrl(sessionId)
          }"
        />
        <button class="btn" type="button" @click="router.push('/')">回 首 頁 求 籤</button>
      </div>
    </main>

    <!-- 廟門：與首頁同一扇。推開才見籤 -->
    <TempleGate hint="輕 觸 推 門 取 籤" @opened="onGateOpened" />
  </div>
</template>

<style scoped>
.fortune-share {
  --jiang-hong: #a63a3a;
  --jiang-hong-deep: #7a2626;
  --gold: #d4af37;
  --gold-line: rgba(212, 175, 55, 0.45);
  --ink: #3a2c22;
  --ink-soft: #5b4635;

  position: relative;
  min-height: 100dvh;
  color: var(--ink);
  font-family: 'Noto Serif TC', serif;
  -webkit-font-smoothing: antialiased;
}

.sky {
  position: fixed;
  inset: 0;
  background:
    radial-gradient(120% 60% at 50% 10%, rgba(255, 252, 242, 0.95) 0%, rgba(255, 244, 214, 0.7) 30%, rgba(255, 255, 255, 0) 66%),
    linear-gradient(180deg, #b9d3d8 0%, #cfe0dc 20%, #e6e0cd 44%, #f4e6cc 64%, #fbf6ea 100%);
}
.godlight {
  position: fixed;
  left: 50%;
  top: 0;
  width: 150vw;
  height: 80vh;
  margin-left: -75vw;
  background: radial-gradient(45% 40% at 50% 20%, rgba(255, 240, 198, 0.9), rgba(255, 236, 186, 0.3) 46%, rgba(255, 255, 255, 0) 74%);
}
.haze {
  position: fixed;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(255, 255, 255, 0.9), rgba(255, 255, 255, 0.35) 48%, rgba(255, 255, 255, 0) 76%);
}
.haze.h1 { left: -30%; top: 42%; width: 110vw; height: 26vh; }
.haze.h2 { right: -34%; bottom: -6%; width: 120vw; height: 26vh; opacity: 0.85; }

/* 門後的內容：一欄到底，門開之後才浮上來 */
.sheet {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  padding: calc(54px + env(safe-area-inset-top)) 20px calc(36px + env(safe-area-inset-bottom));
  opacity: 0;
  transform: translateY(18px);
  transition: opacity 0.8s ease 0.15s, transform 0.8s ease 0.15s;
}
.opened .sheet { opacity: 1; transform: none; }

.kicker {
  flex: none;
  margin: 0 0 8px;
  text-align: center;
  font-size: 11.5px;
  letter-spacing: 0.42em;
  text-indent: 0.42em;
  color: var(--gold);
}

/* 籤紙：這一頁的主角，尺寸不壓縮 */
.paper {
  flex: none;
  border-radius: 4px;
  box-shadow: 0 14px 34px rgba(120, 90, 50, 0.16);
}

.reading-block { margin-top: 6px; }

.fallback-title {
  margin: 0;
  text-align: center;
  font-size: calc(24px * var(--fs, 1));
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--jiang-hong-deep);
}
.soft { color: rgba(91, 70, 53, 0.7); }
.lede {
  margin: 20px 0 0;
  text-align: center;
  font-size: calc(15px * var(--fs, 1));
  line-height: 2;
  color: var(--ink-soft);
}

/* 底部按鈕列：平安符與回首頁併排 */
.foot {
  flex: none;
  display: flex;
  gap: 8px;
  align-items: stretch;
  max-width: 420px;
  width: 100%;
  margin: 22px auto 0;
}
.foot > * { flex: 1 1 0; min-width: 0; }
.foot-amulet :deep(.amulet-trigger),
.foot :deep(.amulet-trigger) { width: 100%; letter-spacing: 0.14em; text-indent: 0.14em; }

.btn {
  display: block;
  width: 100%;
  margin: 0;
  padding: 14px 24px;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  font-family: inherit;
  font-size: 13.5px;
  letter-spacing: 0.26em;
  text-indent: 0.26em;
  color: #f2e2b3;
  background: linear-gradient(150deg, var(--jiang-hong), var(--jiang-hong-deep));
  box-shadow: 0 12px 26px rgba(122, 38, 38, 0.26);
}
.btn:active { transform: scale(0.99); }

@media (min-width: 769px) {
  .sheet {
    padding: calc(56px + env(safe-area-inset-top)) 20px calc(44px + env(safe-area-inset-bottom));
  }
  .foot { margin-top: 26px; }
}

@media (prefers-reduced-motion: reduce) {
  .sheet { transition: none; opacity: 1; transform: none; }
}
</style>
