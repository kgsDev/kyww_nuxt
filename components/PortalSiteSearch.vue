<!-- Site search for the portal dashboard.
     Searches ALL wwky_sites (sampled or not) by ID, stream name, description,
     basin and county. Fetches the full list once and filters in memory. -->
<script setup lang="ts">
const emit = defineEmits<{
  (e: 'zoom', payload: { lng: number; lat: number; zoom: number }): void
}>();

interface SearchSite {
  wwkyid_pk: number;
  stream_name?: string | null;
  description?: string | null;
  wwkybasin?: string | null;
  county?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

const MAX_RESULTS = 15;

const query = ref('');
const allSites = ref<SearchSite[]>([]);
const loading = ref(false);
const loadError = ref<string | null>(null);
let loaded = false;

const BASE_FIELDS = ['wwkyid_pk', 'stream_name', 'description', 'wwkybasin', 'latitude', 'longitude'];

// Loaded on first focus/keystroke so the dashboard doesn't pay for it up front.
const ensureLoaded = async () => {
  if (loaded || loading.value) return;
  loading.value = true;
  loadError.value = null;
  try {
    try {
      allSites.value = await useDirectus(readItems('wwky_sites', {
        fields: [...BASE_FIELDS, 'county'],
        sort: ['wwkyid_pk'],
        limit: -1
      })) as SearchSite[];
    } catch {
      // If the role can't read `county`, fall back without it rather than failing the search.
      allSites.value = await useDirectus(readItems('wwky_sites', {
        fields: BASE_FIELDS,
        sort: ['wwkyid_pk'],
        limit: -1
      })) as SearchSite[];
    }
    loaded = true;
  } catch (err) {
    console.error('Error loading sites for search:', err);
    loadError.value = 'Could not load sites. Try again in a moment.';
  } finally {
    loading.value = false;
  }
};

watch(query, (q) => { if (q) ensureLoaded(); });

const normalized = computed(() => query.value.trim().toLowerCase());

const results = computed(() => {
  const q = normalized.value;
  if (!q) return [];

  const isNumeric = /^\d+$/.test(q);
  const scored: { site: SearchSite; rank: number }[] = [];

  for (const site of allSites.value) {
    const id = String(site.wwkyid_pk);
    const name = (site.stream_name || '').toLowerCase();
    const desc = (site.description || '').toLowerCase();
    const basin = (site.wwkybasin || '').toLowerCase();
    const county = (site.county || '').toLowerCase();

    // Lower rank = better match
    let rank = -1;
    if (isNumeric && id === q) rank = 0;
    else if (isNumeric && id.startsWith(q)) rank = 1;
    else if (name.startsWith(q)) rank = 2;
    else if (name.includes(q)) rank = 3;
    else if (desc.includes(q)) rank = 4;
    else if (county.includes(q) || basin.includes(q)) rank = 5;
    else if (id.includes(q)) rank = 6;

    if (rank >= 0) scored.push({ site, rank });
  }

  return scored
    .sort((a, b) => a.rank - b.rank || a.site.wwkyid_pk - b.site.wwkyid_pk)
    .map(s => s.site);
});

const visibleResults = computed(() => results.value.slice(0, MAX_RESULTS));

const hasCoords = (site: SearchSite) =>
  typeof site.latitude === 'number' && typeof site.longitude === 'number';

const showOnMap = (site: SearchSite) => {
  if (!hasCoords(site)) return;
  emit('zoom', { lng: site.longitude as number, lat: site.latitude as number, zoom: 15 });
};

const openFirst = () => {
  const first = visibleResults.value[0];
  if (first) navigateTo(`/portal/sites/${first.wwkyid_pk}`);
};
</script>

<template>
  <UCard>
    <template #header>
      <h2 class="text-lg font-semibold">Find a Site</h2>
    </template>

    <UInput
      v-model="query"
      icon="i-heroicons-magnifying-glass"
      placeholder="Search by site ID, stream name, description, basin, or county"
      size="lg"
      :loading="loading"
      aria-label="Search sites"
      @focus="ensureLoaded"
      @keydown.enter.prevent="openFirst"
      @keydown.esc="query = ''"
    />

    <p v-if="loadError" class="mt-3 text-sm text-red-600">{{ loadError }}</p>

    <template v-else-if="normalized && !loading">
      <p class="mt-3 text-xs text-gray-500">
        <template v-if="results.length === 0">No sites match "{{ query.trim() }}".</template>
        <template v-else-if="results.length > MAX_RESULTS">
          Showing the first {{ MAX_RESULTS }} of {{ results.length }} matches — keep typing to narrow it down.
        </template>
        <template v-else>{{ results.length }} match{{ results.length === 1 ? '' : 'es' }}. Press Enter to open the first.</template>
      </p>

      <ul v-if="visibleResults.length" class="mt-2 divide-y divide-gray-200 border border-gray-200 rounded max-h-96 overflow-y-auto">
        <li
          v-for="site in visibleResults"
          :key="site.wwkyid_pk"
          class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 hover:bg-gray-50"
        >
          <div class="min-w-0">
            <NuxtLink :to="`/portal/sites/${site.wwkyid_pk}`" class="font-medium text-blue-700 hover:underline">
              {{ site.wwkyid_pk }}: {{ site.stream_name || 'Unnamed stream' }}
            </NuxtLink>
            <p v-if="site.description" class="text-sm text-gray-600 truncate">{{ site.description }}</p>
            <p class="text-xs text-gray-500">
              <span v-if="site.wwkybasin">Basin: {{ site.wwkybasin }}</span>
              <span v-if="site.wwkybasin && site.county"> &middot; </span>
              <span v-if="site.county">County: {{ site.county }}</span>
            </p>
          </div>
          <div class="flex gap-2 shrink-0">
            <UButton
              size="xs"
              variant="soft"
              icon="i-heroicons-map-pin"
              :disabled="!hasCoords(site)"
              @click="showOnMap(site)"
            >
              Map
            </UButton>
            <UButton size="xs" icon="i-heroicons-arrow-right" :to="`/portal/sites/${site.wwkyid_pk}`">
              View Site
            </UButton>
          </div>
        </li>
      </ul>
    </template>
  </UCard>
</template>
