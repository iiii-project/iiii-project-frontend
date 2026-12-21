/* 廟宇背景音樂：全站共用一份（模組層級的單例），不跟著頁面元件一起被銷毀。
   首頁開始播放（音量 0.5）；點「入殿求籤」「查籤／查農民曆」離開首頁後不停，
   淡成很小聲的背景（AMBIENT），回首頁再淡回原本音量。

   不用 <audio loop> 的原生硬切，是因為銜接處聽得出喀一聲；改成自己在快播完時
   淡出，ended 事件觸發後歸零重播、再淡入，循環才聽不出接點。
   淡化用計時器而不是 requestAnimationFrame：分頁在背景時 rAF 會停，淡入會卡在音量 0。 */

const templeMusicUrl = new URL('../assets/audio/templemusic.mp3', import.meta.url).href

export const TEMPLE_MUSIC_HOME_VOLUME = 0.5
/* 其他頁面：淡淡的背景，不蓋過頁面上的語音與音效 */
export const TEMPLE_MUSIC_AMBIENT_VOLUME = 0.15
const MUSIC_FADE_MS = 1800

let templeMusic: HTMLAudioElement | null = null
let fadeTimer = 0
let fadeOutTimer = 0
let loopFadingOut = false
let active = false
let muted = false
let targetVolume = TEMPLE_MUSIC_HOME_VOLUME
/* 領籤的龍過場影片有自己的配樂：播放期間背景音樂淡到 0，影片結束再淡回來 */
let ducked = false
let duckSafetyTimer = 0
const DUCK_OUT_MS = 600
const DUCK_SAFETY_MS = 15000

/* 目前實際該有的音量（過場期間為 0） */
const currentTarget = () => (ducked ? 0 : targetVolume)

function duck() {
  ducked = true
  window.clearTimeout(duckSafetyTimer)
  /* 保險：萬一沒收到結束通知（例如過場中途離開頁面），時間到自動恢復 */
  duckSafetyTimer = window.setTimeout(unduck, DUCK_SAFETY_MS)
  if (templeMusic && active && !loopFadingOut) fadeVolume(templeMusic, 0, DUCK_OUT_MS)
}

function unduck() {
  window.clearTimeout(duckSafetyTimer)
  if (!ducked) return
  ducked = false
  if (templeMusic && active && !templeMusic.paused && !loopFadingOut) fadeVolume(templeMusic, targetVolume, MUSIC_FADE_MS)
}

if (typeof window !== 'undefined') {
  window.addEventListener('oracle-transition:start', duck)
  window.addEventListener('oracle-transition:end', unduck)
}

function fadeVolume(audio: HTMLAudioElement, target: number, duration: number) {
  window.clearInterval(fadeTimer)
  const start = audio.volume
  const startedAt = performance.now()
  const step = () => {
    const t = duration > 0 ? Math.min(1, (performance.now() - startedAt) / duration) : 1
    audio.volume = Math.min(1, Math.max(0, start + (target - start) * t))
    if (t >= 1) {
      window.clearInterval(fadeTimer)
      fadeTimer = 0
    }
  }
  fadeTimer = window.setInterval(step, 40)
  step()
}

function clearResume() {
  window.removeEventListener('pointerdown', resume)
  window.removeEventListener('keydown', resume)
}

/* 自動播放被擋時，等使用者第一次點擊／按鍵才真的開始（一樣淡入） */
function resume() {
  clearResume()
  const audio = templeMusic
  if (!active || !audio) return
  void audio
    .play()
    .then(() => {
      if (active && templeMusic === audio) fadeVolume(audio, currentTarget(), MUSIC_FADE_MS)
    })
    .catch(() => undefined)
}

function prime() {
  if (templeMusic) return templeMusic
  const audio = new Audio(templeMusicUrl)
  audio.preload = 'auto'
  audio.volume = 0
  audio.muted = muted
  templeMusic = audio

  // 快播完時提早淡出，避免循環接點卡一聲
  audio.addEventListener('timeupdate', () => {
    if (!active || !Number.isFinite(audio.duration) || loopFadingOut) return
    const remainingMs = (audio.duration - audio.currentTime) * 1000
    if (remainingMs <= MUSIC_FADE_MS) {
      loopFadingOut = true
      fadeVolume(audio, 0, Math.max(remainingMs, 50))
    }
  })
  audio.addEventListener('ended', () => {
    if (!active || templeMusic !== audio) return
    loopFadingOut = false
    audio.currentTime = 0
    void audio
      .play()
      .then(() => {
        if (active && templeMusic === audio) fadeVolume(audio, currentTarget(), MUSIC_FADE_MS)
      })
      .catch(() => undefined)
  })
  audio.load()
  return audio
}

/* 開始播放並淡入到 volume；已經在播就只把音量淡到新的目標（不會從頭重來） */
export function startTempleMusic(volume: number, fadeMs = MUSIC_FADE_MS) {
  targetVolume = volume
  window.clearTimeout(fadeOutTimer)
  const audio = prime()
  if (active) {
    if (!audio.paused && !loopFadingOut) fadeVolume(audio, currentTarget(), fadeMs)
    return
  }
  active = true
  loopFadingOut = false
  audio.volume = 0
  audio
    .play()
    .then(() => {
      if (active && templeMusic === audio) fadeVolume(audio, currentTarget(), fadeMs)
    })
    .catch(() => {
      if (!active || templeMusic !== audio) return
      window.addEventListener('pointerdown', resume, { once: true })
      window.addEventListener('keydown', resume, { once: true })
    })
}

export function isTempleMusicActive() {
  return active
}

/* 淡出後暫停並回到開頭（首頁重播開場動畫時用，影片結束再重新淡入） */
export function fadeOutTempleMusic(duration: number) {
  active = false
  loopFadingOut = false
  clearResume()
  const audio = templeMusic
  if (!audio) return
  fadeVolume(audio, 0, duration)
  window.clearTimeout(fadeOutTimer)
  fadeOutTimer = window.setTimeout(() => {
    if (active || templeMusic !== audio) return
    audio.pause()
    try {
      audio.currentTime = 0
    } catch {
      /* ignore */
    }
  }, duration + 50)
}

/* 首頁右上角聲音鍵 */
export function setTempleMusicMuted(value: boolean) {
  muted = value
  if (templeMusic) templeMusic.muted = value
  if (!value && active && templeMusic?.paused) resume()
}
