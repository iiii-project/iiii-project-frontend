<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { apiClient, toUserMessage } from '@/api/client'
import type { AlmanacDay } from '@/api/divinationApi'

const router = useRouter()
const showingCalendar = ref(false)
const loading = ref(false)
const error = ref('')
const days = ref<AlmanacDay[]>([])
const source = ref('')
const openMonth = ref('')
const startDate = ref('')
const months = computed(() => {
  const groups = new Map<string, AlmanacDay[]>()
  for (const day of days.value) {
    const month = day.date.slice(0, 7)
    const items = groups.get(month) ?? []
    items.push(day)
    groups.set(month, items)
  }
  return Array.from(groups, ([month, items]) => ({ month, items }))
})

async function openCalendar(force = false) {
  showingCalendar.value = true
  if ((!force && days.value.length) || loading.value) return
  loading.value = true
  error.value = ''
  try {
    const response = await apiClient.get('/almanac/', { params: { days: 90, start_date: startDate.value || undefined } })
    const result = response.data?.data ?? response.data
    days.value = result.almanac_days
    source.value = result.almanac_source
    openMonth.value = days.value[0]?.date.slice(0, 7) ?? ''
  } catch (cause) {
    error.value = toUserMessage(cause)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="query-page">
    <div class="sky" aria-hidden="true"></div>
    <header class="bar">
      <button class="back" type="button" @click="showingCalendar ? showingCalendar = false : router.push('/')">
        {{ showingCalendar ? '← 返回查詢' : '← 回首頁' }}
      </button>
    </header>
    <main class="content">
      <section class="panel">
        <template v-if="!showingCalendar">
          <p class="kicker">查 詢</p>
          <h1>想查詢什麼？</h1>
          <div class="choices">
            <button type="button" @click="router.push('/lookup')">查 籤</button>
            <button type="button" @click="openCalendar()">查 農 民 曆</button>
          </div>
        </template>
        <template v-else>
          <p class="kicker">查 詢</p>
          <h1>農民曆</h1>
          <form class="date-form" @submit.prevent="openCalendar(true)">
            <label for="calendar-date">查詢起始日期</label>
            <input id="calendar-date" v-model="startDate" type="date" />
            <button type="submit" :disabled="loading">查詢</button>
          </form>
          <p v-if="loading" class="status" role="status">農民曆載入中…</p>
          <div v-else-if="error" class="status" role="alert">
            <p>{{ error }}</p>
            <button class="retry" type="button" @click="openCalendar(true)">重新查詢</button>
          </div>
          <div v-else-if="days.length" class="calendar">
            <p class="range">{{ days[0]?.date }} ～ {{ days[days.length - 1]?.date }}</p>
            <section v-for="group in months" :key="group.month" class="month">
              <button class="month-head" type="button" :aria-expanded="openMonth === group.month" @click="openMonth = openMonth === group.month ? '' : group.month">
                <span>{{ group.month.replace('-', ' 年 ') }} 月</span><span aria-hidden="true">{{ openMonth === group.month ? '−' : '＋' }}</span>
              </button>
              <ul v-if="openMonth === group.month" class="days">
                <li v-for="day in group.items" :key="day.date">
                  <strong>{{ day.date }}</strong>
                  <span class="lunar">{{ day.lunar_date }}</span>
                  <p><b>宜</b>{{ day.yi.join('、') || '無' }}</p>
                  <p><b>忌</b>{{ day.ji.join('、') || '無' }}</p>
                </li>
              </ul>
            </section>
            <p class="source">宜忌依 {{ source }} 計算，不同農民曆版本可能有差異，僅供文化參考。</p>
          </div>
        </template>
      </section>
    </main>
  </div>
</template>

<style scoped>
.query-page { position: relative; min-height: 100dvh; padding: calc(18px + env(safe-area-inset-top)) 16px calc(36px + env(safe-area-inset-bottom)); color: #3a2c22; font-family: 'Noto Serif TC', serif; }
.sky { position: fixed; inset: 0; z-index: 0; background: radial-gradient(120% 60% at 50% 10%, rgba(255,252,242,.95), rgba(255,244,214,.7) 30%, transparent 66%), linear-gradient(180deg, #b9d3d8, #e6e0cd 44%, #fbf6ea); }
.bar, .content { position: relative; z-index: 1; width: 100%; max-width: 640px; margin: 0 auto; }
.bar { padding-bottom: 20px; }
.back { border: 0; background: none; color: #7a2626; font: inherit; cursor: pointer; padding: 8px 0; }
.content { padding: 0; }
.panel { background: rgba(255,253,247,.88); border: 1px solid rgba(212,175,55,.42); border-radius: 22px; box-shadow: 0 24px 60px rgba(120,90,50,.14); padding: 38px 30px; text-align: center; }
.kicker { margin: 0 0 10px; color: #a7832f; font-size: 13px; letter-spacing: .3em; }
h1 { margin: 0; color: #7a2626; font-size: 26px; }
.choices { display: grid; gap: 14px; max-width: 360px; margin: 30px auto 0; }
.choices button, .retry { min-height: 54px; border: 1px solid #c4a457; border-radius: 14px; background: #fffaf0; color: #7a2626; font: inherit; font-size: 17px; cursor: pointer; }
.choices button:focus-visible, .month-head:focus-visible, .back:focus-visible, .retry:focus-visible { outline: 3px solid #a63a3a; outline-offset: 3px; }
.date-form { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 10px; margin-top: 24px; }
.date-form input, .date-form button { min-height: 44px; padding: 8px 12px; border: 1px solid #c4a457; border-radius: 9px; background: #fffaf0; color: #3a2c22; font: inherit; }
.date-form button { cursor: pointer; color: #7a2626; }
.status, .range, .source { line-height: 1.8; color: #5b4635; }
.retry { padding: 0 24px; }
.calendar { margin-top: 24px; text-align: left; }
.range { text-align: center; }
.month { margin-top: 12px; border: 1px solid rgba(212,175,55,.4); border-radius: 14px; overflow: hidden; }
.month-head { width: 100%; display: flex; justify-content: space-between; padding: 14px 16px; border: 0; background: #f8eed9; color: #7a2626; font: inherit; font-weight: 700; cursor: pointer; }
.days { list-style: none; margin: 0; padding: 0 16px; }
.days li { padding: 14px 0; border-bottom: 1px solid rgba(212,175,55,.25); line-height: 1.8; }
.days li:last-child { border-bottom: 0; }
.days strong { color: #7a2626; }
.lunar { margin-left: 10px; color: #725d48; }
.days p { margin: 4px 0 0; }
.days b { display: inline-block; margin-right: 9px; color: #a63a3a; }
.source { font-size: 13px; }
@media (max-width: 640px) { .panel { padding: 30px 18px; } .days { padding: 0 12px; } }
</style>
