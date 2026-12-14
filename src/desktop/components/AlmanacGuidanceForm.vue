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

const props = defineProps<{ sessionId: string; guidanceReady: boolean }>()

const calendar = ref<AlmanacCalendar | null>(null)
const guidance = ref<AlmanacGuidance | null>(null)
const calendarError = ref('')
const guidanceError = ref('')
const guidanceLoading = ref(false)
const question = ref('')
const openMonth = ref('')

const days = computed<AlmanacDay[]>(() => guidance.value?.almanac_days ?? calendar.value?.almanac_days ?? [])
const topics = computed(() => guidance.value?.matched_topics ?? calendar.value?.matched_topics ?? [])
const askedQuestion = computed(() => guidance.value?.question ?? calendar.value?.question ?? '')
const recommendedDates = computed(() => new Set(guidance.value?.recommendations.map(item => item.date) ?? []))
const almanacSource = computed(() => guidance.value?.almanac_source ?? calendar.value?.almanac_source ?? '')

const months = computed(() => {
  const groups = new Map<string, AlmanacDay[]>()
  for (const day of days.value) {
    const key = day.date.slice(0, 7)
    const list = groups.get(key)
    if (list) list.push(day)
    else groups.set(key, [day])
  }
  return Array.from(groups, ([month, items]) => ({ month, items }))
})

function monthLabel(month: string) {
  const [year, m] = month.split('-')
  return `${year} 年 ${Number(m)} 月`
}

function dayLabel(date: string) {
  return Number(date.slice(8, 10))
}

function lunarDayLabel(day: AlmanacDay) {
  const match = day.lunar_date.match(/(初|十|廿|卅)[一二三四五六七八九十]|三十/g)
  return match ? match[match.length - 1] : day.lunar_date
}

function lunarLabel(date: string) {
  return days.value.find(day => day.date === date)?.lunar_date ?? ''
}

function toggleMonth(month: string) {
  openMonth.value = openMonth.value === month ? '' : month
}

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
    const first = guidance.value.recommendations[0]
    if (first) openMonth.value = first.date.slice(0, 7)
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
  if (ready && data?.matched_topics.length && !guidance.value && !guidanceLoading.value) void loadGuidance()
})

onMounted(async () => {
  try {
    calendar.value = await getAlmanacCalendar(props.sessionId)
    openMonth.value = calendar.value.almanac_days[0]?.date.slice(0, 7) ?? ''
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
    <section v-else-if="calendar" class="detected">
      <h3>這次問事沒有對應到農民曆記載的事項</h3>
      <p class="detected-note">可在下面輸入想擇日的事情，例如搬家、開市、簽約。</p>
    </section>

    <section v-if="guidance" class="result">
      <p class="summary">{{ guidance.answer || guidance.summary }}</p>
      <ul v-if="guidance.recommendations.length" class="picks">
        <li v-for="item in guidance.recommendations" :key="item.date">
          <strong>{{ item.date }}</strong>
          <span class="pick-lunar">{{ lunarLabel(item.date) }}</span>
          <p>{{ item.reason }}</p>
        </li>
      </ul>
    </section>
    <p v-if="guidanceError" class="error" role="alert">{{ guidanceError }}</p>

    <form class="ask" @submit.prevent="submit">
      <label>
        想另外擇日的事情
        <input v-model="question" minlength="2" maxlength="300" placeholder="例如：搬家、開市、簽約" />
      </label>
      <button type="submit" :disabled="guidanceLoading || !guidanceReady">{{ guidanceLoading ? '正在參考農民曆…' : !guidanceReady ? '等待解籤完成…' : '查看適合日期' }}</button>
    </form>

    <section v-if="days.length" class="calendar">
      <h3>農民曆（{{ days[0].date }} ～ {{ days[days.length - 1].date }}）</h3>
      <div v-for="group in months" :key="group.month" class="month">
        <button type="button" class="month-head" :aria-expanded="openMonth === group.month" @click="toggleMonth(group.month)">
          <span>{{ monthLabel(group.month) }}</span>
          <span aria-hidden="true">{{ openMonth === group.month ? '−' : '＋' }}</span>
        </button>
        <ul v-if="openMonth === group.month" class="month-days">
          <li v-for="day in group.items" :key="day.date" :class="{ picked: recommendedDates.has(day.date) }">
            <div class="day-head">
              <span class="day-num">{{ dayLabel(day.date) }}</span>
              <span class="day-lunar">{{ lunarDayLabel(day) }}</span>
              <span v-if="recommendedDates.has(day.date)" class="day-tag">推薦</span>
            </div>
            <p class="day-lunar-full">{{ day.lunar_date }}</p>
            <p class="yi"><b>宜</b>{{ day.yi.join('、') || '無' }}</p>
            <p class="ji"><b>忌</b>{{ day.ji.join('、') || '無' }}</p>
          </li>
        </ul>
      </div>
      <p class="source-note">宜忌依 {{ almanacSource }} 計算，不同農民曆版本可能有差異，僅供文化參考。</p>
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
.summary { font-size: calc(15px * var(--fs, 1)); line-height: 2; }
.picks { margin: 10px 0 0; padding: 0; list-style: none; display: grid; gap: 10px; }
.picks li { border: 1px solid #e3d8c9; border-radius: 10px; padding: 12px 14px; background: rgba(255,255,255,.55); }
.picks strong { color: var(--jiang-hong-deep, #7a2626); font-size: calc(15.5px * var(--fs, 1)); }
.pick-lunar { margin-left: 8px; font-size: calc(12.5px * var(--fs, 1)); opacity: .8; }
.picks p { margin: 6px 0 0; font-size: calc(14px * var(--fs, 1)); line-height: 1.9; }
.ask { margin: 18px auto; display: grid; gap: 10px; max-width: 420px; text-align: left; }
.ask label { display: grid; gap: 5px; font-size: calc(13.5px * var(--fs, 1)); }
.ask input { padding: 9px; border: 1px solid #d8cec2; border-radius: 5px; font: inherit; }
.ask button { justify-self: center; padding: 10px 22px; border: 0; border-radius: 5px; background: var(--jiang-hong, #a63a3a); color: #fff; font: inherit; cursor: pointer; }
.ask button:disabled { opacity: .6; cursor: wait; }
.calendar { margin-top: 6px; }
.month + .month { margin-top: 8px; }
.month-head {
  width: 100%; display: flex; justify-content: space-between; align-items: center;
  padding: 10px 12px; border: 1px solid #e3d8c9; border-radius: 8px;
  background: rgba(255,255,255,.55); color: inherit; font: inherit; cursor: pointer;
}
.month-days { margin: 10px 0 0; padding: 0; list-style: none; display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }
.month-days li { border: 1px solid #e8dfd2; border-radius: 10px; padding: 10px 12px; background: rgba(255,255,255,.45); text-align: left; }
.month-days li.picked { border-color: var(--jiang-hong, #a63a3a); background: rgba(166,58,58,.08); }
.day-head { display: flex; align-items: baseline; gap: 8px; }
.day-num { font-size: calc(21px * var(--fs, 1)); font-weight: 700; color: var(--jiang-hong-deep, #7a2626); }
.day-lunar { font-size: calc(12.5px * var(--fs, 1)); opacity: .85; }
.day-tag { margin-left: auto; font-size: 11px; padding: 2px 6px; border-radius: 999px; background: var(--jiang-hong, #a63a3a); color: #fff; }
.day-lunar-full { margin: 4px 0 7px; font-size: calc(12px * var(--fs, 1)); opacity: .75; }
.yi, .ji { margin: 3px 0; font-size: calc(13px * var(--fs, 1)); line-height: 1.8; }
.yi b, .ji b { margin-right: 6px; padding: 0 5px; border-radius: 4px; color: #fff; font-weight: 500; }
.yi b { background: #4f7a4a; }
.ji b { background: #9a4b4b; }
.source-note { margin-top: 12px; font-size: calc(12.5px * var(--fs, 1)); opacity: .8; }
.error { color: #a32626; }
@media (max-width: 480px) {
  .month-days { grid-template-columns: 1fr; }
  .ask input, .ask button { min-height: 44px; font-size: 16px; }
}
</style>
