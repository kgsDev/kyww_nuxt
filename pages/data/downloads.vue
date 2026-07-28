<script setup lang="ts">
// pages/data/downloads.vue  ->  public route /data/downloads
// Public data downloads + data dictionary on one page.
//
// The data dictionary lives as markdown in assets/ and is rendered with micromark
// (already a dependency). Keeping it as .md means edits happen in one place.

// Vite raw import: pulls the markdown file in as a plain string.
import guideMd from '~/assets/docs/data-download-data-dictionary.md?raw';
import { micromark } from 'micromark';
import { gfm, gfmHtml } from 'micromark-extension-gfm';

const guideHtml = micromark(guideMd, {
  extensions: [gfm()],          // enables GitHub-flavored tables
  htmlExtensions: [gfmHtml()],
});

const publicButtons = [
  { label: 'Stream chemistry', endpoint: '/api/export/public-samples', filename: 'wwky_stream',     type: 'stream' },
  { label: 'Biological',       endpoint: '/api/export/public-samples', filename: 'wwky_biological', type: 'biological' },
  { label: 'Habitat',          endpoint: '/api/export/public-samples', filename: 'wwky_habitat',    type: 'habitat' },
];

useHead({ title: 'Data Downloads' });
</script>

<template>
  <div class="max-w-4xl mx-auto px-4 py-8 space-y-8">
    <div>
      <h1 class="text-2xl font-bold mb-2">Water Quality Data Downloads</h1>
      <p class="text-gray-600">
        Choose a date range, then download the dataset you need as a CSV. See the
        data dictionary below for a description of every column.
      </p>
    </div>

    <DataExportPanel title="Download data" :buttons="publicButtons" />

    <!-- Rendered data dictionary. `prose` styles the tables/headings via
         @tailwindcss/typography. -->
    <article class="prose max-w-none" v-html="guideHtml"></article>
  </div>
</template>