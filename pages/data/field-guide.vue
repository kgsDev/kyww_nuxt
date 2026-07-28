<script setup lang="ts">
// pages/data/field-guide.vue  ->  public route /data/field-guide
// Renders the download field guide from markdown (single source of truth).

import guideMd from '~/assets/docs/data-download-field-guide.md?raw';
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
      <span class="mr-1">&larr;</span> Back to sites
    </NuxtLink>

    <article class="prose max-w-none" v-html="guideHtml"></article>
  </div>
</template>