// Single source of truth for the Biological Water Quality Score.
// Must stay in lockstep with the habitatScore computed in
// pages/portal/biological/index.vue (the value that is actually saved).
//
// Score = sum(points of each organism type found) / (number of types found)
// → weighted average, 1.00–4.00.

export type BioCategory = 'Highly Sensitive' | 'Sensitive' | 'Moderately Tolerant' | 'Tolerant';

export interface Macroinvertebrate {
  field: string;
  name: string;
  points: 1 | 2 | 3 | 4;
  category: BioCategory;
}

export const BIO_CATEGORY_ORDER: BioCategory[] = [
  'Highly Sensitive',
  'Sensitive',
  'Moderately Tolerant',
  'Tolerant'
];

export const BIO_CATEGORY_POINTS: Record<BioCategory, 1 | 2 | 3 | 4> = {
  'Highly Sensitive': 4,
  'Sensitive': 3,
  'Moderately Tolerant': 2,
  'Tolerant': 1
};

export const MACROINVERTEBRATES: Macroinvertebrate[] = [
  { field: 'macroinvertebrate_musslesnative', name: 'Mussels (Native)', points: 4, category: 'Highly Sensitive' },
  { field: 'macroinvertebrate_stoneflies', name: 'Stoneflies', points: 4, category: 'Highly Sensitive' },
  { field: 'macroinvertebrate_caddisfliescasebuilding', name: 'Caddisflies (Case-building)', points: 4, category: 'Highly Sensitive' },
  { field: 'macroinvertebrate_mayflies', name: 'Mayflies', points: 4, category: 'Highly Sensitive' },
  { field: 'macroinvertebrate_waterpennies', name: 'Water Pennies', points: 4, category: 'Highly Sensitive' },
  { field: 'macroinvertebrate_watersnipe', name: 'Water Snipe', points: 4, category: 'Highly Sensitive' },

  { field: 'macroinvertebrate_caddisfliesnetspinning', name: 'Caddisflies (Net-spinning)', points: 3, category: 'Sensitive' },
  { field: 'macroinvertebrate_rifflebeetles', name: 'Riffle Beetles', points: 3, category: 'Sensitive' },
  { field: 'macroinvertebrate_operculatesnails', name: 'Operculate Snails', points: 3, category: 'Sensitive' },
  { field: 'macroinvertebrate_blackflylarvae', name: 'Black Fly Larvae', points: 3, category: 'Sensitive' },
  { field: 'macroinvertebrate_craneflylarvae', name: 'Crane Fly Larvae', points: 3, category: 'Sensitive' },

  { field: 'macroinvertebrate_hellgrammites', name: 'Hellgrammites', points: 2, category: 'Moderately Tolerant' },
  { field: 'macroinvertebrate_clamsmusselsnonnative', name: 'Clams and Mussels (Asian)', points: 2, category: 'Moderately Tolerant' },
  { field: 'macroinvertebrate_crayfish', name: 'Crayfish', points: 2, category: 'Moderately Tolerant' },
  { field: 'macroinvertebrate_dragonflies', name: 'Dragonflies', points: 2, category: 'Moderately Tolerant' },
  { field: 'macroinvertebrate_flatworms', name: 'Flatworms / Planaria', points: 2, category: 'Moderately Tolerant' },
  { field: 'macroinvertebrate_midges', name: 'Midges / Chironomids', points: 2, category: 'Moderately Tolerant' },

  { field: 'macroinvertebrate_alderflies', name: 'Alderflies', points: 1, category: 'Tolerant' },
  { field: 'macroinvertebrate_scuds', name: 'Scuds / Amphipods', points: 1, category: 'Tolerant' },
  { field: 'macroinvertebrate_nonoperculatesnails', name: 'Non-operculate Snails', points: 1, category: 'Tolerant' },
  { field: 'macroinvertebrate_sowbugs', name: 'Sow Bugs', points: 1, category: 'Tolerant' },
  { field: 'macroinvertebrate_leeches', name: 'Leeches', points: 1, category: 'Tolerant' },
  { field: 'macroinvertebrate_damselflies', name: 'Damselflies', points: 1, category: 'Tolerant' },
  { field: 'macroinvertebrate_aquaticworms', name: 'Aquatic Worms', points: 1, category: 'Tolerant' },
  { field: 'macroinvertebrate_otheraquaticbeetles', name: 'Other Aquatic Beetles', points: 1, category: 'Tolerant' }
];

export const MACROINVERTEBRATE_FIELDS = MACROINVERTEBRATES.map(m => m.field);

export interface BioCategoryRow {
  category: BioCategory;
  points: number;
  organisms: Macroinvertebrate[];
  count: number;
  subtotal: number;
}

export interface BioScoreBreakdown {
  rows: BioCategoryRow[];      // all four categories, in order (count may be 0)
  totalTypes: number;          // denominator
  totalPoints: number;         // numerator
  computed: number | null;     // totalPoints / totalTypes, 2 decimals; null if nothing found
}

export function computeBiologicalBreakdown(sample: Record<string, any> | null | undefined): BioScoreBreakdown {
  const rows: BioCategoryRow[] = BIO_CATEGORY_ORDER.map(category => {
    const organisms = MACROINVERTEBRATES.filter(m => m.category === category && !!sample?.[m.field]);
    const points = BIO_CATEGORY_POINTS[category];
    return { category, points, organisms, count: organisms.length, subtotal: organisms.length * points };
  });

  const totalTypes = rows.reduce((a, r) => a + r.count, 0);
  const totalPoints = rows.reduce((a, r) => a + r.subtotal, 0);
  const computed = totalTypes > 0 ? Math.round((totalPoints / totalTypes) * 100) / 100 : null;

  return { rows, totalTypes, totalPoints, computed };
}

// Bands: Poor 1.00–1.75, Marginal 1.76–2.50, Fair 2.51–3.25, Good 3.26–4.00
export function getBiologicalRating(score: number | string | null | undefined): string {
  const s = parseFloat(String(score));
  if (isNaN(s) || s === 0) return 'Not calculated';
  if (s >= 3.26) return 'Good';
  if (s >= 2.51) return 'Fair';
  if (s >= 1.76) return 'Marginal';
  return 'Poor';
}

// Full literal class strings (Tailwind JIT).
export function getBiologicalRatingClass(score: number | string | null | undefined): string {
  const s = parseFloat(String(score));
  if (isNaN(s) || s === 0) return 'text-gray-500';
  if (s >= 3.26) return 'text-green-600 bg-green-100';
  if (s >= 2.51) return 'text-yellow-600 bg-yellow-100';
  if (s >= 1.76) return 'text-orange-600 bg-orange-100';
  return 'text-red-600 bg-red-100';
}

export function getBiologicalCategoryClass(category: string): string {
  return ({
    'Highly Sensitive': 'text-green-700',
    'Sensitive': 'text-lime-700',
    'Moderately Tolerant': 'text-orange-700',
    'Tolerant': 'text-red-700'
  } as Record<string, string>)[category] || 'text-gray-700';
}

// Text-color-only variant for table cells and inline labels.
export function getBiologicalRatingTextClass(score: number | string | null | undefined): string {
  const s = parseFloat(String(score));
  if (isNaN(s) || s === 0) return 'text-gray-500';
  if (s >= 3.26) return 'text-green-600';
  if (s >= 2.51) return 'text-yellow-600';
  if (s >= 1.76) return 'text-orange-600';
  return 'text-red-600';
}
