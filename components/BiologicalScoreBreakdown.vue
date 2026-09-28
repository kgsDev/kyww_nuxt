<!-- Shows how a Biological Water Quality Score was calculated.
     Used by both the portal and public biological report pages. -->
<script setup lang="ts">
const props = defineProps<{
  sample: Record<string, any>;
  // Portal only: flag records whose saved score disagrees with the recorded organisms.
  showMismatchNote?: boolean;
}>();

const breakdown = computed(() => computeBiologicalBreakdown(props.sample));

// The saved value is what the form wrote; the breakdown is recomputed
// from the saved organism checkboxes. They should always agree.
const storedScore = computed(() => {
  const s = parseFloat(props.sample?.biological_water_quality_score);
  return isNaN(s) || s === 0 ? null : s;
});

const displayScore = computed(() => storedScore.value ?? breakdown.value.computed);

const scoreMismatch = computed(() =>
  storedScore.value !== null &&
  breakdown.value.computed !== null &&
  Math.abs(storedScore.value - breakdown.value.computed) >= 0.01
);

// Marker position on the 1.00–4.00 scale bar.
const markerLeft = computed(() => {
  const s = displayScore.value;
  if (s == null) return null;
  const clamped = Math.min(4, Math.max(1, s));
  return `${((clamped - 1) / 3) * 100}%`;
});

// Band widths on the 1–4 scale (each is a share of the 3-point range).
const bands = [
  { label: 'Poor', range: '1.00–1.75', width: '25%', cls: 'bg-red-200 text-red-800' },
  { label: 'Marginal', range: '1.76–2.50', width: '25%', cls: 'bg-orange-200 text-orange-800' },
  { label: 'Fair', range: '2.51–3.25', width: '25%', cls: 'bg-yellow-200 text-yellow-800' },
  { label: 'Good', range: '3.26–4.00', width: '25%', cls: 'bg-green-200 text-green-800' }
];

const fmt = (n: number | null) => (n == null ? '—' : n.toFixed(2));
</script>

<template>
  <div class="space-y-6">
    <!-- Headline score -->
    <div class="text-center">
      <span
        class="text-4xl font-bold px-3 py-1 rounded"
        :class="getBiologicalRatingClass(displayScore)"
      >
        {{ displayScore != null ? fmt(displayScore) : 'Not calculated' }}
      </span>
      <div class="text-xl font-semibold mt-3">
        {{ getBiologicalRating(displayScore) }}
      </div>
    </div>

    <!-- Scale bar -->
    <div v-if="markerLeft" class="px-1">
      <div class="relative">
        <div class="flex h-6 rounded overflow-hidden text-[11px] font-medium">
          <div
            v-for="band in bands"
            :key="band.label"
            class="flex items-center justify-center"
            :class="band.cls"
            :style="{ width: band.width }"
          >
            {{ band.label }}
          </div>
        </div>
        <div
          class="absolute -top-1 h-8 w-1 bg-gray-900 rounded"
          :style="{ left: markerLeft, transform: 'translateX(-50%)' }"
          :aria-label="`Score ${fmt(displayScore)}`"
        />
      </div>
      <div class="flex justify-between text-xs text-gray-500 mt-1">
        <span>1.00</span><span>1.75</span><span>2.50</span><span>3.25</span><span>4.00</span>
      </div>
    </div>

    <!-- How it was calculated -->
    <div>
      <h3 class="font-semibold text-gray-900 mb-2">How this score was calculated</h3>
      <p class="text-sm text-gray-600 mb-3">
        Each type of macroinvertebrate found earns points based on its sensitivity to pollution.
        The score is the average points per type found: total points &divide; number of types found.
      </p>

      <div class="overflow-x-auto">
        <table class="min-w-full text-sm border border-gray-200">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-3 py-2 text-left">Sensitivity group</th>
              <th class="px-3 py-2 text-center">Points each</th>
              <th class="px-3 py-2 text-center">Types found</th>
              <th class="px-3 py-2 text-center">Points</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-200">
            <tr v-for="row in breakdown.rows" :key="row.category" :class="row.count === 0 ? 'text-gray-400' : ''">
              <td class="px-3 py-2 align-top">
                <div class="font-medium" :class="row.count > 0 ? getBiologicalCategoryClass(row.category) : ''">
                  {{ row.category }}
                </div>
                <div v-if="row.count > 0" class="text-xs text-gray-600 mt-0.5">
                  {{ row.organisms.map(o => o.name).join(', ') }}
                </div>
                <div v-else class="text-xs mt-0.5">None found</div>
              </td>
              <td class="px-3 py-2 text-center align-top">{{ row.points }}</td>
              <td class="px-3 py-2 text-center align-top">{{ row.count }}</td>
              <td class="px-3 py-2 text-center align-top">
                <span v-if="row.count > 0">{{ row.count }} &times; {{ row.points }} = <strong>{{ row.subtotal }}</strong></span>
                <span v-else>0</span>
              </td>
            </tr>
          </tbody>
          <tfoot class="bg-gray-50 font-semibold">
            <tr>
              <td class="px-3 py-2">Total</td>
              <td class="px-3 py-2"></td>
              <td class="px-3 py-2 text-center">{{ breakdown.totalTypes }}</td>
              <td class="px-3 py-2 text-center">{{ breakdown.totalPoints }}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div v-if="breakdown.totalTypes > 0" class="mt-3 p-3 bg-blue-50 border border-blue-200 rounded text-sm text-gray-800 text-center">
        {{ breakdown.totalPoints }} points &divide; {{ breakdown.totalTypes }} types found =
        <strong>{{ fmt(breakdown.computed) }}</strong>
        &rarr; <strong>{{ getBiologicalRating(breakdown.computed) }}</strong>
      </div>
      <div v-else class="mt-3 text-sm text-gray-500 text-center">
        No macroinvertebrates were recorded, so no score could be calculated.
      </div>

      <p v-if="showMismatchNote && scoreMismatch" class="mt-2 text-xs text-amber-700">
        Note: the saved score ({{ fmt(storedScore) }}) differs from the value recalculated from the
        organisms recorded ({{ fmt(breakdown.computed) }}). Re-saving the assessment will update it.
      </p>
    </div>
  </div>
</template>
