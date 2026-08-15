<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { ReadingInsightsEligibleViewer, ReadingInsightsEligibleViewerPage, ReadingInsightsViewerGrantPage } from '@bookorbit/types'

import { api } from '@/lib/api'

const viewers = ref<ReadingInsightsViewerGrantPage>({ items: [], total: 0, page: 0, pageSize: 100 })
const eligible = ref<ReadingInsightsEligibleViewerPage>({ items: [], total: 0, page: 0, pageSize: 100 })
const search = ref('')
const loading = ref(false)
const error = ref(false)
const pendingViewerId = ref<number | null>(null)

onMounted(load)

async function load() {
  loading.value = true
  error.value = false
  const query = new URLSearchParams({ page: '0', pageSize: '100' })
  if (search.value.trim()) query.set('search', search.value.trim())
  try {
    const [viewersResponse, eligibleResponse] = await Promise.all([
      api(`/api/v1/reading-insights-sharing/me/viewers?${query}`),
      api(`/api/v1/reading-insights-sharing/me/eligible-viewers?${query}`),
    ])
    if (!viewersResponse.ok || !eligibleResponse.ok) throw new Error('load')
    viewers.value = (await viewersResponse.json()) as ReadingInsightsViewerGrantPage
    eligible.value = (await eligibleResponse.json()) as ReadingInsightsEligibleViewerPage
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

function isGranted(viewer: ReadingInsightsEligibleViewer): boolean {
  return viewers.value.items.some((grant) => grant.viewerUserId === viewer.viewerUserId)
}

function viewerIdFromEvent(event: Event): number {
  return Number((event.currentTarget as HTMLElement).dataset.viewerId)
}

async function handleGrant(event: Event) {
  const viewerUserId = viewerIdFromEvent(event)
  pendingViewerId.value = viewerUserId
  error.value = false
  try {
    const response = await api(`/api/v1/reading-insights-sharing/me/viewers/${viewerUserId}`, { method: 'PUT' })
    if (!response.ok) throw new Error('grant')
    await load()
  } catch {
    error.value = true
  } finally {
    pendingViewerId.value = null
  }
}

async function handleRevoke(event: Event) {
  const viewerUserId = viewerIdFromEvent(event)
  pendingViewerId.value = viewerUserId
  error.value = false
  try {
    const response = await api(`/api/v1/reading-insights-sharing/me/viewers/${viewerUserId}`, { method: 'DELETE' })
    if (!response.ok) throw new Error('revoke')
    await load()
  } catch {
    error.value = true
  } finally {
    pendingViewerId.value = null
  }
}

function handleSearch() {
  void load()
}
</script>

<template>
  <section aria-labelledby="reading-insights-viewers-heading" class="rounded-lg border border-border bg-card p-4 shadow-xs md:p-5">
    <h3 id="reading-insights-viewers-heading" class="text-sm font-semibold text-foreground">
      {{ $t('settings.privacySharing.viewers.title') }}
    </h3>
    <p class="settings-hint">{{ $t('settings.privacySharing.viewers.description') }}</p>

    <p v-if="error" role="alert" class="mt-3 text-sm text-destructive">{{ $t('settings.privacySharing.viewers.error') }}</p>
    <p v-if="loading" role="status" class="mt-4 text-sm text-muted-foreground">{{ $t('common.loading') }}</p>
    <template v-else>
      <ul v-if="viewers.items.length" class="mt-4 divide-y divide-border">
        <li v-for="viewer in viewers.items" :key="viewer.viewerUserId" class="flex items-center justify-between gap-3 py-3 first:pt-0">
          <div class="min-w-0">
            <p class="settings-label truncate">{{ viewer.name }}</p>
            <p class="text-xs text-muted-foreground">@{{ viewer.username }}</p>
          </div>
          <button
            type="button"
            class="settings-btn-outline"
            :data-viewer-id="viewer.viewerUserId"
            :disabled="pendingViewerId === viewer.viewerUserId"
            @click="handleRevoke"
          >
            {{ $t('settings.privacySharing.viewers.revoke') }}
          </button>
        </li>
      </ul>
      <p v-else class="mt-4 text-sm text-muted-foreground">{{ $t('settings.privacySharing.viewers.empty') }}</p>

      <form class="mt-5 flex gap-2 border-t border-border pt-4" @submit.prevent="handleSearch">
        <label class="min-w-0 flex-1">
          <span class="sr-only">{{ $t('settings.privacySharing.viewers.search') }}</span>
          <input
            v-model="search"
            type="search"
            class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            :placeholder="$t('settings.privacySharing.viewers.search')"
          />
        </label>
        <button type="submit" class="settings-btn-outline">{{ $t('common.search') }}</button>
      </form>
      <ul class="mt-3 divide-y divide-border">
        <li v-for="viewer in eligible.items" :key="viewer.viewerUserId" class="flex items-center justify-between gap-3 py-3 first:pt-0">
          <div class="min-w-0">
            <p class="settings-label truncate">{{ viewer.name }}</p>
            <p class="text-xs text-muted-foreground">@{{ viewer.username }}</p>
          </div>
          <button
            type="button"
            class="settings-btn-outline"
            :data-viewer-id="viewer.viewerUserId"
            :disabled="isGranted(viewer) || pendingViewerId === viewer.viewerUserId"
            @click="handleGrant"
          >
            {{ isGranted(viewer) ? $t('settings.privacySharing.viewers.added') : $t('settings.privacySharing.viewers.add') }}
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>
