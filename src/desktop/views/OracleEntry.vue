<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const LookupView = defineAsyncComponent(() => import('./LookupView.vue'))
const OracleWizard = defineAsyncComponent(() => import('./OracleWizard.vue'))
const route = useRoute()
const router = useRouter()
const showingLookup = ref(route.path === '/lookup')
const component = computed(() => showingLookup.value ? LookupView : OracleWizard)

watch(() => route.path, (path) => {
  if (path === '/lookup') showingLookup.value = true
})

function showResult() {
  void router.replace('/oracle')
}

function restartLookup() {
  void router.replace('/lookup')
}

function startOracle() {
  showingLookup.value = false
  if (route.path !== '/oracle') void router.push('/oracle')
}
</script>

<template>
  <component :is="component" @show-result="showResult" @restart-lookup="restartLookup" @start-oracle="startOracle" />
</template>
