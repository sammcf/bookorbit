<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { ReadingInsightsSharedWithMePage } from '@bookorbit/types'

import { api } from '@/lib/api'

const shared = ref<ReadingInsightsSharedWithMePage>({ items: [], total: 0, page: 0, pageSize: 100 })
const loading = ref(false)
const error = ref(false)

onMounted(load)

async function load() {
  loading.value = true
  error.value = false
  try {
    const response = await api('/api/v1/reading-insights-sharing/shared-with-me?page=0&pageSize=100')
    if (!response.ok) throw new Error('load')
    shared.value = (await response.json()) as ReadingInsightsSharedWithMePage
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

function handleRetry() {
  void load()
}
</script>

<template>
  <section aria-labelledby="shared-with-me-heading" class="space-y-4">
    <div>
      <h2 id="shared-with-me-heading" class="settings-group-label mb-0">{{ $t('settings.sharedWithMe.title') }}</h2>
      <p class="settings-hint">{{ $t('settings.sharedWithMe.description') }}</p>
    </div>
    <p v-if="loading" role="status" class="text-sm text-muted-foreground">{{ $t('common.loading') }}</p>
    <div v-else-if="error" role="alert" class="rounded-lg border border-destructive/30 bg-card p-4">
      <p class="text-sm text-destructive">{{ $t('settings.sharedWithMe.error') }}</p>
      <button type="button" class="settings-btn-outline mt-3" @click="handleRetry">{{ $t('common.retry') }}</button>
    </div>
    <p v-else-if="shared.items.length === 0" class="rounded-lg border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
      {{ $t('settings.sharedWithMe.empty') }}
    </p>
    <ul v-else class="grid gap-3 sm:grid-cols-2">
      <li v-for="subject in shared.items" :key="subject.subjectUserId">
        <RouterLink
          :to="{ name: 'settings-shared-reading', params: { userId: subject.subjectUserId } }"
          class="block rounded-lg border border-border bg-card p-4 shadow-xs transition-colors hover:bg-muted/30"
        >
          <p class="font-medium text-foreground">{{ subject.name }}</p>
          <p class="mt-1 text-xs text-muted-foreground">
            {{ $t(`settings.privacySharing.levels.${subject.sharingLevel}.title`) }}
          </p>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>
