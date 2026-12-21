
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  TEMPLE_MUSIC_AMBIENT_VOLUME,
  TEMPLE_MUSIC_HOME_VOLUME,
  fadeOutTempleMusic,
  setTempleMusicMuted,
  startTempleMusic
} from '@/composables/useTempleMusic'

const router = useRouter()

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ===================== 開場影片 =====================
   同一個分頁第一次進首頁：全螢幕播一次開場影片，播完停在最後一幀，
   再依序淡入遮罩 → 標題 → 按鈕 → 小奉與音樂標示。
   之後回首頁（走完求籤、查籤、農民曆、按上一頁、重新整理）都不重播，
   直接顯示從影片擷取的最後一幀圖片。sessionStorage 跟著分頁走，
   關掉分頁再開才會重播。

   直式手機用直式影片（540×960），其餘（平板、電腦、手機橫放）用橫式影片
   （由 4K 原檔轉成 1920×1080 的網頁版）。定格圖是各自影片真正的最後一幀，
   解析度相同，且影片與定格圖共用同一組 object-fit／object-position，
   切換時畫面不會位移。 */
const INTRO_PLAYED_KEY = 'home-intro-played'
/* 右上角聲音鍵：關掉後同一個分頁內都維持靜音（開場影片配樂與廟宇背景音樂一起） */
const SOUND_MUTED_KEY = 'home-sound-muted'
/* 呼叫 play() 後 5 秒內沒真的開始播（網路慢、被擋、低電量模式…）就直接放棄 */
const INTRO_START_TIMEOUT_MS = 5000
/* 已經在播但中途卡住（緩衝停住）時的保險：影片 10 秒，給足緩衝後強制收尾 */
const INTRO_MAX_DURATION_MS = 22000
/* 淡入序列總長（見 CSS 的 --reveal-*），結束後拿掉過場用的 body class */
const REVEAL_TOTAL_MS = 1600
/* 影片配樂 → 廟宇背景音樂的交叉淡化：影片剩最後 1.5 秒開始，影片配樂淡出、
   背景音樂同時淡入；之後只剩背景音樂，影片配樂不會再出現（除非重新播放開場） */
const AUDIO_HANDOFF_MS = 1500
/* 輕觸略過時，影片配樂快速淡出再停，不硬切 */
const SKIP_AUDIO_FADE_MS = 500
/* 寬高比 ≤ 2:3 視為直式手機，用直式素材；iPad 直放（約 3:4）用橫式素材裁切，
   避免把 540 寬的直式影片放大到平板上變糊 */
const PORTRAIT_QUERY = '(max-aspect-ratio: 2/3)'

const INTRO_MEDIA = {
  portrait: {
    video: '/videos/home-intro-portrait.mp4',
    poster: '/images/home/home-intro-portrait-first.webp',
    still: '/images/home/home-intro-portrait-last.webp'
  },
  landscape: {
    video: '/videos/home-intro-landscape.mp4',
    poster: '/images/home/home-intro-landscape-first.webp',
    still: '/images/home/home-intro-landscape-last.webp'
  }
} as const

function readIntroPlayed() {
  try {
    return window.sessionStorage.getItem(INTRO_PLAYED_KEY) === '1'
  } catch {
    return false
  }
}

function readSoundMuted() {
  try {
    return window.sessionStorage.getItem(SOUND_MUTED_KEY) === '1'
  } catch {
    return false
  }
}

function writeSoundMuted(muted: boolean) {
  try {
    if (muted) window.sessionStorage.setItem(SOUND_MUTED_KEY, '1')
    else window.sessionStorage.removeItem(SOUND_MUTED_KEY)
  } catch {
    /* 寫不進去就只在這次有效 */
  }
}

function markIntroPlayed() {
  try {
    window.sessionStorage.setItem(INTRO_PLAYED_KEY, '1')
  } catch {
    /* 無痕模式等不能寫入時就算了，頂多下次再播一次 */
  }
}

const portraitQuery = window.matchMedia(PORTRAIT_QUERY)
const isPortraitLayout = ref(portraitQuery.matches)
function onOrientationChange(event: MediaQueryListEvent) {
  isPortraitLayout.value = event.matches
}

/* intro：只有影片，其他全部隱藏且不可點
   reveal：影片播完／略過，依序淡入
   instant：不播影片（已播過、減少動態效果、載入失敗），全部立即出現 */
type IntroPhase = 'intro' | 'reveal' | 'instant'
/* 在 setup 當下就決定，第一次渲染就是正確狀態，回首頁時不會先閃一下文字或影片 */
const shouldPlayIntro = !readIntroPlayed() && !prefersReducedMotion()
const phase = ref<IntroPhase>(shouldPlayIntro ? 'intro' : 'instant')
if (shouldPlayIntro) markIntroPlayed()

/* 影片選定的直／橫版本在一次播放期間固定不變；右上角「首頁動畫」重播時依當下方向重選 */
const introIsPortrait = ref(isPortraitLayout.value)
const introMedia = computed(() => INTRO_MEDIA[introIsPortrait.value ? 'portrait' : 'landscape'])
/* 這次進首頁是否用到過開場影片（首次進入，或按了「首頁動畫」重播） */
const introUsed = ref(shouldPlayIntro)
const introVideo = ref<HTMLVideoElement | null>(null)
const introEndedNaturally = ref(false)

/* 聲音：soundOn 是使用者的選擇；introSoundBlocked 是瀏覽器擋下有聲自動播放、
   只好先靜音播的狀態（使用者在畫面上點一下就會解除並開聲音） */
const soundOn = ref(!readSoundMuted())
const introSoundBlocked = ref(false)
setTempleMusicMuted(!soundOn.value)
const isAudible = computed(() => soundOn.value && !(phase.value === 'intro' && introSoundBlocked.value))

const stillSrc = computed(() => INTRO_MEDIA[isPortraitLayout.value ? 'portrait' : 'landscape'].still)

/* 影片自然播完時，影片本身就停在最後一幀，直接留著它最保險（零切換）；
   只有畫面轉向、素材版本跟著換掉時，才退回底下對應方向的定格圖 */
const isVideoShown = computed(
  () =>
    introUsed.value &&
    (phase.value === 'intro' || (introEndedNaturally.value && introIsPortrait.value === isPortraitLayout.value))
)
const isStillShown = computed(() => phase.value !== 'intro')

let introStartTimer = 0
let introMaxTimer = 0
let revealDoneTimer = 0
let audioHandoffStarted = false
let videoFadeTimer = 0
/* 離開首頁後，尚未回來的 play() promise 不可再改狀態或啟動背景音樂 */
let homeUnmounted = false

function clearIntroTimers() {
  window.clearTimeout(introStartTimer)
  window.clearTimeout(introMaxTimer)
  introStartTimer = 0
  introMaxTimer = 0
}

function setCompanionIntroClass(state: 'hidden' | 'revealing' | 'none') {
  document.body.classList.toggle('home-intro-hidden', state === 'hidden')
  document.body.classList.toggle('home-intro-revealing', state === 'revealing')
}

function finishIntro(mode: 'reveal' | 'instant') {
  if (homeUnmounted || phase.value !== 'intro') return
  clearIntroTimers()
  phase.value = mode
  if (mode === 'reveal') {
    setCompanionIntroClass('revealing')
    revealDoneTimer = window.setTimeout(() => setCompanionIntroClass('none'), REVEAL_TOTAL_MS)
  } else {
    setCompanionIntroClass('none')
  }
  /* 開場影片有自己的配樂，播放期間不放廟宇背景音樂，避免兩段音樂疊在一起；
     影片結束、被略過或失敗後才開始（一樣淡入） */
  startTempleMusic(TEMPLE_MUSIC_HOME_VOLUME)
}

/* 影片音量淡化。用計時器而不是 requestAnimationFrame：分頁切到背景時 rAF 會停，
   配樂就會一直停在原音量。iOS Safari 的 video.volume 是唯讀的，設定無效：
   淡化結束時一律補上靜音（或暫停），至少保證配樂會停 */
function fadeVideoAudio(video: HTMLVideoElement, duration: number, done?: () => void) {
  stopVideoAudioFade()
  const start = video.volume
  const startedAt = performance.now()
  const step = () => {
    const t = duration > 0 ? Math.min(1, (performance.now() - startedAt) / duration) : 1
    video.volume = Math.max(0, start * (1 - t))
    if (t < 1) return
    stopVideoAudioFade()
    video.muted = true
    done?.()
  }
  videoFadeTimer = window.setInterval(step, 40)
  step()
}

function stopVideoAudioFade() {
  window.clearInterval(videoFadeTimer)
  videoFadeTimer = 0
}

/* 交叉淡化：影片配樂淡出、廟宇背景音樂淡入（startTempleMusic 本身就是淡入） */
function beginAudioHandoff(remainingMs: number) {
  if (audioHandoffStarted) return
  audioHandoffStarted = true
  const video = introVideo.value
  if (video && !video.muted) fadeVideoAudio(video, remainingMs)
  startTempleMusic(TEMPLE_MUSIC_HOME_VOLUME)
}

function onIntroTimeUpdate() {
  if (phase.value !== 'intro') return
  const video = introVideo.value
  if (!video) return
  /* 以「播放時間真的往前走」判定已開始：WebKit 在還沒有畫面時也可能先發 playing */
  if (introStartTimer && video.currentTime > 0) {
    window.clearTimeout(introStartTimer)
    introStartTimer = 0
    if (!introMaxTimer) introMaxTimer = window.setTimeout(() => skipIntro(), INTRO_MAX_DURATION_MS)
  }
  if (Number.isFinite(video.duration) && video.duration > 0) {
    const remainingMs = (video.duration - video.currentTime) * 1000
    if (remainingMs <= AUDIO_HANDOFF_MS) beginAudioHandoff(Math.max(remainingMs, 50))
  }
}

function onIntroEnded() {
  if (phase.value !== 'intro') return
  introEndedNaturally.value = true
  finishIntro('reveal')
}

function onIntroError() {
  introVideo.value?.pause()
  finishIntro('instant')
}

/* 有聲自動播放被擋、正在靜音播放時，使用者第一次點畫面（點擊本身就是瀏覽器
   認可的互動）：直接把配樂打開、影片繼續播，這一下不當作略過 */
function unlockIntroSound() {
  const video = introVideo.value
  introSoundBlocked.value = false
  if (!video || phase.value !== 'intro' || audioHandoffStarted || !soundOn.value) return
  setVideoMuted(video, false)
  if (video.paused) void video.play().catch(() => undefined)
}

/* 開場期間全螢幕輕觸：聲音被擋時先開聲音，否則跳到結尾 */
function onIntroTap() {
  if (phase.value !== 'intro') return
  if (introSoundBlocked.value && soundOn.value) {
    unlockIntroSound()
    return
  }
  skipIntro()
}

/* 播放中輕觸畫面任一處（或按 Enter／空白鍵／Esc）：直接跳到結尾 */
function skipIntro() {
  if (phase.value !== 'intro') return
  const video = introVideo.value
  audioHandoffStarted = true
  if (video && !video.muted && !video.paused) {
    /* 畫面立刻跳到結尾，配樂則在背景淡出後才停 */
    fadeVideoAudio(video, SKIP_AUDIO_FADE_MS, () => video.pause())
  } else {
    video?.pause()
  }
  finishIntro('reveal')
}

function setVideoMuted(video: HTMLVideoElement, muted: boolean) {
  video.muted = muted
  video.defaultMuted = muted
  if (muted) video.setAttribute('muted', '')
  else video.removeAttribute('muted')
}

/* 盡量有聲播放：瀏覽器的自動播放政策通常只放行「靜音」影片（iPhone 與第一次
   進站幾乎一定如此），有聲版被擋（NotAllowedError）就改靜音再播一次，畫面照常；
   靜音也被擋（例如 iPhone 低電量模式）或影片本身壞掉，才直接顯示定格畫面。 */
async function playIntroVideo(video: HTMLVideoElement) {
  introSoundBlocked.value = false
  if (!soundOn.value) {
    setVideoMuted(video, true)
    await video.play()
    return
  }
  setVideoMuted(video, false)
  try {
    await video.play()
    return
  } catch (error) {
    if (phase.value !== 'intro') return
    if (!(error instanceof DOMException) || error.name !== 'NotAllowedError') throw error
  }
  introSoundBlocked.value = true
  setVideoMuted(video, true)
  await video.play()
}

/* src 不交給 Vue 綁定：Vue 重新渲染時會把同一個 src 再設一次，影片會被重新載入、
   播放中斷；改成這裡手動設定，只有素材真的換了才換 */
function ensureIntroSource(video: HTMLVideoElement) {
  const url = new URL(introMedia.value.video, window.location.href).href
  if (video.currentSrc !== url && video.src !== url) video.src = url
}

function startIntro() {
  const video = introVideo.value
  if (!video) {
    finishIntro('instant')
    return
  }
  video.playsInline = true
  ensureIntroSource(video)
  introStartTimer = window.setTimeout(() => {
    introVideo.value?.pause()
    finishIntro('instant')
  }, INTRO_START_TIMEOUT_MS)
  playIntroVideo(video).catch(() => {
    /* 自動播放被擋或無法播放：不等 5 秒，直接顯示定格畫面 */
    introVideo.value?.pause()
    finishIntro('instant')
  })
}

/* 分頁切到背景時瀏覽器可能把影片暫停，回來後續播 */
function onVisibilityChange() {
  const video = introVideo.value
  if (document.visibilityState === 'visible' && phase.value === 'intro' && video?.paused) {
    video.play().catch(() => {
      if (!video) return
      setVideoMuted(video, true)
      video.play().catch(() => finishIntro('instant'))
    })
  }
}

/* 右上角「首頁動畫」：重新播放開場影片（點擊是使用者互動，通常可以直接有聲）。
   背景音樂先淡出，影片播完後一樣交叉淡化回背景音樂、內容重新依序淡入 */
function replayIntro() {
  if (homeUnmounted || phase.value === 'intro') return
  const video = introVideo.value
  if (!video) return
  if (showTutorial.value) closeTutorial()
  window.clearTimeout(revealDoneTimer)
  stopVideoAudioFade()
  fadeOutTempleMusic(400)
  introIsPortrait.value = isPortraitLayout.value
  introUsed.value = true
  introEndedNaturally.value = false
  audioHandoffStarted = false
  video.volume = 1
  phase.value = 'intro'
  setCompanionIntroClass('hidden')
  /* 同步呼叫 play()，iPhone 才認得這是點擊觸發的播放 */
  ensureIntroSource(video)
  try {
    video.currentTime = 0
  } catch {
    /* 還沒載入 metadata 時不能設，從頭播本來就是 0 */
  }
  startIntro()
}

/* 右上角聲音鍵：按下去就靜音（影片配樂與背景音樂一起），再按一次恢復 */
function toggleSound() {
  if (!isAudible.value) {
    soundOn.value = true
    writeSoundMuted(false)
    if (phase.value === 'intro') unlockIntroSound()
  } else {
    soundOn.value = false
    writeSoundMuted(true)
    const video = introVideo.value
    if (video && phase.value === 'intro') setVideoMuted(video, true)
  }
  setTempleMusicMuted(!soundOn.value)
}

if (phase.value === 'intro') setCompanionIntroClass('hidden')

// 滑鼠視差：文字微幅錯位，加深景深
let raf = 0
let targetX = 0
let targetY = 0
let currentX = 0
let currentY = 0

function onPointerMove(event: PointerEvent) {
  targetX = (event.clientX / window.innerWidth - 0.5) * 2
  targetY = (event.clientY / window.innerHeight - 0.5) * 2
  if (!raf) raf = requestAnimationFrame(step)
}

function step() {
  currentX += (targetX - currentX) * 0.06
  currentY += (targetY - currentY) * 0.06
  const root = document.documentElement
  root.style.setProperty('--px', currentX.toFixed(4))
  root.style.setProperty('--py', currentY.toFixed(4))
  raf =
    Math.abs(targetX - currentX) > 0.001 || Math.abs(targetY - currentY) > 0.001
      ? requestAnimationFrame(step)
      : 0
}

function enterHall() {
  router.push('/oracle')
}

function go(path: string) {
  router.push(path)
}

// 教學影片
const showTutorial = ref(false)
const tutorialVideo = ref<HTMLVideoElement | null>(null)

function openTutorial() {
  showTutorial.value = true
  void nextTick(() => {
    const video = tutorialVideo.value
    if (!video) return
    video.currentTime = 0
    void video.play().catch(() => undefined)
  })
}

function closeTutorial() {
  tutorialVideo.value?.pause()
  showTutorial.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (phase.value === 'intro' && ['Escape', 'Enter', ' '].includes(event.key)) {
    /* 焦點在右上角按鈕上時，讓按鈕自己處理 Enter／空白鍵 */
    if (event.key !== 'Escape' && (event.target as HTMLElement | null)?.closest?.('.home-controls')) return
    event.preventDefault()
    if (event.key === 'Escape') skipIntro()
    else onIntroTap()
    return
  }
  if (event.key === 'Escape' && showTutorial.value) closeTutorial()
}

onMounted(() => {
  document.body.classList.add('celestial-home-open')
  portraitQuery.addEventListener('change', onOrientationChange)
  if (phase.value !== 'intro') startTempleMusic(TEMPLE_MUSIC_HOME_VOLUME)
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (phase.value === 'intro') startIntro()
  if (!prefersReducedMotion()) {
    window.addEventListener('pointermove', onPointerMove, { passive: true })
  }
})

onBeforeUnmount(() => {
  homeUnmounted = true
  document.body.classList.remove('celestial-home-open')
  clearIntroTimers()
  window.clearTimeout(revealDoneTimer)
  setCompanionIntroClass('none')
  stopVideoAudioFade()
  introVideo.value?.pause()
  portraitQuery.removeEventListener('change', onOrientationChange)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('keydown', onKeydown)
  if (raf) cancelAnimationFrame(raf)
  /* 離開首頁（入殿求籤、查籤、農民曆…）背景音樂不停，淡成小聲的背景繼續播 */
  startTempleMusic(TEMPLE_MUSIC_AMBIENT_VOLUME)
  const root = document.documentElement
  root.style.removeProperty('--px')
  root.style.removeProperty('--py')
})
</script>

<template>
  <div class="celestial-home" :class="`phase-${phase}`">
    <!-- ============ 背景：影片／定格圖 → 淡化遮罩 ============ -->
    <div class="stage" aria-hidden="true">
      <!-- 定格圖：影片真正的最後一幀；開場期間先載好但不顯示 -->
      <img
        class="stage-media stage-still"
        :class="{ 'is-shown': isStillShown }"
        :src="stillSrc"
        alt=""
        decoding="async"
        fetchpriority="high"
      />
      <!-- src 由程式手動設定（見 ensureIntroSource）；回首頁時不設 src，不會下載影片 -->
      <video
        ref="introVideo"
        class="stage-media stage-video"
        :class="{ 'is-shown': isVideoShown }"
        :poster="introUsed ? introMedia.poster : undefined"
        playsinline
        webkit-playsinline
        :preload="introUsed ? 'auto' : 'none'"
        disablepictureinpicture
        disableremoteplayback
        x-webkit-airplay="deny"
        tabindex="-1"
        @timeupdate="onIntroTimeUpdate"
        @ended="onIntroEnded"
        @error="onIntroError"
      ></video>
      <div class="veil reveal-veil"></div>
    </div>

    <!-- 開場期間蓋滿整個畫面：輕觸任一處跳到結尾 -->
    <button
      v-if="phase === 'intro'"
      class="intro-skip"
      type="button"
      :aria-label="introSoundBlocked && soundOn ? '開啟開場動畫聲音' : '略過開場動畫'"
      @click="onIntroTap"
    ></button>

    <!-- 右上角：首頁動畫（重播開場影片）＋聲音鍵 -->
    <div class="home-controls">
      <button
        v-if="phase !== 'intro'"
        class="control-btn control-replay"
        type="button"
        aria-label="重新播放首頁動畫"
        @click="replayIntro"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>
        <span>首頁動畫</span>
      </button>
      <span v-if="phase === 'intro' && introSoundBlocked && soundOn" class="sound-hint" aria-hidden="true">點一下開啟聲音</span>
      <button
        class="control-btn control-sound"
        :class="{ 'is-muted': !isAudible }"
        type="button"
        :aria-label="isAudible ? '靜音' : '開啟聲音'"
        :aria-pressed="!isAudible"
        @click="toggleSound"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
          <template v-if="isAudible">
            <path d="M15.2 9.2a4 4 0 0 1 0 5.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            <path d="M17.6 6.8a7.4 7.4 0 0 1 0 10.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </template>
          <path v-else d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <!-- ============ 主視覺文案 ============ -->
    <main class="celestial-hero">
      <h1 class="title reveal-step-1">籤好運</h1>
      <p class="subtitle reveal-step-1">誠 心 一 問 · 天 意 自 來</p>

      <div class="actions reveal-step-2">
        <button class="btn btn-primary" type="button" @click="enterHall()"><span class="btn-label">入 殿 求 籤</span></button>
        <button class="btn btn-ghost" type="button" @click="go('/query')"><span class="btn-label">查籤／查農民曆</span></button>
      </div>
      <div class="tutorial-link reveal-step-2">
        <button class="link-btn" type="button" @click="openTutorial">
          <span class="play-dot" aria-hidden="true"></span>第一次來？看 90 秒求籤教學
        </button>
      </div>
    </main>

    <!-- 教學影片 -->
    <div v-if="showTutorial" class="tutorial-overlay" role="dialog" aria-modal="true" aria-label="求籤教學影片" @click.self="closeTutorial">
      <div class="tutorial-box">
        <button class="tutorial-close" type="button" aria-label="關閉教學影片" @click="closeTutorial">✕</button>
        <video
          ref="tutorialVideo"
          class="tutorial-video"
          src="/videos/tutorial.mp4"
          controls
          playsinline
          preload="auto"
          @ended="closeTutorial"
        ></video>
      </div>
    </div>

    <!-- 背景音樂版權標示：預設收成一顆小圖示，滑過／focus 到才展開文字，
         平常不佔畫面，但版權資訊仍找得到、點得到 -->
    <div class="music-credit reveal-step-3">
      <span class="music-credit-icon" aria-hidden="true">♪</span>
      <span class="music-credit-text">
        <a href="https://breakingcopyright.com/song/neutrin05-timeless" target="_blank" rel="noopener noreferrer">Timeless</a> by Neutrin05
      </span>
    </div>
  </div>
</template>

<style>
/* 沉浸式首頁期間鎖住捲動（body 需全域選取器） */
body.celestial-home-open {
  overflow: hidden;
}

/* 小奉是 App.vue 掛在 body 底下的全站元件（.live2d-companion），首頁開場期間
   從這裡用 body class 把它藏起來、不可點；淡入序列時排在最後一段出現。
   離開首頁時 class 會被拿掉，其他頁面不受影響。 */
body.home-intro-hidden .live2d-companion {
  opacity: 0;
  visibility: hidden;
}
body.home-intro-revealing .live2d-companion {
  transition: opacity 0.6s ease 0.9s, visibility 0s linear 0.9s;
}
@media (prefers-reduced-motion: reduce) {
  body.home-intro-revealing .live2d-companion { transition: none; }
}
</style>

<style scoped>
.celestial-home {
  --jiang-hong: #a63a3a;
  --jiang-hong-deep: #7a2626;
  --cream: #fbf9f5;
  --gold: #d4af37;
  --gold-soft: #f2e2b3;
  --gold-line: rgba(212, 175, 55, 0.45);
  --ink: #3a2c22;
  --ink-soft: #5b4635;

  position: fixed;
  inset: 0;
  overflow: hidden;
  /* 跟影片第一幀／定格圖的紙色接近：素材還沒載入前不會閃黑或閃白 */
  background: #f1e2c8;
  color: var(--ink);
  font-family: 'Noto Serif TC', serif;
  -webkit-font-smoothing: antialiased;
}

/* ===================== 背景層 =====================
   由下到上：定格圖 → 影片 → 淡化遮罩 →（.celestial-hero 文字與按鈕）→（body 底下的小奉） */
.stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
/* 影片與定格圖共用同一組尺寸、裁切與對齊，互相切換時畫面不會位移 */
.stage-media {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 50%;
  display: block;
  opacity: 0;
  pointer-events: none;
}
.stage-media.is-shown {
  opacity: 1;
}
/* 影片控制列、iOS 的播放鈕一律不顯示 */
.stage-video::-webkit-media-controls,
.stage-video::-webkit-media-controls-start-playback-button,
.stage-video::-webkit-media-controls-panel {
  display: none !important;
  -webkit-appearance: none;
}

/* 淡化遮罩：米黃色半透明，中央文字區最濃、往上下漸淡，
   上方紅日、神像輪廓與兩側山景仍看得出來 */
.veil {
  position: absolute;
  inset: 0;
  background:
    /* 只在標題、按鈕後方薄薄一層，讓神像的臉與身形透得出來；
       文字清晰度主要靠標題與副標的米色柔邊（text-shadow） */
    radial-gradient(ellipse 58% 26% at 50% 54%, rgba(250, 242, 226, 0.34) 0%, rgba(250, 242, 226, 0.16) 55%, rgba(250, 242, 226, 0) 100%),
    linear-gradient(
      180deg,
      rgba(250, 242, 226, 0) 0%,
      rgba(250, 242, 226, 0) 22%,
      rgba(250, 242, 226, 0.22) 34%,
      rgba(250, 242, 226, 0.32) 50%,
      rgba(250, 242, 226, 0.32) 66%,
      rgba(250, 242, 226, 0.2) 80%,
      rgba(250, 242, 226, 0.06) 93%,
      rgba(250, 242, 226, 0) 100%
    );
}

/* 開場期間蓋滿畫面的透明按鈕：輕觸即跳到結尾 */
.intro-skip {
  position: absolute;
  inset: 0;
  z-index: 10;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.intro-skip:focus {
  outline: none;
}

/* ===================== 開場／淡入序列 =====================
   intro：只有影片，遮罩、標題、按鈕、教學連結、音樂標示全部隱藏（visibility 一併
   拿掉，鍵盤 Tab 也點不到）。
   reveal：遮罩 0s → 標題 0.3s → 按鈕 0.6s → 音樂標示（與小奉）0.9s，各淡入 0.6s，約 1.5 秒。
   instant：全部立即出現。 */
/* 過渡只掛在 reveal 階段：隱藏（intro）與立即顯示（instant）都不帶過渡，
   就算樣式比 DOM 晚一步套用，也不會出現「先露出再淡掉」的閃爍 */
.phase-intro .reveal-veil,
.phase-intro .reveal-step-1,
.phase-intro .reveal-step-2,
.phase-intro .reveal-step-3 {
  opacity: 0;
  visibility: hidden;
}
.phase-reveal .reveal-veil,
.phase-reveal .reveal-step-1,
.phase-reveal .reveal-step-2,
.phase-reveal .reveal-step-3 {
  --reveal-delay: 0s;
  transition:
    opacity 0.6s ease var(--reveal-delay),
    visibility 0s linear var(--reveal-delay);
}
.phase-reveal .reveal-veil { transition-duration: 0.5s, 0s; }
.phase-reveal .reveal-step-1 { --reveal-delay: 0.3s; }
.phase-reveal .reveal-step-2 { --reveal-delay: 0.6s; }
.phase-reveal .reveal-step-3 { --reveal-delay: 0.9s; }

/* ===================== 前景內容 ===================== */
.celestial-hero {
  /* .title 的字級本身就是 clamp() 出來的響應式值，下面 .actions 對齊用的寬度／
     位移是照這個字級等比例算出來的（見 .actions 註解），所以共用同一個變數，
     視窗窄到 .title 字變小時，按鈕排也會跟著等比縮，不會對不上。 */
  --hero-title-fs: clamp(58px, 12vw, 132px);
  position: relative;
  z-index: 5;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 0 24px;
  transform: translate3d(calc(var(--px, 0) * 8px), calc(var(--py, 0) * 6px), 0);
}
.celestial-eyebrow {
  margin: 0 0 22px;
  font-size: 12px;
  letter-spacing: 0.5em;
  text-indent: 0.5em;
  color: var(--ink-soft);
  opacity: 0;
  animation: reveal 1.2s 0.2s ease-out forwards;
}
.celestial-eyebrow::before,
.celestial-eyebrow::after {
  content: '';
  display: inline-block;
  width: 40px;
  height: 1px;
  vertical-align: middle;
  background: linear-gradient(90deg, transparent, var(--gold-line));
  margin: 0 16px 4px;
}
.celestial-eyebrow::after { background: linear-gradient(90deg, var(--gold-line), transparent); }

.title {
  margin: 0;
  font-size: var(--hero-title-fs);
  font-weight: 700;
  letter-spacing: 0.16em;
  text-indent: 0.16em;
  line-height: 1.08;
  color: var(--jiang-hong-deep);
  /* 淡米色柔邊：讓暗紅字在神像、紅日前仍然清楚 */
  text-shadow:
    0 0 2px rgba(252, 246, 232, 1),
    0 0 6px rgba(252, 246, 232, 0.95),
    0 0 16px rgba(252, 246, 232, 0.9),
    0 0 34px rgba(252, 246, 232, 0.7);
}
.subtitle {
  margin: 26px 0 0;
  font-size: clamp(14px, 2.2vw, 18px);
  font-weight: 500;
  letter-spacing: 0.32em;
  text-indent: 0.32em;
  color: var(--ink);
  text-shadow: 0 0 2px rgba(252, 246, 232, 0.95), 0 0 12px rgba(252, 246, 232, 0.9);
}
.desc {
  margin: 18px auto 0;
  max-width: 30em;
  font-size: 14.5px;
  line-height: 2.1;
  letter-spacing: 0.08em;
  color: rgba(91, 70, 53, 0.82);
}

/* 寬度／位移是照 .title 實測反推的比例算出來的，不是寫死的 px：
   .title 有 text-indent 把「籤」往右推了一截，但「運」那端沒有對應的縮排，
   兩個字的實際墨色範圍在 .title 的幾何置中線上並不對稱——字級 132px（桌機
   常見寬度下 .title 吃到 clamp() 的頂點）時量出來是墨色寬 501.6px、
   整排要再往右挪 21.1px 才會貼齊，換算成字級的倍數正好是 3.8 倍寬、
   0.16 倍位移（0.16 跟 .title 自己的 text-indent 是同一個值，不是巧合）。
   兩邊都用 var(--hero-title-fs) 算，視窗窄到 .title 字變小時兩邊才會一起縮，
   不會像固定 px 那樣只在字級頂到 132px 的寬螢幕才對得上。 */
.actions {
  margin-top: 12px;
  display: flex;
  width: calc(var(--hero-title-fs) * 3.8);
  max-width: 100%;
  transform: translateX(calc(var(--hero-title-fs) * 0.16));
  gap: 18px;
  flex-wrap: wrap;
  justify-content: space-between;
}
.btn {
  appearance: none;
  border: 0;
  cursor: pointer;
  font-family: inherit;
  font-size: 17px;
  letter-spacing: 0.28em;
  text-indent: 0.28em;
  padding: 19px 46px;
  border-radius: 999px;
  transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.25s ease, color 0.25s ease;
}
/* 字放大、加粗，但按鈕外框完全不變：字級維持原值（外框的寬高照它算），
   改用 transform 只把文字本身放大——transform 不影響排版。
   字型與求籤頁的「身體健康」等選項相同：Noto Serif TC 粗體（700）。 */
.btn-label {
  display: inline-block;
  font-family: 'Noto Serif TC', serif;
  font-weight: 700;
  /* 粗體的半形空白比細體窄一點點（每個約 0.008em），補回來外框寬度才會完全不變 */
  word-spacing: 0.0078em;
  /* text-indent 會被 inline-block 再吃一次，按鈕本身已經縮排過了 */
  text-indent: 0;
  transform: scale(1.18);
  transform-origin: center;
}
.btn-primary {
  background: linear-gradient(150deg, var(--jiang-hong), var(--jiang-hong-deep));
  color: var(--gold-soft);
  box-shadow:
    0 5px 0 #5a1f1f,
    0 14px 34px rgba(122, 38, 38, 0.3),
    inset 0 0 0 2px rgba(242, 226, 179, 0.4);
}
.btn-primary:hover {
  transform: translateY(-3px);
  box-shadow:
    0 8px 0 #5a1f1f,
    0 20px 44px rgba(122, 38, 38, 0.38),
    inset 0 0 0 2px rgba(242, 226, 179, 0.65);
}
.btn-primary:active {
  transform: translateY(3px);
  transition: transform 0.08s ease, box-shadow 0.08s ease;
  box-shadow:
    0 1px 0 #5a1f1f,
    0 4px 10px rgba(122, 38, 38, 0.28),
    inset 0 0 0 2px rgba(242, 226, 179, 0.4);
}
/* 底色不透明：不管後面是神像、紅日還是山景，字都一樣清楚 */
.btn-ghost {
  background: #fbf6ea;
  color: var(--ink);
  box-shadow:
    inset 0 0 0 2px #d9bf6e,
    0 5px 0 rgba(120, 90, 50, 0.32),
    0 10px 26px rgba(120, 90, 50, 0.16);
}
.btn-ghost:hover {
  transform: translateY(-3px);
  background: #ffffff;
  color: var(--jiang-hong-deep);
  box-shadow:
    inset 0 0 0 2px #d9bf6e,
    0 8px 0 rgba(120, 90, 50, 0.32),
    0 16px 34px rgba(120, 90, 50, 0.18);
}
.btn-ghost:active {
  transform: translateY(3px);
  transition: transform 0.08s ease, box-shadow 0.08s ease;
  background: #fbf6ea;
  box-shadow:
    inset 0 0 0 2px #d9bf6e,
    0 1px 0 rgba(120, 90, 50, 0.28),
    0 4px 10px rgba(120, 90, 50, 0.14);
}
.btn:focus-visible {
  outline: 2px solid var(--jiang-hong);
  outline-offset: 3px;
}

/* 教學影片入口 */
.tutorial-link {
  margin-top: 14px;
}
.link-btn {
  appearance: none;
  border: 0;
  background: none;
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.14em;
  color: var(--ink);
  text-shadow: 0 0 2px rgba(252, 246, 232, 0.95), 0 0 10px rgba(252, 246, 232, 0.9);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 4px;
  border-bottom: 1px solid transparent;
  transition: color 0.2s ease, border-color 0.2s ease;
}
.link-btn:hover {
  color: var(--jiang-hong-deep);
  border-bottom-color: var(--gold-line);
}
.play-dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid #d9bf6e;
  background: #fbf6ea;
  position: relative;
  flex: none;
}
.play-dot::after {
  content: '';
  position: absolute;
  left: 8px;
  top: 6px;
  border-style: solid;
  border-width: 5px 0 5px 8px;
  border-color: transparent transparent transparent var(--jiang-hong);
}

/* 背景音樂版權標示：放右下角、字很小，不搶畫面但需要時看得到、點得到 */
.music-credit {
  position: fixed;
  right: 16px;
  bottom: 12px;
  z-index: 20;
  margin: 0;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 9.5px;
  letter-spacing: 0.02em;
  color: var(--ink-soft);
  /* 右下角背後是雲海與山景，給不透明底色才看得清楚 */
  background: #fbf6ea;
  box-shadow: 0 0 0 1px rgba(212, 175, 55, 0.35);
  pointer-events: auto;
}
.music-credit a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.music-credit a:hover {
  color: var(--jiang-hong-deep);
}

/* 右上角：首頁動畫＋聲音鍵。開場期間也要點得到聲音鍵，所以疊在全螢幕略過按鈕之上 */
.home-controls {
  position: fixed;
  top: calc(14px + env(safe-area-inset-top, 0px));
  right: calc(14px + env(safe-area-inset-right, 0px));
  z-index: 25;
  display: flex;
  align-items: center;
  gap: 8px;
}
.control-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 36px;
  min-width: 36px;
  padding: 0;
  border: 1px solid #d9bf6e;
  border-radius: 999px;
  background: #fbf6ea;
  color: var(--jiang-hong-deep);
  font-family: inherit;
  font-size: 13px;
  letter-spacing: 0.08em;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(58, 44, 34, 0.12);
  transition: background 0.2s ease, transform 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}
.control-btn svg {
  width: 20px;
  height: 20px;
  flex: none;
}
.control-replay {
  padding: 0 14px 0 10px;
}
.control-replay svg {
  width: 16px;
  height: 16px;
}
.control-btn:hover {
  background: #fff8e6;
}
.control-btn:active {
  transform: scale(0.96);
}
.control-btn:focus-visible {
  outline: 2px solid var(--jiang-hong);
  outline-offset: 2px;
}
.control-sound.is-muted {
  color: var(--ink-soft);
}
.sound-hint {
  padding: 4px 10px;
  border-radius: 999px;
  background: #fbf6ea;
  color: var(--jiang-hong-deep);
  font-size: 12px;
  letter-spacing: 0.06em;
  box-shadow: 0 2px 8px rgba(58, 44, 34, 0.12);
  pointer-events: none;
  animation: sound-hint-pulse 1.6s ease-in-out infinite;
}
@keyframes sound-hint-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}
@media (prefers-reduced-motion: reduce) {
  .sound-hint { animation: none; }
}
/* 首頁動畫鈕跟著淡入序列最後一段出現 */
.phase-reveal .control-replay {
  animation: control-fade-in 0.6s ease 0.9s both;
}
@keyframes control-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* 教學影片視窗 */
.tutorial-overlay {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  padding: 5vh 4vw;
  background: rgba(58, 44, 34, 0.62);
  backdrop-filter: blur(6px);
  animation: reveal 0.32s ease-out;
}
.tutorial-box {
  position: relative;
  width: min(960px, 100%);
  border-radius: 18px;
  overflow: hidden;
  background: #0d0906;
  box-shadow: 0 30px 80px rgba(40, 26, 14, 0.5), 0 0 0 1px rgba(212, 175, 55, 0.35);
}
.tutorial-video {
  display: block;
  width: 100%;
  max-height: 78vh;
  background: #0d0906;
}
.tutorial-close {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 2;
  width: 38px;
  height: 38px;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
  font-size: 15px;
  color: var(--gold-soft);
  background: rgba(30, 20, 12, 0.7);
  transition: background 0.2s ease, transform 0.2s ease;
}
.tutorial-close:hover { background: rgba(122, 38, 38, 0.85); transform: scale(1.06); }

/* ===================== 動畫 ===================== */
@keyframes reveal {
  from { opacity: 0; transform: translateY(18px); filter: blur(6px); }
  to { opacity: 1; transform: translateY(0); filter: blur(0); }
}
/* 觸控裝置不要留下卡住的 hover 效果 */
@media (hover: none) {
  .btn:hover,
  .btn-primary:hover,
  .btn-ghost:hover,
  .link-btn:hover {
    transform: none;
  }
  .btn-primary:hover { background: linear-gradient(150deg, var(--jiang-hong), var(--jiang-hong-deep)); color: var(--gold-soft); }
  .btn-ghost:hover { background: #fbf6ea; color: var(--ink); }
  .link-btn:hover { color: var(--ink); }
  .btn-primary:active { transform: scale(0.98); }
  .btn-ghost:active { transform: scale(0.98); }
}

/* .actions 對齊 .title 的 3.8 倍寬公式，是照兩顆按鈕「並排不換行」量出來的；
   視窗窄到一個程度（實測約 950–1000px 之間），公式算出的寬度會小於兩顆按鈕
   本身的最小內容寬度，flex-wrap 就會把它們拆成兩行、右邊那顆整個掉位。
   桌機版路由只保證視窗 > 640px（見 src/utils/device.ts），640–1024px 這段
   還是有機會出現，所以在還沒真的窄到需要整排改直式（見下面 640px 那段）之前，
   先在這裡放棄跟標題精準對齊，退回單純置中，讓兩顆按鈕至少不會拆行、不會爆版。 */
@media (max-width: 1024px) {
  .actions {
    width: auto;
    max-width: 480px;
    transform: none;
    justify-content: center;
  }
}

@media (max-width: 640px) {
  .celestial-home {
    /* 手機瀏覽器的網址列會吃掉 100vh，用 dvh 才不會被截 */
    height: 100dvh;
  }
  .celestial-hero { padding: 0 22px; }
  .celestial-eyebrow { font-size: 11px; letter-spacing: 0.34em; text-indent: 0.34em; }
  .celestial-eyebrow::before,
  .celestial-eyebrow::after { width: 22px; margin: 0 10px 4px; }
  .subtitle { margin-top: 20px; letter-spacing: 0.24em; text-indent: 0.24em; }
  .desc { margin-top: 14px; font-size: 14px; line-height: 1.95; }

  /* 按鈕改成整排，單手好按 */
  .actions {
    margin-top: 34px;
    gap: 12px;
    width: 100%;
    max-width: 320px;
    flex-direction: column;
  }
  .btn {
    width: 100%;
    padding: 16px 24px;
    font-size: 14px;
  }
  .tutorial-link { margin-top: 18px; }
  .link-btn { font-size: 12.5px; }

  /* 教學影片：留出上下安全距離，控制列才點得到 */
  .tutorial-overlay { padding: 3vh 4vw calc(3vh + env(safe-area-inset-bottom)); }
  .tutorial-box { border-radius: 14px; }
  .tutorial-video { max-height: 64vh; }
  .tutorial-close { width: 34px; height: 34px; top: 8px; right: 8px; }
}

/* 直式且螢幕偏矮：把上下留白再收一點 */
@media (max-width: 640px) and (max-height: 700px) {
  .desc { display: none; }
  .actions { margin-top: 26px; }
}

/* 螢幕高度不足（手機橫放、矮視窗）：只留標題與兩顆按鈕 */
@media (max-height: 560px) {
  .celestial-eyebrow { display: none; }
  .title { font-size: clamp(38px, 13vh, 72px); }
  .subtitle {
    margin-top: 12px;
    font-size: 13px;
    letter-spacing: 0.22em;
    text-indent: 0.22em;
  }
  .desc { display: none; }
  .actions {
    margin-top: 20px;
    flex-direction: row;
    width: auto;
    max-width: none;
  }
  .btn { width: auto; padding: 12px 28px; font-size: 13px; }
  .tutorial-link { margin-top: 12px; }
  .tutorial-video { max-height: 74vh; }
}

@media (prefers-reduced-motion: reduce) {
  .phase-reveal .reveal-veil,
  .phase-reveal .reveal-step-1,
  .phase-reveal .reveal-step-2,
  .phase-reveal .reveal-step-3 {
    transition: none;
  }
  .celestial-eyebrow, .desc {
    opacity: 1;
    animation: none;
  }
}
</style>
