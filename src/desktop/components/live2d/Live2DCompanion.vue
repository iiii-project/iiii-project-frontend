<script setup lang="ts">
/**
 * 取代原本的 <iframe> 嵌入：這裡是 live2d-frontend 角色渲染邏輯移植進 Vue 後的容器元件。
 * 只放得下「全螢幕顯示角色 + 點角色彈出聊天室」這兩件事（比照原本 pet 模式的功能範圍），
 * 沒有側邊欄/角色切換/群組對話等 window 模式才有的東西。

 * 也沒有常駐的狀態列/舉手打斷鈕——聊天室只在點角色時彈出，關掉聊天室角色還是留在畫面上。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useAiStateStore } from '@/stores/aiStateStore'
import { useLive2DConfigStore } from '@/stores/live2dConfigStore'
import { useLive2DChatStore } from '@/stores/live2dChatStore'
import { useLive2DCompanionStore } from '@/stores/live2dCompanionStore'
import { useLive2DModel } from '@/composables/useLive2DModel'
import { useLive2DResize } from '@/composables/useLive2DResize'
import { resetExpression } from '@/composables/useLive2DExpression'
import { useAudioTask } from '@/composables/useAudioTask'
import { useInterrupt } from '@/composables/useInterrupt'
import { useLive2DWebSocket } from '@/composables/useLive2DWebSocket'
import { loadCubismCore } from '@/live2d/loadCubismCore'
import { useSpeechInput } from '@/utils/speech'
import lampAnimation from '@/assets/images/fengtian-lamp.webp'

const aiState = useAiStateStore()
const config = useLive2DConfigStore()
const chat = useLive2DChatStore()
const companion = useLive2DCompanionStore()

const containerRef = ref<HTMLDivElement | null>(null)
const modelInfoRef = computed(() => config.modelInfo)

const isChatOpen = ref(false)

/* 點角色開聊天室，是這個元件裡唯一真正的使用者手勢——自我介紹（會出聲）
   放在這裡呼叫，才過得了瀏覽器的 autoplay 政策。greet() 內部自己擋了只講一次，
   所以每次點開都呼叫也沒關係。 */
function toggleChat() {
  if (isChatOpen.value) {
    closeChat()
    return
  }
  isChatOpen.value = true
  companion.greet()
}

const { canvasRef } = useLive2DResize(containerRef, modelInfoRef)
useLive2DModel(modelInfoRef, canvasRef)
const { addAudioTask } = useAudioTask()
const { interrupt } = useInterrupt()
const ws = useLive2DWebSocket({ addAudioTask })
const spritePosition = ref({ x: 0, y: 0 })
let pointerStart: { x: number; y: number; originX: number; originY: number } | null = null
let spriteMoved = false

function startSpriteDrag(event: PointerEvent) {
  if (event.button !== 0) return
  pointerStart = { x: event.clientX, y: event.clientY, originX: spritePosition.value.x, originY: spritePosition.value.y }
  spriteMoved = false
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function moveSprite(event: PointerEvent) {
  if (!pointerStart) return
  const dx = event.clientX - pointerStart.x
  const dy = event.clientY - pointerStart.y
  if (Math.hypot(dx, dy) > 5) spriteMoved = true
  if (!spriteMoved) return
  const element = event.currentTarget as HTMLElement
  const maxX = Math.max(0, window.innerWidth - element.offsetWidth - 24)
  const minY = Math.min(0, 24 + element.offsetHeight - window.innerHeight)
  spritePosition.value = {
    x: Math.max(0, Math.min(maxX, pointerStart.originX + dx)),
    y: Math.max(minY, Math.min(0, pointerStart.originY + dy))
  }
}

function endSpriteDrag() {
  pointerStart = null
}

function onSpriteClick() {
  if (!spriteMoved) toggleChat()
  spriteMoved = false
}

/* 角色講完話（回到 idle）就把表情重置回預設，避免停在講話中途的表情上。 */
watch(
  () => aiState.aiState,
  (state) => {
    if (state !== 'idle') return
    const lappAdapter = (window as any).getLAppAdapter?.()
    if (lappAdapter) resetExpression(lappAdapter, modelInfoRef.value)
  }
)

const chatDraft = ref('')
const CHAT_MAX_LENGTH = 500

const {
  supported: speechSupported,
  isRecording: isChatRecording,
  hint: chatSpeechHint,
  stop: stopChatRecording,
  toggle: toggleChatRecording
} = useSpeechInput({
  get: () => chatDraft.value,
  set: (value) => { chatDraft.value = value },
  maxLength: CHAT_MAX_LENGTH
})

async function handleSend() {
  const text = chatDraft.value.trim()
  if (!text) return
  if (isChatRecording.value) return
  if (aiState.aiState === 'thinking-speaking') interrupt()

  chat.appendHumanMessage(text)
  ws.sendMessage({ type: 'text-input', text })
  chatDraft.value = ''
}

function onChatKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    void handleSend()
  }
}

function closeChat() {
  if (isChatRecording.value) stopChatRecording()
  isChatOpen.value = false
}

onMounted(async () => {
  await loadCubismCore()
  ws.connect()
})
</script>

<template>
  <div
    id="live2d-internal-wrapper"
    class="live2d-companion-root"
    ref="containerRef"
  >
    <canvas id="canvas" ref="canvasRef" class="live2d-companion-canvas" />
    <button
      type="button"
      class="companion-sprite"
      aria-label="開啟對話"
      :style="{ transform: `translate(${spritePosition.x}px, ${spritePosition.y}px)` }"
      @pointerdown="startSpriteDrag"
      @pointermove="moveSprite"
      @pointerup="endSpriteDrag"
      @pointercancel="endSpriteDrag"
      @click="onSpriteClick"
    >
      <img :src="lampAnimation" alt="奉天小燈" />
    </button>
  </div>

  <div v-if="isChatOpen" class="live2d-chatpanel">
    <div class="live2d-chatpanel__header">
      <span class="live2d-chatpanel__title">奉天小燈</span>
      <button type="button" class="live2d-chatpanel__close" title="關閉" @click="closeChat">✕</button>
    </div>

    <div class="live2d-chatpanel__messages">
      <div
        v-for="message in chat.messages"
        :key="message.id"
        class="live2d-chatpanel__bubble"
        :class="message.role === 'human' ? 'is-human' : 'is-ai'"
      >
        {{ message.content }}
      </div>
    </div>

    <div class="live2d-chatpanel__voice-row">
      <textarea
        v-model="chatDraft"
        class="live2d-chatpanel__transcript"
        rows="1"
        :maxlength="CHAT_MAX_LENGTH"
        :readonly="isChatRecording"
        aria-label="輸入想對奉天小燈說的話"
        placeholder="輸入訊息或按說話"
        @keydown="onChatKeydown"
      />
      <button
        v-if="speechSupported"
        type="button"
        class="live2d-chatpanel__mic"
        :class="{ on: isChatRecording }"
        :aria-pressed="isChatRecording"
        title="語音輸入"
        @click="toggleChatRecording"
      >
        {{ isChatRecording ? '停止' : '說話' }}
      </button>
      <button
        type="button"
        class="live2d-chatpanel__send"
        title="送出訊息"
        aria-label="送出訊息"
        :disabled="!chatDraft.trim() || isChatRecording"
        @click="handleSend"
      >➤</button>
    </div>
    <p v-if="chatSpeechHint && (isChatRecording || chatSpeechHint !== '正在聆聽，說完再按一次停止。')" class="live2d-chatpanel__speech-hint">{{ chatSpeechHint }}</p>
  </div>
</template>

<style>
.live2d-companion-root {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.live2d-companion-canvas {
  width: 100%;
  height: 100%;
  display: block;
  opacity: 0;
  pointer-events: none;
}

.companion-sprite {
  position: absolute;
  left: 12px;
  bottom: 12px;
  width: 128px;
  height: 128px;
  padding: 0;
  border: 0;
  background: transparent;
  box-shadow: none;
  cursor: grab;
  pointer-events: auto;
  touch-action: none;
}

.companion-sprite:active {
  cursor: grabbing;
}

.companion-sprite img {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
}

/* ── 聊天室：點角色才彈出，溫暖紙色調 + 圓角泡泡，跟解籤頁的籤紙/金線視覺呼應 ──
   （這幾個顏色跟 OracleWizard.vue 的 --jiang-hong/--gold 系列同一組值——
   這裡是 Teleport 到 body 的獨立元件，CSS 變數繼承不到，所以直接寫死。） */
.live2d-chatpanel {
  position: fixed;
  left: 150px;
  bottom: 16px;
  z-index: 6;
  width: min(360px, calc(100vw - 166px));
  max-height: min(60vh, 520px);
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  overflow: hidden;
  background: linear-gradient(180deg, rgba(255, 253, 244, 0.97), rgba(253, 246, 230, 0.95));
  border: 1px solid rgba(212, 175, 55, 0.45);
  box-shadow: 0 12px 30px rgba(120, 60, 40, 0.28);
  font-family: 'Noto Serif TC', serif;
  /* 角色畫布預設 pointer-events:none 穿透點擊，聊天室是獨立的 UI，
     不該被連帶穿透，所以要另外明講 auto。 */
  pointer-events: auto;
}

.live2d-chatpanel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  background: linear-gradient(135deg, #a63a3a, #7a2626);
  color: #fff3d6;
  flex: 0 0 auto;
}
.live2d-chatpanel__title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.14em;
}
.live2d-chatpanel__close {
  border: none;
  background: transparent;
  color: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  padding: 4px;
}
.live2d-chatpanel__close:hover {
  opacity: 0.75;
}

.live2d-chatpanel__messages {
  flex: 1;
  min-height: 120px;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.live2d-chatpanel__bubble {
  max-width: 84%;
  padding: 8px 12px;
  font-size: 12.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  box-shadow: 0 2px 6px rgba(120, 60, 40, 0.1);
}
.live2d-chatpanel__bubble.is-human {
  align-self: flex-end;
  background: rgba(212, 175, 55, 0.24);
  color: #3a2c22;
  border-radius: 14px 14px 4px 14px;
}
.live2d-chatpanel__bubble.is-ai {
  align-self: flex-start;
  background: rgba(166, 58, 58, 0.1);
  color: #3a2c22;
  border-radius: 14px 14px 14px 4px;
}

.live2d-chatpanel__voice-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 12px;
  border-top: 1px solid rgba(212, 175, 55, 0.35);
  flex: 0 0 auto;
}

.live2d-chatpanel__transcript {
  flex: 1;
  min-width: 0;
  min-height: 38px;
  max-height: 100px;
  padding: 8px 10px;
  border: 1px solid rgba(212, 175, 55, 0.45);
  border-radius: 10px;
  background: rgba(255, 253, 247, 0.9);
  color: #3a2c22;
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  resize: vertical;
}
.live2d-chatpanel__transcript:focus-visible {
  outline: 2px solid #a63a3a;
  outline-offset: 1px;
}

.live2d-chatpanel__mic,
.live2d-chatpanel__send {
  flex: 0 0 auto;
  border: 1px solid rgba(255, 253, 240, 0.4);
  background: radial-gradient(circle at 32% 28%, #f2e2b3, #a63a3a 78%);
  color: #fff5dd;
  border-radius: 999px;
  width: 34px;
  height: 34px;
  font-size: 14px;
  cursor: pointer;
  transition: transform 0.15s ease;
}
.live2d-chatpanel__mic {
  width: auto;
  min-width: 48px;
  padding: 0 9px;
  font-size: 11px;
}
.live2d-chatpanel__mic.on {
  background: #7a2626;
  animation: live2d-mic-pulse 1s ease-in-out infinite;
}
.live2d-chatpanel__send:disabled,
.live2d-chatpanel__mic:disabled {
  opacity: 0.5;
  cursor: wait;
}
.live2d-chatpanel__send:hover {
  transform: scale(1.06);
}
.live2d-chatpanel__send:active {
  transform: scale(0.94);
}
.live2d-chatpanel__speech-hint {
  margin: -4px 12px 9px;
  color: rgba(91, 70, 53, 0.78);
  font-size: 11px;
  line-height: 1.5;
}
@keyframes live2d-mic-pulse {
  50% { box-shadow: 0 0 0 4px rgba(166, 58, 58, 0.2); }
}
</style>
