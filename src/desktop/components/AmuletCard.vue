<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { cardLink, renderAmulet, amuletFileName, type Card } from '@/utils/amulet'
import { makeQrDataUrl } from '@/utils/qr'

const props = defineProps<{ card: Card }>()
defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const stage = ref<HTMLButtonElement>()
const image = shallowRef<ReturnType<typeof renderAmulet>>()
const qr = ref('')
const back = ref(false)
const message = ref('')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const motion = ref(!reduced.matches)
let press: { x: number; y: number; start: number } | undefined
let suppressClick = false
let file: File | undefined
let frame = 0

watch(() => props.card, async (card, _, cleanup) => {
  let active = true
  cleanup(() => { active = false })
  image.value = undefined
  file = undefined
  qr.value = message.value = ''
  back.value = false
  try {
    await document.fonts.ready
    if (!active) return
    const result = renderAmulet(card)
    image.value = result
    const bytes = Uint8Array.from(atob(result.png.split(',')[1]!), c => c.charCodeAt(0))
    file = new File([bytes], amuletFileName(card), { type: 'image/png' })
    const code = await makeQrDataUrl(cardLink(card), 900)
    if (active) qr.value = code
  } catch {
    if (active) message.value = image.value ? '無法產生 QR Code，仍可儲存圖片。' : '平安符繪製失敗，請重新開啟。'
  }
}, { immediate: true })

function reset() {
  cancelAnimationFrame(frame)
  stage.value?.style.removeProperty('--x')
  stage.value?.style.removeProperty('--y')
}
function begin(e: PointerEvent) {
  if (!e.isPrimary) {
    cancelGesture()
    return
  }
  suppressClick = false
  press = { x: e.clientX, y: e.clientY, start: e.timeStamp }
}
function cancelGesture() {
  suppressClick = true
  press = undefined
  reset()
}
function track(e: PointerEvent) {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) suppressClick = true
  if (!motion.value || back.value || !e.isPrimary) return
  if (e.pointerType !== 'mouse' && (!press || !suppressClick)) return
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const el = stage.value
    if (!el) return
    const box = el.getBoundingClientRect()
    // Touch pointers can move outside the card while still captured.
    const axis = (offset: number, size: number) => String(Math.max(-1, Math.min(1, 2 * offset / size - 1)))
    el.style.setProperty('--x', axis(e.clientX - box.left, box.width))
    el.style.setProperty('--y', axis(e.clientY - box.top, box.height))
  })
}
function release(e: PointerEvent) {
  if (!e.isPrimary) return
  if (press && e.timeStamp - press.start >= 450) suppressClick = true
  press = undefined
  if (e.pointerType !== 'mouse') reset()
}
function modeChanged() {
  reset()
  motion.value = !reduced.matches
}
function flip(event: MouseEvent) {
  if (!qr.value || (event.detail !== 0 && suppressClick)) return
  reset()
  message.value = ''
  back.value = !back.value
}
async function share() {
  const url = cardLink(props.card)
  try {
    if (navigator.share) {
      const files = file ? [file] : []
      await navigator.share(files.length && navigator.canShare?.({ files }) ? { files } : { url })
    } else {
      await navigator.clipboard.writeText(url)
      message.value = '已複製平安符連結'
    }
  } catch (error) {
    if ((error as Error).name !== 'AbortError') window.prompt('複製平安符連結', url)
  }
}
onMounted(() => {
  dialog.value?.showModal()
  reduced.addEventListener('change', modeChanged)
})
onUnmounted(() => {
  reset()
  reduced.removeEventListener('change', modeChanged)
})
</script>

<template>
  <dialog ref="dialog" aria-label="數位平安符" @cancel.prevent="$emit('close')" @click.self="$emit('close')">
    <section>
      <button class="close" aria-label="關閉" @click="$emit('close')">×</button>
      <button v-if="image" ref="stage" class="stage" :class="{ back }"
        :aria-label="back ? '點擊卡片，返回平安符' : [card.number, card.ganzhi, card.poem, card.note, image.wish, '點擊平安符，將好運帶走'].join(' ')"
        @pointerdown="begin" @pointermove="track" @pointerup="release" @pointerleave="reset"
        @contextmenu="cancelGesture" @pointercancel="cancelGesture" @click="flip">
        <span class="tilt">
          <span class="turn">
            <span class="face front">
              <template v-if="motion">
                <img v-for="(src, i) in image.art" :key="i" :src="src" alt="" draggable="false" />
                <span class="glint" :style="{ maskImage: 'url(' + image.art[2] + ')' }"></span>
              </template>
              <!-- Keep the full wallpaper as the long-press target above the moving layers. -->
              <img class="flat" :class="{ transparent: motion }" :src="image.png" draggable="false" alt="數位平安符" />
            </span>
            <span class="face reverse" :aria-hidden="!back">
              <img class="ground" :src="image.art[0]" alt="" />
              <span class="brand">籤 好 運</span>
              <strong>將這份好運帶走</strong>
              <img v-if="qr" class="code" :src="qr" alt="專屬平安符 QR Code" />
              <span>使用手機掃描，<br />即可收藏您的專屬平安符</span>
              <span class="details">祈福日期 {{ card.dateLabel }}<br />第 {{ card.number }} 籤 ・ {{ card.temple }}</span>
            </span>
          </span>
        </span>
      </button>
      <p aria-live="polite">{{ message || (!image ? '正在為你開符…' : back ? '點擊卡片，返回平安符' : '點擊平安符，將好運帶走') }}<span v-if="image && !back" class="save-tip">・長按儲存圖片</span></p>
      <footer v-if="image">
        <a :href="image.png" :download="amuletFileName(card)">儲存平安符</a>
        <button @click="share">分享平安符</button>
      </footer>
    </section>
  </dialog>
</template>

<style scoped>
dialog {
  margin: auto;
  border: none;
  padding: 0;
  background: transparent;
  color: #ffedc8;
  max-width: 100vw;
  max-height: 100dvh;
  overflow: auto;
  font: 14px/1.65 'Noto Serif TC', serif;
  text-align: center;
}
dialog::backdrop { background: radial-gradient(ellipse, #38141af7, #10090bf7); }
section { display: grid; justify-items: center; gap: 12px; padding: 24px 6vw; }
button, a { background: none; color: inherit; font: inherit; border: none; padding: 0; cursor: pointer; }
.close { position: fixed; top: max(4px, env(safe-area-inset-top)); right: 10px; font-size: 26px; width: 44px; z-index: 2; }
.stage {
  --x: 0;
  --y: 0;
  width: min(86vw, max(260px, calc((100dvh - 158px) * .5625)), 440px);
  aspect-ratio: 9 / 16;
  perspective: 1200px;
  container-type: inline-size;
  position: relative;
}
.tilt, .turn, .face, .front img, .glint, .ground {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 6% / 3.375%;
}
.tilt, .turn { transform-style: preserve-3d; }
.tilt {
  transform: rotateX(calc(-10deg * var(--y))) rotateY(calc(10deg * var(--x)));
  transition: transform .45s ease-out;
}
.stage:active:not(.back) .tilt { transition-duration: .13s; }
@media (hover: hover) {
  .stage:hover:not(.back) .tilt { transition-duration: .13s; }
}
.flat { -webkit-touch-callout: default; }
.flat.transparent { opacity: 0.001; }
.reverse img { pointer-events: none; }
.save-tip { display: none; }
@media (prefers-reduced-motion: no-preference) {
  .stage:not(.back) { touch-action: pinch-zoom; }
}
.turn { transition: transform .8s cubic-bezier(.45,0,.23,1); }
.back .turn { transform: rotateY(180deg); }
.turn::before {
  content: '';
  position: absolute;
  left: 50%;
  width: 3px;
  height: 100%;
  background: linear-gradient(#ad7339, #fff8d6, #9d5028, #ffe1a5);
  transform: translateX(-50%) rotateY(90deg) translateZ(50cqw);
}
.face {
  backface-visibility: hidden;
  overflow: hidden;
  box-shadow: 0 22px 48px #0008, 0 0 0 1px #edc486;
  background: #54141b;
  transform: translateZ(1.5px);
}
.front img, .glint { transition: transform .32s ease-out; }
.front img:first-child:not(.flat) { transform: translate(calc(-2px * var(--x)), calc(-2px * var(--y))) scale(1.02); }
.front img:nth-child(2) { transform: translate(calc(4px * var(--x)), calc(4px * var(--y))); }
.front img:nth-child(4) { transform: translate(calc(1.6px * var(--x)), calc(1.6px * var(--y))); }
.glint {
  mask-size: 100% 100%;
  mix-blend-mode: screen;
  background: linear-gradient(115deg, transparent 32%, #ffcc8660 44%, #fffdee 50%, #ffe6b066 55%, transparent 68%);
  background-size: 300% 100%;
  background-position: calc(50% - var(--x) * 40% - var(--y) * 10%) center;
  transition: background-position .3s;
}
.reverse {
  transform: rotateY(180deg) translateZ(1.5px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-evenly;
  font-size: 4.25cqw;
  letter-spacing: .08em;
  isolation: isolate;
}
.ground { z-index: -2; }
.reverse::before {
  content: '';
  position: absolute;
  inset: 4cqw;
  border: 1cqw double #efcf95;
  border-radius: 4cqw;
  z-index: -1;
}
.brand { letter-spacing: .35em; color: #f5cd87; }
strong { font-size: 7cqw; letter-spacing: .12em; }
.code { width: 68%; box-sizing: border-box; padding: 4%; background: #fbf9f5; border-radius: 2cqw; image-rendering: pixelated; }
.details { border-top: 1px solid #edcb8c80; padding-top: 4cqw; font-size: 3.75cqw; }
p { margin: 0; font-size: 13px; color: #ecd5b4; }
footer { display: flex; gap: 10px; }
footer > * { padding: 10px 16px; border-radius: 30px; border: 1px solid #edcb8c85; text-decoration: none; }
a { background: linear-gradient(125deg,#f8dfab,#d9af73); color: #54141b; }
@media (hover: none), (pointer: coarse), (max-width: 699px) {
  .save-tip { display: inline; }
  .stage { cursor: default; }
  .turn::before { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .stage *, .stage:hover:not(.back) .tilt, .stage:active:not(.back) .tilt { transition: none; }
}
</style>
