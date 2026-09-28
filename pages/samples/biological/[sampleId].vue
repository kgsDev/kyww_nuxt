<script setup lang="ts">
// Public-facing biological assessment detail. No volunteer-identifying
// information; field photos only (the scanned form is withheld).
definePageMeta({
  layout: 'info'
});

const route = useRoute();
const sampleId = computed(() => route.params.sampleId);

const loading = ref(true);
const error = ref(null);
const sampleData = ref(null);
const siteData = ref(null);

const photos = ref([]);
const loadingPhotos = ref(true);

// Streamflow conditions recorded on the assessment.
// Stored as a string ('1','2','4','6') by the URadioGroup on the entry form.
const weatherflowConditions = {
  '1': 'Flooded over banks',
  '2': 'Water at bank level',
  '4': 'Water below bank level, but flowing',
  '6': 'Drought condition; not flowing'
};

// Scoring table, rating bands and colors live in utils/biologicalScoring.ts
// (auto-imported) so the entry form and both report pages agree.
const foundMacroinvertebrates = computed(() =>
  computeBiologicalBreakdown(sampleData.value).rows.filter(r => r.count > 0)
);

const totalOrganismsFound = computed(() =>
  foundMacroinvertebrates.value.reduce((acc, g) => acc + g.count, 0)
);

const habitatZones = computed(() => {
  if (!sampleData.value) return [];
  return [
    { label: 'Riffle', present: !!sampleData.value.habitatzone_riffle },
    { label: 'Leaf Packs', present: !!sampleData.value.habitatzone_leafpacks },
    { label: 'Woody Debris', present: !!sampleData.value.habitatzone_woodydebris },
    { label: 'Pools', present: !!sampleData.value.habitatzone_pools },
    { label: 'Undercut Banks', present: !!sampleData.value.habitatzone_undercutbanks },
    { label: 'Submerged Plants', present: !!sampleData.value.habitatzone_submergedplants }
  ];
});

// Field photos only. The scanned form is excluded because it commonly
// carries handwritten volunteer names.
const fetchSamplePhotos = async () => {
  try {
    loadingPhotos.value = true;
    const photoRecords = await useDirectus(
      readItems('lu_biological_photos', {
        filter: {
          sample_id: { _eq: sampleId.value },
          type: { _nin: ['form'] }
        },
        fields: ['id', 'type', 'file_path']
      })
    );

    if (photoRecords?.length > 0) {
      photos.value = photoRecords.map(record => ({
        id: record.id,
        type: record.type,
        url: record.file_path
      }));
    }
  } catch (error) {
    console.error('Error fetching photos:', error);
  } finally {
    loadingPhotos.value = false;
  }
};

// Explicit allow-list. No volunteer_id, no user_created, no other_samplers,
// and no read of biological_samples_directus_users.
const fetchSampleData = async () => {
  try {
    const sample = await useDirectus(
      readItem('biological_samples', sampleId.value, {
        fields: [
          'id',
          'wwky_id',
          'date',
          'start_time',
          'participants_adults',
          'participants_youth',
          'total_volunteer_minutes',
          'biological_water_quality_score',
          'weather_flow',
          'other_observations',
          'habitatzone_riffle',
          'habitatzone_leafpacks',
          'habitatzone_woodydebris',
          'habitatzone_pools',
          'habitatzone_undercutbanks',
          'habitatzone_submergedplants',
          ...MACROINVERTEBRATE_FIELDS
        ]
      })
    );

    if (sample) {
      sampleData.value = sample;

      const site = await useDirectus(
        readItems('wwky_sites', {
          filter: { wwkyid_pk: { _eq: sampleData.value.wwky_id } },
          fields: [
            'wwkyid_pk',
            'stream_name',
            'wwkybasin',
            'description',
            'latitude',
            'longitude'
          ]
        })
      );

      if (site && site.length > 0) {
        siteData.value = site[0];
      }
    } else {
      error.value = 'Biological assessment not found';
    }
  } catch (err) {
    console.error('Error fetching biological assessment:', err);
    error.value = 'Failed to load biological assessment data';
  } finally {
    loading.value = false;
  }
};

const formatDate = (date) => {
  if (!date) return 'Not recorded';
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
};

const formatTime = (time) => {
  if (!time) return 'Not recorded';
  return new Date(`2000-01-01T${time}`).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: 'numeric'
  });
};

const getPhotoLabel = (type: string) => {
  const labels = {
    upstream: 'Upstream Photo',
    downstream: 'Downstream Photo',
    other: 'Other Photo'
  };
  return labels[type] || 'Photo';
};

onMounted(async () => {
  await Promise.all([
    fetchSampleData(),
    fetchSamplePhotos()
  ]);
});
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <!-- Loading State -->
    <div v-if="loading" class="flex items-center justify-center h-64">
      <div class="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent align-[-0.125em] motion-reduce:animate-[spin_1.5s_linear_infinite]"></div>
      <span class="ml-2">Loading biological assessment...</span>
    </div>

    <!-- Error State -->
    <UAlert
      v-else-if="error"
      type="error"
      :title="error"
      icon="i-heroicons-exclamation-triangle"
    />

    <!-- Content -->
    <template v-else>
      <!-- Header -->
      <div class="flex justify-between items-start mb-6">
        <div>
          <h1 class="text-2xl font-bold mb-2">
            Biological Assessment
            <span class="text-gray-500 text-lg">(ID: {{ sampleData.id }})</span>
          </h1>
          <p class="text-gray-900">
            Site: {{ siteData?.stream_name || 'Unnamed Stream' }}
            (ID: {{ sampleData.wwky_id }})
          </p>
          <p class="text-gray-900">
            Assessed on {{ formatDate(sampleData.date) }} at {{ formatTime(sampleData.start_time) }}
          </p>
        </div>
        <NuxtLink :to="`/sites/${sampleData.wwky_id}`" class="inline-flex items-center px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500">
          <span class="mr-2 i-heroicons-arrow-left h-5 w-5"></span>
          Back to Site
        </NuxtLink>
      </div>

      <div class="space-y-6">
        <!-- Score Summary -->
        <UCard>
          <template #header>
            <h2 class="text-lg font-semibold">Biological Water Quality Score</h2>
          </template>
          <BiologicalScoreBreakdown :sample="sampleData" />
        </UCard>

        <!-- Participation Statistics -->
        <UCard>
          <template #header>
            <h2 class="text-lg font-semibold">Participation Statistics</h2>
          </template>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <p class="font-medium">Adult Participants</p>
              <p>{{ sampleData.participants_adults ?? 'Not recorded' }}</p>
            </div>
            <div>
              <p class="font-medium">Youth Participants</p>
              <p>{{ sampleData.participants_youth ?? 'Not recorded' }}</p>
            </div>
            <div>
              <p class="font-medium">Total Volunteer Minutes</p>
              <p>{{ sampleData.total_volunteer_minutes ?? 'Not recorded' }}</p>
            </div>
          </div>
        </UCard>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <!-- Stream Conditions -->
          <UCard>
            <template #header>
              <h2 class="text-lg font-semibold">Stream Conditions</h2>
            </template>
            <div class="space-y-4">
              <div>
                <p class="font-medium">Streamflow Conditions</p>
                <p>{{ weatherflowConditions[sampleData.weather_flow] || 'Not recorded' }}</p>
              </div>

              <div>
                <p class="font-medium mb-2">Habitat Zones Sampled</p>
                <div class="grid grid-cols-2 gap-2">
                  <div v-for="zone in habitatZones" :key="zone.label" class="flex items-center">
                    <UIcon
                      :name="zone.present ? 'i-heroicons-check-circle' : 'i-heroicons-x-circle'"
                      :class="zone.present ? 'text-green-500' : 'text-gray-400'"
                      class="mr-2"
                    />
                    {{ zone.label }}
                  </div>
                </div>
              </div>
            </div>
          </UCard>

          <!-- Macroinvertebrates Found -->
          <UCard>
            <template #header>
              <div class="flex justify-between items-center">
                <h2 class="text-lg font-semibold">Macroinvertebrates Found</h2>
                <span class="text-sm text-gray-500">{{ totalOrganismsFound }} type(s)</span>
              </div>
            </template>
            <div class="space-y-4">
              <div v-for="group in foundMacroinvertebrates" :key="group.category">
                <h3 class="font-medium" :class="getBiologicalCategoryClass(group.category)">
                  {{ group.category }} ({{ group.points }} point{{ group.points > 1 ? 's' : '' }} each)
                </h3>
                <ul class="list-disc list-inside text-sm mt-1">
                  <li v-for="organism in group.organisms" :key="organism.field">
                    {{ organism.name }}
                  </li>
                </ul>
              </div>

              <div v-if="foundMacroinvertebrates.length === 0" class="text-gray-500">
                No macroinvertebrates were recorded for this assessment.
              </div>
            </div>
          </UCard>
        </div>

        <!-- Other Observations -->
        <UCard v-if="sampleData.other_observations">
          <template #header>
            <h2 class="text-lg font-semibold">Additional Observations</h2>
          </template>
          <p class="whitespace-pre-wrap">{{ sampleData.other_observations }}</p>
        </UCard>

        <!-- Photos -->
        <UCard v-if="!loadingPhotos && photos.length > 0">
          <template #header>
            <h2 class="text-lg font-semibold">Assessment Photos</h2>
          </template>
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div v-for="photo in photos" :key="photo.id" class="relative group">
              <a :href="photo.url" target="_blank" class="block">
                <img
                  :src="photo.url"
                  :alt="getPhotoLabel(photo.type)"
                  class="w-full h-48 object-cover rounded-lg hover:opacity-90 transition-opacity"
                />
                <div class="absolute bottom-0 left-0 right-0 bg-black bg-opacity-50 text-white p-2 rounded-b-lg">
                  {{ getPhotoLabel(photo.type) }}
                </div>
              </a>
            </div>
          </div>
        </UCard>
      </div>
    </template>
  </div>
</template>