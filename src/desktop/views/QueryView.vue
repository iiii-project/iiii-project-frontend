<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { apiClient, toUserMessage } from '@/api/client'
import type { AlmanacGuidance } from '@/api/divinationApi'

const router = useRouter()
const showingAlmanac = ref(false)
const loading = ref(false)
const error = ref('')
const question = ref('')
const result = ref<AlmanacGuidance | null>(null)

async function searchAlmanac() {
  if (loading.value) return
  const asked = question.value.trim()
  if (asked.length < 2) {
    error.value = '請輸入至少 2 個字，說明想查詢的事情。'
    return
  }
  loading.value = true
  error.value = ''
  result.value = null
  try {
    const response = await apiClient.post('/almanac/guidance/', { question: asked })
    result.value = response.data?.data ?? response.data
  } catch (cause) {
    error.value = toUserMessage(cause)
  } finally {
    loading.value = false
  }
}

function dayFor(date: string) {
  return result.value?.almanac_days.find(day => day.date === date)
}
</script>

<template>
  <div class="query-page">
    <div class="sky" aria-hidden="true"></div>
    <header class="bar">
      <button class="back" type="button" @click="showingAlmanac ? showingAlmanac = false : router.push('/')">
        {{ showingAlmanac ? '← 返回查詢' : '← 回首頁' }}
      </button>
    </header>
    <main class="content">
      <section class="panel">
        <template v-if="!showingAlmanac">
          <p class="kicker">查 詢</p>
          <h1>想查詢什麼？</h1>
          <div class="choices">
            <button type="button" @click="router.push('/lookup')">查 籤</button>
            <button type="button" @click="showingAlmanac = true">查 農 民 曆</button>
          </div>
        </template>
        <template v-else>
          <p class="kicker">查 詢</p>
          <h1>農民曆擇日</h1>
          <p class="intro">說說你想做的事，查詢未來 90 天適合的日子。</p>
          <form class="ask" @submit.prevent="searchAlmanac">
            <label for="almanac-question">想查詢什麼事情？</label>
            <textarea id="almanac-question" v-model="question" rows="3" maxlength="300" placeholder="例如：想搬個新家，不知道哪天比較好"></textarea>
            <button type="submit" :disabled="loading">{{ loading ? '正在查詢適合的日子…' : '查詢適合日期' }}</button>
          </form>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <p v-if="loading" class="status" role="status">正在比對農民曆，請稍候…</p>
          <section v-if="result" class="results" aria-live="polite">
            <p v-if="result.matched_topics.length" class="topics">查詢事項：{{ result.matched_topics.map(topic => topic.topic).join('、') }}</p>
            <p class="summary">{{ result.summary }}</p>
            <ul v-if="result.recommendations.length" class="picks">
              <li v-for="item in result.recommendations" :key="item.date">
                <strong>{{ item.date }}</strong>
                <span v-if="dayFor(item.date)" class="lunar">{{ dayFor(item.date)?.lunar_date }}</span>
                <p>{{ item.reason }}</p>
                <p v-if="dayFor(item.date)"><b>宜</b>{{ dayFor(item.date)?.yi.join('、') || '無' }}</p>
                <p v-if="dayFor(item.date)"><b>忌</b>{{ dayFor(item.date)?.ji.join('、') || '無' }}</p>
              </li>
            </ul>
            <p class="source">查詢範圍：{{ result.start_date }} ～ {{ result.end_date }}。宜忌依 {{ result.almanac_source }} 計算，不同農民曆版本可能有差異，僅供文化參考。</p>
          </section>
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
.choices button { min-height: 54px; border: 1px solid #c4a457; border-radius: 14px; background: #fffaf0; color: #7a2626; font: inherit; font-size: 17px; cursor: pointer; }
.choices button:focus-visible, .ask button:focus-visible, .ask textarea:focus-visible, .back:focus-visible { outline: 3px solid #a63a3a; outline-offset: 3px; }
.intro, .status, .summary, .source { line-height: 1.8; color: #5b4635; }
.ask { display: grid; gap: 10px; margin-top: 24px; text-align: left; }
.ask label { font-weight: 700; }
.ask textarea { width: 100%; resize: vertical; padding: 12px; border: 1px solid #c4a457; border-radius: 10px; background: #fffaf0; color: #3a2c22; font: inherit; line-height: 1.6; }
.ask button { min-height: 50px; border: 0; border-radius: 12px; background: #8f3030; color: #fff8e9; font: inherit; font-size: 16px; cursor: pointer; }
.ask button:disabled { opacity: .65; cursor: wait; }
.error { color: #9b2222; line-height: 1.7; }
.results { margin-top: 28px; text-align: left; }
.topics { color: #7a2626; font-weight: 700; }
.picks { list-style: none; margin: 18px 0; padding: 0; }
.picks li { margin-top: 12px; padding: 16px; border: 1px solid rgba(212,175,55,.45); border-radius: 12px; background: #fffaf0; line-height: 1.8; }
.picks strong { color: #7a2626; font-size: 18px; }
.picks p { margin: 8px 0 0; }
.picks b { margin-right: 9px; color: #a63a3a; }
.lunar { display: inline-block; margin-left: 10px; color: #725d48; }
.source { font-size: 13px; }
@media (max-width: 640px) { .panel { padding: 30px 18px; } }
</style>
