<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AlmanacDay, AlmanacTopic } from '@/api/divinationApi'

const props = defineProps<{
  days: AlmanacDay[]
  topics: AlmanacTopic[]
  recommendations: { date: string; reason: string }[]
}>()

const selectedDate = ref('')
const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const terms = computed(() => [...new Set(props.topics.flatMap(topic => topic.terms))])
const recommended = computed(() => new Map(props.recommendations.map(item => [item.date, item.reason])))
const dayMap = computed(() => new Map(props.days.map(day => [day.date, day])))
const selected = computed(() => dayMap.value.get(selectedDate.value))
const selectedReason = computed(() => recommended.value.get(selectedDate.value))

function matches(day: AlmanacDay) {
  return terms.value.length > 0 && terms.value.some(term => day.yi.includes(term)) && !terms.value.some(term => day.ji.includes(term))
}

function lunarShort(day: AlmanacDay) {
  return day.lunar_date.split('月').at(-1) || day.lunar_date
}

const months = computed(() => {
  const keys = [...new Set(props.days.map(day => day.date.slice(0, 7)))].sort()
  return keys.map(key => {
    const [year, month] = key.split('-').map(Number)
    const firstWeekday = new Date(year, month - 1, 1, 12).getDay()
    const count = new Date(year, month, 0, 12).getDate()
    const cells: (AlmanacDay | null)[] = Array(firstWeekday).fill(null)
    for (let day = 1; day <= count; day++) {
      const date = `${key}-${String(day).padStart(2, '0')}`
      cells.push(dayMap.value.get(date) ?? null)
    }
    while (cells.length % 7) cells.push(null)
    return { key, label: `${year} 年 ${month} 月`, cells }
  })
})

watch(() => props.days, () => { selectedDate.value = '' })
</script>

<template>
  <div class="month-calendar">
    <p v-if="terms.length" class="legend"><span class="legend-mark" aria-hidden="true"></span>符合問事宜忌的日期<span v-if="recommendations.length" class="legend-recommend">推薦</span><template v-if="recommendations.length">為推薦日期</template></p>
    <p v-else-if="recommendations.length" class="legend"><span class="legend-recommend">推薦</span>為推薦日期</p>
    <p class="calendar-hint">點選日期查看當日農民曆</p>
    <section v-for="month in months" :key="month.key" class="month" :aria-label="month.label">
      <h3>{{ month.label }}</h3>
      <div class="weekdays" aria-hidden="true"><span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span></div>
      <div class="month-grid">
        <template v-for="(day, index) in month.cells" :key="day?.date ?? `empty-${index}`">
          <button
            v-if="day"
            type="button"
            class="day"
            :class="{ matched: matches(day), recommended: recommended.has(day.date), selected: selectedDate === day.date }"
            :aria-pressed="selectedDate === day.date"
            :aria-label="`${day.date} ${day.lunar_date}${matches(day) ? '，符合問事宜忌' : ''}${recommended.has(day.date) ? '，推薦日期' : ''}`"
            @click="selectedDate = selectedDate === day.date ? '' : day.date"
          >
            <strong>{{ Number(day.date.slice(8, 10)) }}</strong>
            <span class="lunar-short">{{ lunarShort(day) }}</span>
            <span v-if="recommended.has(day.date)" class="recommend-tag">推薦</span>
          </button>
          <span v-else class="empty" aria-hidden="true"></span>
        </template>
      </div>
      <section v-if="selected && selectedDate.startsWith(month.key)" class="detail" aria-live="polite">
        <div class="detail-head">
          <div><h4>{{ selected.date }}</h4><p class="lunar-full">{{ selected.lunar_date }}</p></div>
          <span v-if="selectedReason" class="detail-tag">推薦日期</span>
          <span v-else-if="matches(selected)" class="detail-tag matched-tag">符合問事</span>
        </div>
        <p v-if="selectedReason" class="reason">{{ selectedReason }}</p>
        <p class="detail-row"><b class="yi">宜</b><span>{{ selected.yi.join('、') || '無' }}</span></p>
        <p class="detail-row"><b class="ji">忌</b><span>{{ selected.ji.join('、') || '無' }}</span></p>
      </section>
    </section>
  </div>
</template>

<style scoped>
.month-calendar { text-align: left; color: #3a2c22; }
.legend, .calendar-hint { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0 0 8px; font-size: calc(13px * var(--fs, 1)); line-height: 1.6; color: #5b4635; }
.legend-mark { width: 14px; height: 14px; border: 1px solid #b48529; border-radius: 4px; background: #f7e8bd; }
.legend-recommend, .recommend-tag, .detail-tag { border-radius: 999px; background: #8f3030; color: #fffaf0; font-weight: 700; }
.legend-recommend { margin-left: 8px; padding: 1px 7px; font-size: 11px; }
.calendar-hint { margin-bottom: 16px; }
.month { margin: 0 0 18px; padding: 18px; border: 1px solid rgba(196,164,87,.5); border-radius: 16px; background: rgba(255,253,247,.82); }
.month h3 { margin: 0 0 14px; color: #7a2626; font-size: calc(20px * var(--fs, 1)); font-weight: 900; letter-spacing: .06em; text-align: center; }
.weekdays, .month-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; }
.weekdays { margin-bottom: 6px; color: #725d48; font-size: 12px; font-weight: 700; text-align: center; }
.weekdays span:first-child, .weekdays span:last-child { color: #9a3d38; }
.day { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; min-height: 58px; padding: 5px 1px; border: 1px solid transparent; border-radius: 9px; background: rgba(245,239,225,.55); color: #3a2c22; box-shadow: none; font: inherit; cursor: pointer; }
.day strong { font-size: calc(20px * var(--fs, 1)); line-height: 1.1; }
.lunar-short { max-width: 100%; overflow: hidden; color: #725d48; font-size: calc(10px * var(--fs, 1)); line-height: 1.3; white-space: nowrap; }
.day.matched { border-color: #bd913c; background: #f7e8bd; }
.day.recommended { border-color: #a63a3a; }
.day.selected { outline: 3px solid #8f3030; outline-offset: 1px; }
.day:focus-visible { outline: 3px solid #8f3030; outline-offset: 2px; }
.recommend-tag { padding: 1px 4px; font-size: 9px; line-height: 1.2; }
.detail { margin-top: 16px; padding: 16px; border-left: 4px solid #a63a3a; border-radius: 8px; background: #fffaf0; }
.detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.detail h4 { margin: 0; color: #7a2626; font-size: calc(20px * var(--fs, 1)); font-weight: 900; }
.lunar-full { margin: 3px 0 0; font-size: calc(13px * var(--fs, 1)); color: #725d48; }
.detail-tag { flex: none; padding: 3px 9px; font-size: 12px; }
.detail-tag.matched-tag { background: #a87c28; }
.reason { margin: 12px 0 0; line-height: 1.75; }
.detail-row { display: flex; align-items: flex-start; gap: 9px; margin: 12px 0 0; font-size: calc(14px * var(--fs, 1)); line-height: 1.8; }
.detail-row b { flex: none; padding: 0 6px; border-radius: 4px; color: white; }
.yi { background: #4f7a4a; }
.ji { background: #9a4b4b; }
@media (max-width: 480px) {
  .month { padding: 14px 9px; }
  .weekdays, .month-grid { gap: 3px; }
  .day { min-height: 54px; }
  .day strong { font-size: calc(18px * var(--fs, 1)); }
  .detail { padding: 12px; }
}
</style>