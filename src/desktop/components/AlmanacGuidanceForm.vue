<script setup lang="ts">
import { computed, ref } from 'vue'
import axios from 'axios'
import { getAlmanacGuidance, type AlmanacGuidance } from '@/api/divinationApi'
import { toUserMessage } from '@/api/client'

const props = defineProps<{ sessionId: string }>()
const taipeiDate = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
const today = ref(taipeiDate(new Date()))
const question = ref('')
const startDate = ref(today.value)
const endDate = ref(addDays(today.value, 29))
const result = ref<AlmanacGuidance | null>(null)
const loading = ref(false)
const error = ref('')
const maxEndDate = computed(() => startDate.value ? addDays(startDate.value, 89) : undefined)
const daysByDate = computed(() => new Map(result.value?.almanac_days.map(day => [day.date, day]) ?? []))

function setRange(days: number) {
  today.value = taipeiDate(new Date())
  startDate.value = today.value
  endDate.value = addDays(today.value, days - 1)
  error.value = ''
}

function errorMessage(cause: unknown): string {
  if (axios.isAxiosError(cause)) {
    if (cause.code === 'ECONNABORTED' || cause.code === 'ETIMEDOUT') return '查詢逾時，已保留輸入內容，請稍後再試。'
    const code = cause.response?.data?.error?.code
    if (code === 'AI_SERVICE_UNAVAILABLE') return 'AI 服務暫時無法使用，已保留輸入內容，請稍後再試。'
    if (code === 'AI_RESPONSE_INVALID') return 'AI 回應格式無效，已保留輸入內容，請稍後再試。'
  }
  return toUserMessage(cause)
}

async function submit() {
  if (loading.value) return
  error.value = ''
  today.value = taipeiDate(new Date())
  if (question.value.trim().length < 2) { error.value = '請輸入至少 2 個字的問事項目。'; return }
  if (!startDate.value || !endDate.value || startDate.value < today.value || endDate.value < startDate.value || endDate.value > addDays(startDate.value, 89)) {
    error.value = '開始日期不可早於今天，結束日期不可早於開始日期，日期範圍最多 90 天。'; return
  }
  loading.value = true
  result.value = null
  try {
    result.value = await getAlmanacGuidance(props.sessionId, { question: question.value.trim(), start_date: startDate.value, end_date: endDate.value })
  } catch (cause) { error.value = errorMessage(cause) }
  finally { loading.value = false }
}
</script>

<template>
  <div class="almanac">
    <h3>為新的事情擇日</h3>
    <form @submit.prevent="submit">
      <label>想詢問的事情<input v-model="question" minlength="2" maxlength="300" placeholder="例如：搬家、簽約" /></label>
      <div class="range-actions" aria-label="快速選擇日期範圍">
        <button type="button" :disabled="loading" @click="setRange(7)">未來一週</button>
        <button type="button" :disabled="loading" @click="setRange(30)">未來 30 天</button>
      </div>
      <div class="dates"><label>開始日期<input v-model="startDate" type="date" :min="today" /></label><label>結束日期<input v-model="endDate" type="date" :min="startDate || today" :max="maxEndDate" /></label></div>
      <small>日期範圍最多 90 天，包含開始與結束日期。</small>
      <button type="submit" :disabled="loading">{{ loading ? '正在參考農民曆…' : '查看適合日期' }}</button>
      <span v-if="loading" role="status">正在查詢，請稍候。</span>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template v-if="result">
      <p>{{ result.summary || '這段期間沒有特別推薦的日期。' }}</p>
      <p class="source-note">宜忌依 {{ result.almanac_source }} 計算，不同農民曆版本可能有差異，僅供文化參考。</p>
      <ul v-if="result.recommendations.length"><li v-for="item in result.recommendations" :key="item.date"><strong>{{ item.date }}</strong><br>{{ item.reason }}<template v-if="daysByDate.get(item.date)"><br>宜：{{ daysByDate.get(item.date)?.yi.join('、') || '無' }}<br>忌：{{ daysByDate.get(item.date)?.ji.join('、') || '無' }}</template></li></ul>
      <p v-else>這段期間沒有推薦日期，請試試其他日期範圍。</p>
      <details v-if="result.almanac_days.length"><summary>查看每日宜忌</summary><ul><li v-for="day in result.almanac_days" :key="day.date">{{ day.date }}（{{ day.lunar_date }}）<br>宜：{{ day.yi.join('、') || '無' }}<br>忌：{{ day.ji.join('、') || '無' }}</li></ul></details>
    </template>
  </div>
</template>

<style scoped>
.almanac { color: var(--ink-soft, #5b4635); }
h3 { margin: 0 0 12px; color: var(--jiang-hong-deep, #7a2626); }
form,.dates { display: grid; gap: 10px; }
.dates { grid-template-columns: repeat(2,minmax(0,1fr)); }
.range-actions { display: flex; flex-wrap: wrap; gap: 10px; }
label { display: grid; gap: 5px; color: var(--ink-soft, #5b4635); font-size: 13px; }
.source-note { font-size: 12px; opacity: .8; }
input { min-width: 0; padding: 9px; border: 1px solid #d8cec2; border-radius: 5px; font: inherit; }
button { justify-self: start; padding: 9px 16px; border: 0; border-radius: 5px; background: var(--jiang-hong, #a63a3a); color: white; font: inherit; cursor: pointer; }
button:disabled { opacity: .6; cursor: wait; }
.error { color: #a32626; }
li { margin: 8px 0; line-height: 1.7; }
@media(max-width:480px) { .dates { grid-template-columns: 1fr; } input, button { min-height: 44px; font-size: 16px; } }
</style>