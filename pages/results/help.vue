<script setup lang="ts">
// Public help page for /results: what the results show and how to read them.
// Plain-language version of README-results-map.md. Keep the numbers here in step with
// db/kyww_results_scoring.sql and utils/resultsGrades.ts if the scoring ever changes.
import { GRADE_CLASSES } from '~/utils/resultsMapConfig';

definePageMeta({ layout: 'info' });
useHead({ title: 'Understanding the Results | Kentucky Watershed Watch' });

const toc = [
  { id: 'what', label: 'What this page shows' },
  { id: 'use', label: 'Using the results page' },
  { id: 'scores', label: 'How scores are calculated' },
  { id: 'grades', label: 'What the grades mean' },
  { id: 'notable', label: 'Notable results' },
  { id: 'participation', label: 'Volunteer participation' },
  { id: 'keep-in-mind', label: 'Things to keep in mind' },
  { id: 'privacy', label: 'Privacy' },
];

const params = [
  {
    name: 'pH', weight: '8%', unit: 'standard units (SU)',
    what: 'How acidic or alkaline the water is. Most Kentucky streams are between 7 and 8.',
    best: 'Best between 7 and 8. Scores drop as water becomes more acidic (below 6.5) or more alkaline (above 8.5).',
  },
  {
    name: 'Dissolved oxygen (DO)', weight: '22%', unit: 'milligrams per liter (mg/L)',
    what: 'The oxygen fish and aquatic insects breathe. It drops in warm, slow or polluted water.',
    best: 'Higher is better. 6 mg/L or more earns an A; below 4 mg/L can stress aquatic life.',
  },
  {
    name: 'Conductivity', weight: '36%', unit: 'microsiemens per centimeter (µS/cm)',
    what: 'How well water carries electricity, a sign of dissolved salts and minerals. High values can point to runoff, mining, wastewater or road salt.',
    best: 'Lower is better. Streams in the Bluegrass region are naturally higher in minerals, so they are graded on a gentler scale.',
  },
  {
    name: 'E. coli', weight: '34%', unit: 'colonies per 100 mL (MPN or CFU)',
    what: 'Bacteria that indicate contamination from human or animal waste, and a health concern for swimming and wading.',
    best: 'Lower is better. Below 130 earns an A; above 240 exceeds the instant swimming standard.',
  },
];

const ranges = [
  { name: 'pH', rows: [['A', '6.5 – 8.5'], ['B', '6.25 – 6.5 or 8.5 – 8.75'], ['C', '6.0 – 6.25 or 8.75 – 9.0'], ['D', '5.0 – 6.0 or 9.0 – 10.0'], ['F', 'below 5.0 or above 10.0']] },
  { name: 'Dissolved oxygen (mg/L)', rows: [['A', '6 or more'], ['B', '5 – 6'], ['C', '4 – 5'], ['D', '3 – 4'], ['F', 'below 3']] },
  { name: 'Conductivity, Bluegrass (µS/cm)', rows: [['A', 'up to 300'], ['B', '300 – 500'], ['C', '500 – 650'], ['D', '650 – 800'], ['F', 'above 800']] },
  { name: 'Conductivity, elsewhere (µS/cm)', rows: [['A', 'up to 100'], ['B', '100 – 300'], ['C', '300 – 500'], ['D', '500 – 800'], ['F', 'above 800']] },
  { name: 'E. coli (per 100 mL)', rows: [['A', 'up to 130'], ['B', '130 – 240'], ['C', '240 – 700'], ['D', '700 – 2,400'], ['F', 'above 2,400']] },
];

const gradeMeaning: Record<string, string> = {
  A: 'Excellent – little or no sign of impact.',
  B: 'Good – minor impacts.',
  C: 'Fair – noticeable impacts worth watching.',
  D: 'Poor – clear impacts on water quality.',
  F: 'Very poor – serious impacts that merit follow-up.',
};
const colorOf = (cls: string) => GRADE_CLASSES.find(g => g.cls === cls)?.color;
</script>

<template>
  <div class="max-w-4xl mx-auto px-4 lg:px-8 py-8 text-gray-800">
    <NuxtLink to="/results" class="text-sm text-blue-700 hover:underline">← Back to the results</NuxtLink>
    <h1 class="mt-2 text-3xl font-bold text-gray-900">Understanding the Water Quality Results</h1>
    <p class="mt-3 text-lg text-gray-600">
      Kentucky Watershed Watch volunteers test streams across the state. This guide explains what the results
      page shows, how the grades are worked out, and how to read them.
    </p>

    <nav class="mt-6 rounded-lg border border-gray-200 bg-gray-50 p-4" aria-label="On this page">
      <p class="text-xs font-semibold uppercase text-gray-500">On this page</p>
      <ul class="mt-2 grid gap-1 sm:grid-cols-2 text-sm">
        <li v-for="t in toc" :key="t.id"><a :href="`#${t.id}`" class="text-blue-700 hover:underline">{{ t.label }}</a></li>
      </ul>
    </nav>

    <!-- What -->
    <section id="what" class="mt-10 scroll-mt-20">
      <h2 class="text-2xl font-semibold text-gray-900">What this page shows</h2>
      <p class="mt-3">
        Each time volunteers visit a stream, they usually measure four things: <strong>pH</strong>, <strong>dissolved oxygen</strong>,
        <strong>conductivity</strong> and <strong><i>E. coli</i></strong> bacteria. The results page turns those measurements
        into easy-to-read grades from <strong>A</strong> to <strong>F</strong>, and combines them into an overall
        <strong>Water Quality Index (WQI)</strong>.
      </p>
      <p class="mt-3">You can see the grades:</p>
      <ul class="mt-2 list-disc pl-6 space-y-1">
        <li><strong>By site</strong> – each sampling location is a circle on the map. Bigger circles mean more visits.</li>
        <li><strong>By watershed</strong> – small watersheds (called HUC-12s, typically 15–60 square miles) are shaded by the grade of all the sites inside them.</li>
        <li><strong>By river basin and county</strong> – in the tables and charts.</li>
      </ul>
    </section>

    <!-- How to use -->
    <section id="use" class="mt-10 scroll-mt-20">
      <h2 class="text-2xl font-semibold text-gray-900">Using the results page</h2>
      <ol class="mt-3 list-decimal pl-6 space-y-3">
        <li>
          <strong>Pick a time period.</strong> Choose one year, a range of years, or exact dates.
          You can also pick months, for example only summer (June–August), when stream flows are low and bacteria are often highest.
        </li>
        <li>
          <strong>Pick what the map shows.</strong> Choose WQI or one of the four measurements, and whether to show
          sites, watersheds or both. Click any circle or watershed to see its scores.
        </li>
        <li>
          <strong>Explore the tabs below the map:</strong>
          <ul class="mt-1 list-disc pl-6 space-y-1">
            <li><em>Site summaries</em> – every site's average results and grades. Sort by WQI to see the best and worst sites.</li>
            <li><em>Site event results</em> – every individual visit, with readings that stand out highlighted (see below).</li>
            <li><em>Participation</em> – volunteers, visits, hours and miles.</li>
            <li><em>Grades by area</em> – every watershed, river basin and county.</li>
            <li><em>Charts</em> – every reading plotted on its scoring curve, and how many sites earned each grade.</li>
          </ul>
          Click a column heading to sort a table, and use the boxes under the headings to filter it (for example by county).
          Click a site number to find it on the map; its pop-up links to the full site report.
          <em>Download CSV</em> saves the rows you are looking at in a file that opens in Excel.
        </li>
        <li>
          <strong>Save or print a report.</strong> <em>Create PDF report</em> builds a printable summary with maps,
          charts and tables. In the print window, choose <em>Save as PDF</em>.
        </li>
      </ol>
      <p class="mt-3 text-sm text-gray-600">
        The page address updates as you change settings, so you can bookmark or share exactly what you are looking at.
      </p>
    </section>

    <!-- Scores -->
    <section id="scores" class="mt-10 scroll-mt-20">
      <h2 class="text-2xl font-semibold text-gray-900">How scores are calculated</h2>

      <h3 class="mt-4 text-lg font-semibold">Step 1 – Each measurement gets a score from 0 to 100</h3>
      <p class="mt-2">
        Every reading is converted to a <strong>quality index</strong> from 0 (very poor) to 100 (excellent), using a scoring
        curve for that measurement. The <em>Charts</em> tab shows these curves with every reading plotted on them.
      </p>
      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <div v-for="p in params" :key="p.name" class="rounded-lg border border-gray-200 p-4">
          <div class="flex items-baseline justify-between gap-2">
            <h4 class="font-semibold text-gray-900">{{ p.name }}</h4>
            <span class="text-xs text-gray-500">{{ p.unit }}</span>
          </div>
          <p class="mt-1 text-sm">{{ p.what }}</p>
          <p class="mt-1 text-sm text-gray-600">{{ p.best }}</p>
        </div>
      </div>

      <h3 class="mt-6 text-lg font-semibold">Step 2 – The four scores are combined into the WQI</h3>
      <p class="mt-2">The Water Quality Index weights each measurement by how much it tells us about stream health:</p>
      <div class="mt-3 flex flex-wrap gap-2">
        <span v-for="p in params" :key="p.name" class="rounded-full bg-blue-50 px-3 py-1 text-sm text-blue-900">
          {{ p.name.replace(' (DO)', '') }} <strong>{{ p.weight }}</strong>
        </span>
      </div>
      <p class="mt-3 text-sm text-gray-600">
        A visit gets a WQI when at least three of the four were measured; the missing one is left out and the others count proportionally more.
      </p>

      <h3 class="mt-6 text-lg font-semibold">Step 3 – Sites and areas are averaged</h3>
      <p class="mt-2">
        A site's score is the average of its visits in the time period you chose. A watershed, river basin or county
        score is the average of every visit at the sites inside it. Each site is placed in its watershed, county and
        ecological region by its map location.
      </p>
    </section>

    <!-- Grades -->
    <section id="grades" class="mt-10 scroll-mt-20">
      <h2 class="text-2xl font-semibold text-gray-900">What the grades mean</h2>
      <div class="mt-4 overflow-x-auto">
        <table class="min-w-full text-sm">
          <thead class="bg-gray-50 text-left text-xs text-gray-600">
            <tr><th class="px-3 py-2">Grade</th><th class="px-3 py-2">Score</th><th class="px-3 py-2">What it suggests</th></tr>
          </thead>
          <tbody>
            <tr v-for="g in GRADE_CLASSES" :key="g.cls" class="border-t border-gray-100">
              <td class="px-3 py-2"><span class="inline-block w-8 rounded text-center font-bold" :style="{ backgroundColor: g.color }">{{ g.cls }}</span></td>
              <td class="px-3 py-2 whitespace-nowrap">{{ g.label.replace(/^[A-F] /, '').replace(/[()]/g, '') }}</td>
              <td class="px-3 py-2">{{ gradeMeaning[g.cls] }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-sm text-gray-600">
        Tables also show plus and minus grades (for example B+ or C−) for finer detail.
      </p>

      <details class="mt-4 rounded-lg border border-gray-200 p-4">
        <summary class="cursor-pointer font-semibold text-gray-900">What readings earn each grade?</summary>
        <div class="mt-3 grid gap-4 sm:grid-cols-2">
          <div v-for="r in ranges" :key="r.name">
            <h4 class="text-sm font-semibold">{{ r.name }}</h4>
            <table class="mt-1 text-sm">
              <tbody>
                <tr v-for="[cls, txt] in r.rows" :key="cls">
                  <td class="pr-3 py-0.5"><span class="inline-block w-6 rounded text-center text-xs font-bold" :style="{ backgroundColor: colorOf(cls) }">{{ cls }}</span></td>
                  <td class="py-0.5">{{ txt }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <p class="mt-3 text-xs text-gray-500">
          Within each range the score changes gradually, so a reading near the edge of a range scores close to the next grade.
        </p>
      </details>
    </section>

    <!-- Notable -->
    <section id="notable" class="mt-10 scroll-mt-20">
      <h2 class="text-2xl font-semibold text-gray-900">Notable results</h2>
      <p class="mt-3">
        Averages can hide a single bad day. In the <em>Site event results</em> tab, individual readings that may point to a
        problem worth looking into are highlighted, and <em>Notable results only</em> shows just those visits:
      </p>
      <ul class="mt-2 list-disc pl-6 space-y-1">
        <li><strong>pH</strong> of 6 or lower, or 9 or higher</li>
        <li><strong>Dissolved oxygen</strong> of 4 mg/L or lower (shown with how often it happened at that site)</li>
        <li><strong>Conductivity</strong> of 1,000 µS/cm or higher</li>
        <li><strong><i>E. coli</i></strong> of 5,000 or higher</li>
      </ul>
    </section>

    <!-- Participation -->
    <section id="participation" class="mt-10 scroll-mt-20">
      <h2 class="text-2xl font-semibold text-gray-900">Volunteer participation</h2>
      <p class="mt-3">
        The participation figures count all three kinds of monitoring – water chemistry, biological (stream insects) and
        habitat surveys – for the period you chose: how many different volunteers took part, how many sites and visits
        there were, and the hours volunteered and miles driven. Thank you to everyone who contributes!
      </p>
    </section>

    <!-- Caveats -->
    <section id="keep-in-mind" class="mt-10 scroll-mt-20">
      <h2 class="text-2xl font-semibold text-gray-900">Things to keep in mind</h2>
      <ul class="mt-3 list-disc pl-6 space-y-2">
        <li>
          <strong>These are volunteer screening results.</strong> They help spot trends and problem areas, but they are not
          official regulatory assessments. For official water quality information, see the Kentucky Division of Water.
        </li>
        <li>
          <strong>Few visits mean less certainty.</strong> A site sampled once may simply have been visited on an unusual day,
          such as just after a storm. Check the number of visits alongside each grade.
        </li>
        <li>
          <strong>Weather matters.</strong> Rain washes bacteria and sediment into streams; hot, dry spells lower oxygen.
          Comparing the same months across years gives the fairest picture.
        </li>
        <li>
          <strong>Results update automatically.</strong> New and corrected data appear on the page shortly after they are
          entered, so numbers for a recent period can change.
        </li>
      </ul>
    </section>

    <!-- Privacy -->
    <section id="privacy" class="mt-10 scroll-mt-20">
      <h2 class="text-2xl font-semibold text-gray-900">Privacy</h2>
      <p class="mt-3">
        The results page shows sites, dates and measurements only. Volunteer names and contact details are never shown;
        participation is reported as totals.
      </p>
    </section>

    <div class="mt-12 border-t border-gray-200 pt-6">
      <NuxtLink to="/results" class="inline-block rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
        Go to the results
      </NuxtLink>
    </div>
  </div>
</template>
