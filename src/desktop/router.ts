import type { RouteRecordRaw } from 'vue-router'

// 電腦版路由表：只負責這個資料夾底下的頁面，不受手機版開發影響。
const oracleEntry = () => import('./views/OracleEntry.vue')

export const desktopRoutes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: () => import('./views/HomeView.vue'), meta: { immersive: true } },
  { path: '/celestial', redirect: '/' },
  { path: '/amulet', component: () => import('./views/AmuletShare.vue'), meta: { immersive: true } },
  { path: '/fortune/:sessionId', name: 'fortune-share', component: () => import('./views/FortuneShare.vue'), meta: { immersive: true } },
  { path: '/oracle', name: 'oracle', component: oracleEntry, meta: { immersive: true } },
  { path: '/lookup', name: 'lookup', component: oracleEntry, meta: { immersive: true } },
  { path: '/query', name: 'query', component: () => import('./views/QueryView.vue'), meta: { immersive: true } }
]
