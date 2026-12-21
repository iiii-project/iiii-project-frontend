<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import axios from 'axios'
import {
  getAlmanacCalendar,
  getAlmanacGuidance,
  type AlmanacCalendar,
  type AlmanacDay,
  type AlmanacGuidance
} from '@/api/divinationApi'
import { toUserMessage } from '@/api/client'
import AlmanacMonthGrid from './AlmanacMonthGrid.vue'


const props = defineProps<{ sessionId: string; guidanceReady: boolean }>()

const calendar = ref<AlmanacCalendar | null>(null)
const guidance = ref<AlmanacGuidance | null>(null)
const calendarError = ref('')
const guidanceError = ref('')
const guidanceLoading = ref(false)
const question = ref('')
// 常見擇日事項：點一下就填進輸入框，不必自己打字
const quickTopics = ['搬家', '開市', '簽約', '剪髮', '出遊']
function pickTopic(topic: string) {
  question.value = topic
  guidanceError.value = ''
}

const days = computed<AlmanacDay[]>(() => guidance.value?.almanac_days ?? calendar.value?.almanac_days ?? [])
const topics = computed(() => guidance.value?.matched_topics ?? [])
const askedQuestion = computed(() => guidance.value?.question ?? calendar.value?.question ?? '')


function errorMessage(cause: unknown): string {
  if (axios.isAxiosError(cause)) {
    if (cause.code === 'ECONNABORTED' || cause.code === 'ETIMEDOUT') return '查詢逾時，請稍後再試。'
    const code = cause.response?.data?.error?.code
    if (code === 'AI_SERVICE_UNAVAILABLE') return 'AI 服務暫時無法使用，請稍後再試。'
    if (code === 'AI_RESPONSE_INVALID') return 'AI 回應格式無效，請稍後再試。'
  }
  return toUserMessage(cause)
}

async function loadGuidance(asked?: string) {
  if (guidanceLoading.value) return
  guidanceLoading.value = true
  guidanceError.value = ''
  try {
    guidance.value = await getAlmanacGuidance(props.sessionId, asked ? { question: asked } : undefined)
  } catch (cause) {
    guidanceError.value = errorMessage(cause)
  } finally {
    guidanceLoading.value = false
  }
}

function submit() {
  if (!props.guidanceReady) return
  const asked = question.value.trim()
  if (asked.length < 2) { guidanceError.value = '請輸入至少 2 個字的問事項目。'; return }
  void loadGuidance(asked)
}

watch([calendar, () => props.guidanceReady], ([data, ready]) => {
  if (ready && data && !guidance.value && !guidanceLoading.value) void loadGuidance()
})

onMounted(async () => {
  try {
    calendar.value = await getAlmanacCalendar(props.sessionId)
  } catch (cause) {
    calendarError.value = errorMessage(cause)
    return
  }
})
</script>

<template>
  <div class="almanac">
    <p v-if="calendarError" class="error" role="alert">{{ calendarError }}</p>

    <section v-if="topics.length" class="detected">
      <h3>偵測到你問的是「{{ topics.map(t => t.topic).join('、') }}」</h3>
      <p class="detected-note">
        依問事內容「{{ askedQuestion }}」比對農民曆宜忌用語：{{ topics.flatMap(t => t.terms).join('、') }}
      </p>
      <p v-if="guidanceLoading" class="detected-note" role="status">正在查未來 90 天適合的日子…</p>
    </section>
    <section v-else-if="calendar && guidance" class="detected">
      <h3>這次問事沒有對應到農民曆記載的事項</h3>
    </section>

    <p v-if="guidanceLoading && !guidance" class="detected-note" role="status">正在分析問事內容並查詢適合的日子…</p>
    <p v-if="guidance && !guidance.recommendations.length" class="summary">{{ guidance.summary }}</p>
    <p v-if="guidanceError" class="error" role="alert">{{ guidanceError }}</p>

    <form class="ask" @submit.prevent="submit">
      <label for="almanac-ask-input">想另外擇日的事情</label>
      <div class="quick-topics" role="group" aria-label="常見擇日事項">
        <button
          v-for="topic in quickTopics"
          :key="topic"
          type="button"
          class="topic-chip"
          :class="{ on: question.trim() === topic }"
          :aria-pressed="question.trim() === topic"
          @click="pickTopic(topic)"
        >{{ topic }}</button>
      </div>
      <input id="almanac-ask-input" v-model="question" minlength="2" maxlength="300" placeholder="或輸入其他事項，例如：入宅、動土、求醫" />
      <button type="submit" :disabled="guidanceLoading || !guidanceReady">{{ guidanceLoading ? '正在參考農民曆…' : !guidanceReady ? '等待解籤完成…' : '查看適合日期' }}</button>
    </form>

    <section v-if="days.length" class="calendar">
      <h3>農民曆（{{ days[0].date }} ～ {{ days[days.length - 1].date }}）</h3>
      <AlmanacMonthGrid :days="days" :topics="topics" :recommendations="guidance?.recommendations ?? []" />

    </section>
  </div>
</template>

<style scoped>
.almanac { color: var(--ink, #3a2c22); text-align: center; }
h3 {
  margin: 0 0 10px;
  color: var(--jiang-hong-deep, #7a2626);
  font-size: calc(15.5px * var(--fs, 1));
  font-weight: 700;
  letter-spacing: 0.1em;
}
.detected { margin-bottom: 18px; }
.detected-note { font-size: calc(14px * var(--fs, 1)); line-height: 1.95; color: rgba(58, 44, 34, 0.82); }
.summary { font-size: calc(15px * var(--fs, 1)); line-height: 2; text-align: left; }


.ask { margin: 18px auto; display: grid; gap: 10px; max-width: 420px; text-align: left; }
.ask label { display: grid; gap: 5px; color: var(--ink, #3a2c22); font-size: calc(13.5px * var(--fs, 1)); }
.ask > label { color: var(--ink, #3a2c22); font-size: calc(13.5px * var(--fs, 1)); }
.quick-topics { display: flex; flex-wrap: wrap; gap: 8px; }
.topic-chip {
  padding: 5px 14px;
  border: 1px solid #d8c4a6;
  border-radius: 999px;
  background: #fffaf0;
  color: var(--jiang-hong-deep, #7a2626);
  font: inherit;
  font-size: calc(13px * var(--fs, 1));
  letter-spacing: 0.08em;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease;
}
.topic-chip:hover { border-color: var(--jiang-hong, #a63a3a); }
.topic-chip.on { background: var(--jiang-hong, #a63a3a); border-color: var(--jiang-hong, #a63a3a); color: #fff; }
.ask input { padding: 9px; border: 1px solid #d8cec2; border-radius: 5px; font: inherit; }
.ask > button { justify-self: center; padding: 10px 22px; border: 0; border-radius: 5px; background: var(--jiang-hong, #a63a3a); color: #fff; font: inherit; cursor: pointer; }
.ask > button:disabled { opacity: .6; cursor: wait; }
.calendar { margin-top: 6px; }


.error { color: #a32626; }
@media (max-width: 480px) {

  .topic-chip { min-height: 36px; padding: 6px 16px; }
  .ask input, .ask > button { min-height: 44px; font-size: 16px; }
}
</style>
