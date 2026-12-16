<script setup lang="ts">
/* 白話、神明指點、農民曆、問金鶴——同一頁由上往下排，使用者一路往下滑即可。
   原本是分頁切換，讀者得自己發現還有別的標籤；改成單頁長捲，順序固定為
   白話 → 神明指點 → 可以這樣做 → 農民曆 → 帶走 → 問金鶴。
   問金鶴會開 WebSocket，捲到該段才掛載。 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MarkdownText from '@/components/MarkdownText.vue'
import FortuneChat from '@/desktop/components/FortuneChat.vue'
import AlmanacGuidanceForm from '@/desktop/components/AlmanacGuidanceForm.vue'
import { isMobileViewport } from '@/utils/device'
import { sendWhenReady } from '@/live2d/websocketService'
import { useLive2DCompanionStore } from '@/stores/live2dCompanionStore'

interface ReadingInterpretation {
  offline?: boolean
  overall_meaning?: string
  relation_to_question?: string
  suggested_actions?: string[]

}

const props = defineProps<{
  /** 籤詩自帶的白話翻譯 */
  translation?: string | null
  /** 籤詩的一般解釋／典故（有就併在白話後面） */
  explanation?: string | null
  interpretation?: ReadingInterpretation | null
  /** AI 解籤還在路上 */
  pending?: boolean
  shareUrl?: string | null
  qrDataUrl?: string | null
  /** 沒有可分享的連結時（例如離線籤）要給的交代 */
  offlineHint?: string | null
  /* 「問金鶴」對話：有傳（含空字串）才顯示。空字串代表資料還沒到齊，
     先開對話、等資料到了再送。 */
  chatContext?: string | null
  chatSuggestions?: string[]
  sessionId?: string | null
}>()

const hasPlain = computed(() => Boolean(props.translation || props.explanation))
const hasReading = computed(() =>
  Boolean(props.pending || props.interpretation?.overall_meaning || props.interpretation?.relation_to_question)
)
const hasActions = computed(() => Boolean(props.interpretation?.suggested_actions?.length))

const hasAlmanac = computed(() => Boolean(props.sessionId && !props.interpretation?.offline))
const hasTakeaway = computed(() => Boolean(props.shareUrl || props.offlineHint))
const isMobile = isMobileViewport()
const companion = useLive2DCompanionStore()
const hasChat = computed(() => isMobile && props.chatContext != null)
const hasAny = computed(
  () => hasPlain.value || hasReading.value || hasActions.value || hasAlmanac.value || hasTakeaway.value || hasChat.value
)

const chatMounted = ref(false)
const chatSlot = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null

watch(
  () => [companion.hasGreeted, props.chatContext] as const,
  ([greeted, context]) => {
    if (!isMobile && greeted && context) void sendWhenReady({ type: 'remember-context', text: context })
  },
  { immediate: true }
)

function watchSlot(el: HTMLElement | null, mounted: typeof chatMounted) {
  if (!el) return
  if (typeof IntersectionObserver === 'undefined') { mounted.value = true; return }
  if (!observer) {
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const target = entry.target as HTMLElement
        if (target === chatSlot.value) chatMounted.value = true
        observer?.unobserve(target)
      }
    }, { rootMargin: '240px' })
  }
  observer.observe(el)
}

watch(chatSlot, el => watchSlot(el, chatMounted))
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <section v-if="hasAny" class="reading">
    <article v-if="hasPlain" class="block">
      <h3 class="block-title">白 話</h3>
      <MarkdownText v-if="translation" :value="translation" />
      <MarkdownText v-if="explanation" class="soft" :value="explanation" />
    </article>

    <article v-if="hasReading" class="block">
      <h3 class="block-title">神明指點</h3>
      <MarkdownText v-if="interpretation?.overall_meaning" class="interpretation" :value="interpretation.overall_meaning" />
      <MarkdownText v-if="interpretation?.relation_to_question" class="quote" :value="interpretation.relation_to_question" />
      <p v-if="pending && !interpretation?.overall_meaning" class="waiting">
        <span class="smoke" aria-hidden="true"><i></i><i></i><i></i></span>
        神明正在為你解這支籤，稍待片刻…
      </p>
    </article>

    <article v-if="hasActions" class="block">
      <h3 class="block-title">可以這樣做</h3>
      <ul>
        <li v-for="(item, i) in interpretation?.suggested_actions ?? []" :key="`a${i}`">
          <MarkdownText :value="item" as="span" inline />
        </li>
      </ul>
    </article>


    <article v-if="hasAlmanac" class="block">
      <h3 class="block-title">農 民 曆</h3>
      <AlmanacGuidanceForm :key="props.sessionId!" :session-id="props.sessionId!" :guidance-ready="Boolean(props.interpretation && !props.pending)" />
    </article>

    <article v-if="hasTakeaway" class="block">
      <h3 class="block-title">帶 走</h3>
      <div v-if="shareUrl" class="takeaway">
        <img v-if="qrDataUrl" class="takeaway-qr" :src="qrDataUrl" alt="掃描以在手機上開啟這支籤" />
        <div v-else class="takeaway-qr is-pending">QR 產生中…</div>
        <p>用手機掃描，推開廟門就能收下這支籤。想留成圖片的話，平安符也帶著同一個連結。</p>
        <p class="takeaway-url">{{ shareUrl }}</p>
      </div>
      <p v-else>{{ offlineHint }}</p>
    </article>

    <article v-if="hasChat" ref="chatSlot" class="block block-chat">
      <h3 class="block-title">問 小 奉</h3>
      <FortuneChat v-if="chatMounted" :context="chatContext ?? ''" :suggestions="chatSuggestions" />
      <p v-else class="placeholder">對話準備中…</p>
    </article>
  </section>
</template>

<style scoped>
.reading { margin-top: 22px; display: flex; flex-direction: column; gap: 10px; }

.block { padding: 22px 0 24px; }
.block + .block { border-top: 1px solid rgba(212, 175, 55, 0.3); }
/* 段落標題置中，底下壓一條短金線，讓每一段的起點一眼就看得出來 */
.block-title {
  margin: 0 0 18px;
  text-align: center;
  font-size: calc(17px * var(--fs, 1));
  font-weight: 700;
  letter-spacing: 0.22em;
  text-indent: 0.22em;
  color: var(--jiang-hong-deep, #7a2626);
}
.block-title::after {
  content: '';
  display: block;
  width: 52px;
  height: 2px;
  margin: 10px auto 0;
  border-radius: 2px;
  background: linear-gradient(90deg, rgba(212, 175, 55, 0), var(--gold, #d4af37), rgba(212, 175, 55, 0));
}
.placeholder {
  margin: 0;
  text-align: center;
  font-size: calc(13.5px * var(--fs, 1));
  color: rgba(91, 70, 53, 0.66);
}
.block-chat :deep(.fortune-chat) { margin-top: 0; }

/* 全域的 .markdown-text 是給深色底用的米黃字（見 assets/styles.css），
   畫在這張近白的籤卡上等於看不見。 */
.block :deep(.markdown-text) { color: inherit; }
.interpretation { text-align: left; overflow-wrap: anywhere; }
.block .interpretation :deep(h3), .block .interpretation :deep(h4), .block .interpretation :deep(h5) { margin: 26px 0 14px; padding: 10px 14px; border-left: 3px solid #a63a3a; border-radius: 0 8px 8px 0; background: rgba(212, 175, 55, .12); color: #7a2626; font-size: calc(17px * var(--fs, 1)); line-height: 1.6; letter-spacing: .04em; }
.block .interpretation :deep(h3:first-child), .block .interpretation :deep(h4:first-child), .block .interpretation :deep(h5:first-child) { margin-top: 0; }
.interpretation :deep(p) { margin-bottom: 18px; line-height: 2; }
.interpretation :deep(ul), .interpretation :deep(ol) { margin: 0 0 20px; padding-left: 1.4em; }
.interpretation :deep(li) { margin-bottom: 10px; line-height: 1.9; }

.block p,
.block :deep(p),
.block :deep(h4),
.block :deep(h5) {
  margin: 0 0 15px;
  font-size: calc(16px * var(--fs, 1));
  line-height: 2.05;
  letter-spacing: 0.045em;
  color: var(--ink, #3a2c22);
}
.block :deep(h4),
.block :deep(h5) {
  margin-top: 18px;
  font-size: calc(15.5px * var(--fs, 1));
  color: var(--jiang-hong-deep, #7a2626);
  font-weight: 700;
}
.block .soft,
.block .soft :deep(*) { color: rgba(58, 44, 34, 0.78); }
/* 「這支籤怎麼回應你的問題」：底色加框，和前段解說分開 */
.block .quote {
  padding: 14px 16px;
  border-left: 3px solid var(--gold, #d4af37);
  border-radius: 0 10px 10px 0;
  background: rgba(212, 175, 55, 0.08);
  color: var(--ink, #3a2c22);
}
.block .quote :deep(p:last-child) { margin-bottom: 0; }
.block ul,
.block :deep(ul),
.block :deep(ol) { margin: 0 0 12px; padding-left: 1.25em; }
.block li,
.block :deep(li) {
  margin-bottom: 10px;
  font-size: calc(16px * var(--fs, 1));
  line-height: 2;
  color: var(--ink, #3a2c22);
}
.block :deep(strong) { color: var(--ink, #3a2c22); font-weight: 700; }
.block :deep(em) { font-style: normal; color: var(--jiang-hong-deep, #7a2626); }
.block :deep(code) {
  padding: 0.08em 0.35em;
  border-radius: 4px;
  background: rgba(212, 175, 55, 0.14);
  font-family: inherit;
}
.block :deep(a) { color: var(--jiang-hong-deep, #7a2626); text-underline-offset: 3px; }

.takeaway { text-align: center; }
.takeaway-qr {
  display: block;
  width: calc(150px * var(--fs, 1));
  height: calc(150px * var(--fs, 1));
  margin: 0 auto 12px;
  padding: 8px;
  border-radius: 10px;
  background: #fffdf6;
  box-shadow: 0 6px 18px rgba(120, 90, 50, 0.16);
}
.takeaway-qr.is-pending {
  display: grid;
  place-items: center;
  font-size: calc(12.5px * var(--fs, 1));
  color: rgba(91, 70, 53, 0.55);
}
.takeaway-url {
  font-size: calc(12px * var(--fs, 1)) !important;
  line-height: 1.7 !important;
  word-break: break-all;
  color: rgba(91, 70, 53, 0.6) !important;
}

/* 等解籤：延用站上香煙裊裊的語彙，不要轉圈圈 */
.waiting {
  display: flex;
  align-items: center;
  gap: 12px;
  color: rgba(91, 70, 53, 0.7) !important;
}
.smoke {
  display: inline-flex;
  align-items: flex-end;
  gap: 3px;
  height: 18px;
}
.smoke i {
  display: block;
  width: 2px;
  height: 100%;
  border-radius: 2px;
  background: linear-gradient(180deg, rgba(150, 128, 104, 0), rgba(150, 128, 104, 0.75));
  animation: smoke-rise 1.6s ease-in-out infinite;
}
.smoke i:nth-child(2) { animation-delay: 0.35s; }
.smoke i:nth-child(3) { animation-delay: 0.7s; }

@keyframes smoke-rise {
  0%, 100% { opacity: 0.25; transform: scaleY(0.6); }
  50% { opacity: 0.9; transform: scaleY(1); }
}

@media (prefers-reduced-motion: reduce) {
  .smoke i { animation: none; }
}
</style>
