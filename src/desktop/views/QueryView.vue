<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { apiClient, toUserMessage } from '@/api/client'
import type { AlmanacGuidance } from '@/api/divinationApi'

const router = useRouter()
const fortuneIcon = new URL('../../assets/images/god-of-wealth.webp', import.meta.url).href
const almanacIcon = new URL('../../assets/images/home.webp', import.meta.url).href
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
            <button type="button" @click="router.push('/lookup')">
              <img :src="fortuneIcon" alt="" />
              <span><strong>查籤</strong><small>輸入籤號查詢</small></span>
            </button>
            <button type="button" @click="showingAlmanac = true">
              <img :src="almanacIcon" alt="" />
              <span><strong>查農民曆</strong><small>查詢適合的日子</small></span>
            </button>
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
            <p class="summary">{{ result.answer || result.summary }}</p>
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
.query-page { position: relative; min-height: 100dvh; padding: 0 20px calc(80px + env(safe-area-inset-bottom)); color: #3a2c22; font-family: 'Noto Serif TC', serif; }
.sky { position: fixed; inset: 0; z-index: 0; pointer-events: none; background: #ece4d2 url('../../assets/images/ground2.webp') center bottom / cover no-repeat; }
.bar, .content { position: relative; z-index: 1; width: 100%; margin: 0 auto; }
.bar { max-width: 940px; padding: calc(26px + env(safe-area-inset-top)) 0 10px; }
.back { border: 0; background: none; box-shadow: none; color: #5b4635; font-family: inherit; font-size: 19px; font-weight: 600; letter-spacing: .12em; cursor: pointer; padding: 6px 2px; }
.content { padding: 0; }
.content { max-width: 720px; }
.panel { background: rgba(255,253,247,.82); border: 1px solid rgba(212,175,55,.42); border-radius: 22px; box-shadow: 0 24px 60px rgba(120,90,50,.14); backdrop-filter: blur(10px); padding: 40px 38px 36px; text-align: center; }
.kicker { margin: 0 0 12px; color: #b8860b; font-size: 20px; font-weight: 900; letter-spacing: .36em; text-indent: .18em; }
h1 { margin: 0 0 10px; color: #7a2626; font-size: clamp(28px, 4.4vw, 40px); font-weight: 900; letter-spacing: .08em; }
.choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 28px auto 0; }
.choices button { display: flex; align-items: center; gap: 14px; min-height: 82px; padding: .35rem 1.1rem; border: 1px solid rgba(212,175,55,.42); border-radius: 16px; background: #fffdf8; color: #3a2c22; box-shadow: 0 3px 6px rgba(120,90,50,.16); font: inherit; text-align: left; cursor: pointer; }
.choices img { width: 68px; height: 68px; object-fit: contain; flex: none; }
.choices strong, .choices small { display: block; }
.choices strong { font-size: 19px; letter-spacing: .04em; }
.choices small { margin-top: 3px; color: #5b4635; font-size: 14px; }
.choices button:focus-visible, .ask button:focus-visible, .ask textarea:focus-visible, .back:focus-visible { outline: 3px solid #a63a3a; outline-offset: 3px; }
.intro, .status, .summary, .source { line-height: 1.8; color: #5b4635; }
.ask { display: grid; gap: 10px; margin-top: 24px; text-align: left; }
.ask label { color: #3a2c22; font-weight: 700; }
.ask textarea { width: 100%; resize: vertical; padding: 16px; border: 1px solid rgba(212,175,55,.42); border-radius: 16px; background: rgba(255,255,255,.85); color: #3a2c22; font: inherit; line-height: 1.8; }
.ask button { min-height: 54px; border: 0; border-radius: 999px; background: linear-gradient(150deg, #a63a3a, #7a2626); color: #f2e2b3; box-shadow: 0 5px 0 #5a1f1f, 0 12px 28px rgba(122,38,38,.28); font: inherit; font-size: 17px; font-weight: 600; letter-spacing: .15em; cursor: pointer; }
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
@media (max-width: 640px) { .query-page { padding: 0 14px calc(28px + env(safe-area-inset-bottom)); } .bar { padding: calc(16px + env(safe-area-inset-top)) 0 8px; } .content { padding: 10px 0 0; } .panel { padding: 26px 20px 24px; border-radius: 18px; } .choices { grid-template-columns: 1fr; } }
</style>
