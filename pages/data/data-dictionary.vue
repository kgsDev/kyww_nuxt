<script setup lang="ts">
// pages/data/data-dictionary.vue  ->  public route /data/data-dictionary
// Renders the download data dictionary from markdown (single source of truth).

import guideMd from '~/assets/docs/data-download-data-dictionary.md?raw';
import { micromark } from 'micromark';
import { gfm, gfmHtml } from 'micromark-extension-gfm';

const guideHtml = micromark(guideMd, {
  extensions: [gfm()],
  htmlExtensions: [gfmHtml()],
});

useHead({ title: 'Data Dictionary' });
</script>

<template>
  <div class="max-w-4xl mx-auto px-4 py-8">
    <NuxtLink to="/sites"
              class="inline-flex items-center text-sm text-blue-600 hover:underline mb-4">
      <span class="mr-1">&larr;</span> Back to KYWW Sampling Data
    </NuxtLink>

    <article class="prose max-w-none" v-html="guideHtml"></article>
  </div>
</template>