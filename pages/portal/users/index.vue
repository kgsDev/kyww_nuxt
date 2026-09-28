<!-- Users Management Page -->
<script setup lang="ts">
  //users/index.vue - display and manage users in the Kentucky Watershed Watch portal
  import { ref, computed, onMounted, watch } from 'vue'
  import { readItems, readItem, updateItem, createItem, deleteItems, createItems, readUsers } from '@directus/sdk'
  import PolicyGuard from '../../components/PolicyGuard.vue'
  import VolunteerActivityReport from '~/components/portal/VolunteerActivityReport.vue';
  import SamplingIntentSummary from '~/components/portal/SamplingIntentSummary.vue'
  import UserSamplingIntent from '~/components/portal/UserSamplingIntent.vue'
  import ConnectionsDashboard from '~/components/portal/ConnectionsDashboard.vue'
  import TrainingHistoryPanel from '~/components/portal/TrainingHistoryPanel.vue';
  import EquipmentHistoryPanel from '~/components/portal/EquipmentHistoryPanel.vue';

  const config = useRuntimeConfig()
  const loading = ref(true)
  const error = ref(null)
  const users = ref([])
  const showHubInfo = ref({})
  const currentYear = ref(new Date().getFullYear())
  const samplersWithPlans = ref(0)
  const actualSamplingData = ref([])
  const equipmentData = ref({}) // Map of userId -> equipment info
  const trainingHistoryData = ref({}) // Map of userId -> training history

  // Search and filter states
  const searchQuery = ref('')
  const selectedStatus = ref('all')
  const selectedHub = ref('all')
  const selectedBasin = ref('all')
  const selectedTraining = ref('all')
  const selectedRole = ref('all')
  const selectedSamplingActivity = ref('all')
  const selectedSamplingPlan = ref('all')
  const siteSearchQuery = ref('')
  const sortBy = ref('name')
  const sortDirection = ref('asc')

  const { user } = useDirectusAuth();
  const cfg = useRuntimeConfig().public;
  const isAdmin = computed(() =>
    user.value?.role === cfg.DEVADMIN_ROLE_ID || user.value?.role === cfg.WWKYADMIN_ROLE_ID
  );

  // Group definitions with icons and descriptions - MUST BE DEFINED FIRST
  const userGroups = {
    wwkyadmin: {
      title: 'WWKY Administrators',
      icon: 'i-heroicons-building-library',
      description: 'Manage all users and activities',
      policyId: config.public.WWKYADMIN_POLICY_ID
    },
    leader: {
      title: 'Basin Leaders',
      icon: 'i-heroicons-user-group',
      description: 'Manage basin-specific activities and users',
      policyId: config.public.LEADER_POLICY_ID
    },
    hubmanager: {
      title: 'Hub Managers',
      icon: 'material-symbols:hub-outline',
      description: 'Manage hub-specific activities and users',
      policyId: config.public.HUB_POLICY_ID
    },
    trainer: {
      title: 'Trainers',
      icon: 'i-heroicons-academic-cap',
      description: 'Can manage training sessions and invite new users',
      policyId: config.public.TRAINER_POLICY_ID
    },
    sampler: {
      title: 'Samplers',
      icon: 'i-heroicons-beaker',
      description: 'Collect and submit water samples',
      policyId: config.public.SAMPLER_POLICY_ID
    }
  }

  // NEW: Collapsible sections state - NOW userGroups is defined
  const collapsedSections = ref(Object.keys(userGroups).reduce((acc, key) => {
    acc[key] = true; // All sections collapsed by default
    return acc;
  }, {}));

  const toggleSection = (groupKey) => {
    collapsedSections.value[groupKey] = !collapsedSections.value[groupKey];
  };

  // NEW: Modal for user details
  const showUserModal = ref(false);
  const selectedUser = ref(null);

  const openUserModal = (user) => {
    selectedUser.value = user;
    showUserModal.value = true;
    fetchUserSampleReports(user.id);
  };

  const closeUserModal = () => {
    showUserModal.value = false;
    selectedUser.value = null;
  };

  // ---- Sample report links for the user detail modal ----------------------
  // Loaded per user when the modal opens (not for every user up front).
  // Mirrors useBadges' fetchUserSamples: lead samples (volunteer_id) plus
  // co-sampler participation via the *_directus_users join tables.
  const SAMPLE_REPORT_TYPES = [
    { key: 'stream',     label: 'Stream',     coll: 'base_samples',       join: 'base_samples_directus_users',       fk: 'base_samples_id',       path: '/portal/sample/',     badge: 'bg-orange-100 text-orange-800' },
    { key: 'biological', label: 'Biological', coll: 'biological_samples', join: 'biological_samples_directus_users', fk: 'biological_samples_id', path: '/portal/biological/', badge: 'bg-purple-100 text-purple-800' },
    { key: 'habitat',    label: 'Habitat',    coll: 'habitat_samples',    join: 'habitat_samples_directus_users',    fk: 'habitat_samples_id',    path: '/portal/habitat/',    badge: 'bg-pink-100 text-pink-800' },
  ];

  const userSampleReports = ref([]);        // [{ siteId, label, samples: [...] }]
  const loadingUserReports = ref(false);
  let userReportsRequest = 0;               // ignore stale responses if the admin switches users quickly

  const fetchUserSampleReports = async (userId) => {
    const requestId = ++userReportsRequest;
    userSampleReports.value = [];
    if (!userId) return;
    loadingUserReports.value = true;

    try {
      const results = await Promise.all(SAMPLE_REPORT_TYPES.flatMap(t => [
        useDirectus(readItems(t.coll, {
          filter: { volunteer_id: { _eq: userId } },
          fields: ['id', 'wwky_id', 'date'],
          limit: -1
        })),
        useDirectus(readItems(t.join, {
          filter: { directus_users_id: { _eq: userId } },
          fields: [`${t.fk}.id`, `${t.fk}.wwky_id`, `${t.fk}.date`],
          limit: -1
        }))
      ]));

      const seen = new Set();
      const samples = [];
      results.forEach((rows, idx) => {
        const type = SAMPLE_REPORT_TYPES[Math.floor(idx / 2)];
        const isJoin = idx % 2 === 1;
        for (const r of (rows || [])) {
          const smp = isJoin ? r[type.fk] : r;
          if (!smp || smp.id == null) continue;
          const key = `${type.key}:${smp.id}`;
          if (seen.has(key)) continue;       // lead + join for same sample → keep once (lead rows come first)
          seen.add(key);
          samples.push({
            key,
            id: smp.id,
            siteId: smp.wwky_id,
            date: smp.date,
            type,
            role: isJoin ? 'Co-sampler' : 'Lead'
          });
        }
      });

      // Site names: a single user's site list is small, so an _in filter is safe here.
      const siteIds = [...new Set(samples.map(x => x.siteId).filter(v => v != null))];
      const siteMap = new Map();
      if (siteIds.length > 0) {
        const siteRows = await useDirectus(readItems('wwky_sites', {
          filter: { wwkyid_pk: { _in: siteIds } },
          fields: ['wwkyid_pk', 'stream_name', 'description'],
          limit: -1
        }));
        (siteRows || []).forEach(site => siteMap.set(site.wwkyid_pk, site));
      }

      const bySite = new Map();
      for (const smp of samples) {
        if (!bySite.has(smp.siteId)) {
          const site = siteMap.get(smp.siteId);
          const name = site?.stream_name || site?.description || 'Unnamed site';
          bySite.set(smp.siteId, { siteId: smp.siteId, label: `${smp.siteId}: ${name}`, samples: [] });
        }
        bySite.get(smp.siteId).samples.push(smp);
      }

      const grouped = [...bySite.values()];
      grouped.forEach(g => g.samples.sort((a, b) => new Date(b.date) - new Date(a.date)));
      // Most recently sampled site first
      grouped.sort((a, b) => new Date(b.samples[0]?.date || 0) - new Date(a.samples[0]?.date || 0));

      if (requestId === userReportsRequest) userSampleReports.value = grouped;
    } catch (err) {
      console.error('Error fetching sample reports for user:', err);
    } finally {
      if (requestId === userReportsRequest) loadingUserReports.value = false;
    }
  };

  const formatReportDate = (date) => {
    if (!date) return 'No date';
    // Date-only strings parse as UTC; force noon so the day doesn't shift in US time zones.
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00`) : new Date(date);
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  // Table columns configuration - Compact design with stacked info
  const tableColumns = [
    { key: 'user', label: 'User Info', sortable: false },
    { key: 'location', label: 'Location', sortable: false },
    { key: 'training', label: 'Training', sortable: false },
    { key: 'activity', label: 'Activity', sortable: false },
    { key: 'actions', label: '' }
  ];

  // Sort field mapping for stacked columns
  const tableSortBy = ref('user');
  const tableSortDirection = ref('asc');

  const sortTable = (column) => {
    if (column === tableSortBy.value) {
      // Toggle direction if clicking the same column
      tableSortDirection.value = tableSortDirection.value === 'asc' ? 'desc' : 'asc';
    } else {
      // When clicking a new column, set default direction
      tableSortBy.value = column;
      
      // Default to descending for numeric columns (samples and sites)
      if (column === 'activity' || column === 'sites') {
        tableSortDirection.value = 'desc';
      } else {
        tableSortDirection.value = 'asc';
      }
    }
  };

  const getSortValueForTable = (user, field) => {
    switch (field) {
      case 'user':
        // Sort by last name, then first name
        return `${user.last_name?.toLowerCase() || 'zzz'}_${user.first_name?.toLowerCase() || ''}`;
      case 'location':
        return user.city?.toLowerCase() || '';
      case 'county':
        return user.sampler_data?.hub_id?.County?.toLowerCase() || 'zzz';
      case 'city':
        return user.city?.toLowerCase() || 'zzz';
      case 'basin':
        return user.sampler_data?.hub_id?.Basin?.toLowerCase() || 'zzz';
      case 'hub':
        return user.sampler_data?.hub_id?.Description?.toLowerCase() || 'zzz';
      case 'sites':
        return getUserUniqueSites(user.id).length;
      case 'activity':
        return getUserSamplingCount(user.id);
      default:
        return '';
    }
  };

  // Get unique hubs for filter dropdown
  const uniqueHubs = computed(() => {
    const hubs = new Set(users.value.map(user => user.sampler_data?.hub_id?.Description).filter(Boolean))
    return ['all', ...Array.from(hubs)]
  })

  // Get unique basins for filter dropdown
  const uniqueBasins = computed(() => {
    const basins = new Set(users.value.map(user => user.sampler_data?.hub_id?.Basin).filter(Boolean))
    return ['all', ...Array.from(basins).sort()]
  })

  const samplingActivityOptions = [
    { value: 'all', label: 'All Users (regardless of activity)' },
    { value: 'active_samplers', label: 'Active Samplers (Has Samples)' },
    { value: 'inactive_samplers', label: 'No Samples Yet' },
    { value: 'high_activity', label: 'High Activity (5+ Samples)' },
    { value: 'multiple_sites', label: 'Multiple Sites (2+ Sites)' }
  ]

  const samplingPlanOptions = computed(() => [
    { value: 'all', label: 'All Users (regardless of sampling plan)' },
    { value: 'has_plan', label: `Has ${currentYear.value} Sampling Plan` },
    { value: 'no_plan', label: `Does Not Have ${currentYear.value} Sampling Plan` }
  ])

  // Training options
  const trainingOptions = [
    { value: 'all', label: 'All Users (regardless of training)' },
    { value: 'field_chemistry', label: 'Field Chemistry' },
    { value: 'r_card', label: 'R-Card' },
    { value: 'habitat', label: 'Habitat' },
    { value: 'biological', label: 'Biological' }
  ]

  // Role options based on userGroups
  const roleOptions = computed(() => [
    { value: 'all', label: 'All Roles' },
    ...Object.entries(userGroups).map(([key, group]) => ({
      value: key,
      label: group.title
    }))
  ])

  // Sorting functions
  const getSortValue = (user, field) => {
    switch (field) {
      case 'name':
        return formatName(user).toLowerCase()
      case 'email':
        return user.email?.toLowerCase() || ''
      case 'hub':
        return user.sampler_data?.hub_id?.Description?.toLowerCase() || ''
      case 'status':
        return user.status || ''
      case 'city':
        return user.city?.toLowerCase() || ''
      case 'sites':
        return getUserUniqueSites(user.id).length
      case 'samples':
        return getUserSamplingCount(user.id)
      default:
        return ''
    }
  }

  // Filter and sort users
  const filteredAndSortedUsers = computed(() => {
    return users.value.filter(user => {
      const matchesSearch = searchQuery.value === '' ||
        formatName(user).toLowerCase().includes(searchQuery.value.toLowerCase()) ||
        user.email?.toLowerCase().includes(searchQuery.value.toLowerCase())
      
      const matchesStatus = selectedStatus.value === 'all' || user.status === selectedStatus.value
      
      const matchesHub = selectedHub.value === 'all' || 
        user.sampler_data?.hub_id?.Description === selectedHub.value
      
      const matchesBasin = selectedBasin.value === 'all' || 
        user.sampler_data?.hub_id?.Basin === selectedBasin.value
      
      const matchesTraining = selectedTraining.value === 'all' || 
        user.sampler_data?.[`training_${selectedTraining.value}`]

      const matchesRole = selectedRole.value === 'all' || 
        user.policies?.some(p => p.policy?.id === userGroups[selectedRole.value]?.policyId)

      // Sampling activity filter
      const userSampleCount = getUserSamplingCount(user.id)
      const userSiteCount = getUserUniqueSites(user.id).length
      
      let matchesSamplingActivity = true
      switch (selectedSamplingActivity.value) {
        case 'active_samplers':
          matchesSamplingActivity = userSampleCount > 0
          break
        case 'inactive_samplers':
          matchesSamplingActivity = userSampleCount === 0
          break
        case 'high_activity':
          matchesSamplingActivity = userSampleCount >= 5
          break
        case 'multiple_sites':
          matchesSamplingActivity = userSiteCount >= 2
          break
        case 'all':
        default:
          matchesSamplingActivity = true
      }

      let matchesSamplingPlan = true
      switch (selectedSamplingPlan.value) {
        case 'has_plan':
          matchesSamplingPlan = userIdsWithPlans.value.has(user.id)
          break
        case 'no_plan':
          matchesSamplingPlan = !userIdsWithPlans.value.has(user.id)
          break
      }

      const matchesSiteSearch = siteSearchQuery.value === '' || 
        getUserUniqueSites(user.id).some(site => 
          site.toLowerCase().includes(siteSearchQuery.value.toLowerCase())
        )
      
    return matchesSearch && matchesStatus && matchesHub && matchesBasin && matchesTraining && 
          matchesRole && matchesSamplingActivity && matchesSiteSearch && matchesSamplingPlan

    }).sort((a, b) => {
      const aValue = getSortValue(a, sortBy.value)
      const bValue = getSortValue(b, sortBy.value)
      
      // Handle numeric sorting for sites and samples
      if (sortBy.value === 'sites' || sortBy.value === 'samples') {
        return sortDirection.value === 'asc' ? aValue - bValue : bValue - aValue
      }
      
      return sortDirection.value === 'asc' 
        ? String(aValue).localeCompare(String(bValue))
        : String(bValue).localeCompare(String(aValue))
    })
  })

  const filterStats = computed(() => {
    const totalUsers = users.value.length
    const activeSamplers = users.value.filter(user => getUserSamplingCount(user.id) > 0).length
    const inactiveSamplers = totalUsers - activeSamplers
    const highActivitySamplers = users.value.filter(user => getUserSamplingCount(user.id) >= 5).length
    const multipleSiteSamplers = users.value.filter(user => getUserUniqueSites(user.id).length >= 2).length
    
    return {
      totalUsers,
      activeSamplers,
      inactiveSamplers,
      highActivitySamplers,
      multipleSiteSamplers
    }
  })

  // Get user IDs for sampling intent summary
  const filteredUserIds = computed(() => {
    return filteredAndSortedUsers.value.map(user => user.id);
  });

  const clearAllFilters = () => {
    searchQuery.value = ''
    selectedStatus.value = 'all'
    selectedHub.value = 'all'
    selectedBasin.value = 'all'
    selectedTraining.value = 'all'
    selectedRole.value = 'all'
    selectedSamplingActivity.value = 'all'
    selectedSamplingPlan.value = 'all'
    siteSearchQuery.value = ''
    sortBy.value = 'name'
    sortDirection.value = 'asc'
  }

  // Handle count update from the SamplingIntentSummary component
  const updateSamplersCount = (count) => {
    samplersWithPlans.value = count;
  };

  // Function to fetch samplers with plans count
  const userIdsWithPlans = ref(new Set())
  const fetchSamplersWithPlansCount = async () => {
    try {
      const response = await useDirectus(readItems('sampling_intent', {
        filter: { year: { _eq: currentYear.value } },
        fields: ['user_id'],
        limit: -1
      }));
      const uniqueUserIds = new Set(response.map(plan => plan.user_id));
      samplersWithPlans.value = uniqueUserIds.size;
      userIdsWithPlans.value = uniqueUserIds;  // <-- add this line
    } catch (err) {
      console.error('Error fetching samplers with plans count:', err);
      samplersWithPlans.value = 0;
      userIdsWithPlans.value = new Set();
    }
  };

  // Fetch actual sampling data for all time
  const fetchActualSamplingData = async () => {
    try {
      
      // Fetch all base samples with just the IDs
      const response = await useDirectus(readItems('base_samples', {
        fields: [
          'id',
          'date',
          'volunteer_id',
          'wwky_id'
        ],
        limit: -1
      }));      
     
      // If we have samples, fetch related data
      if (response && response.length > 0) {
        
        // Get unique volunteer IDs and site IDs
        const volunteerIds = [...new Set(response.map(s => s.volunteer_id).filter(Boolean))];
        const siteIds = [...new Set(response.map(s => s.wwky_id).filter(Boolean))];

        // Fetch volunteer details using readUsers (for core collection)
        let volunteers = {};
        if (volunteerIds.length > 0) {
          try {
            // Use readUsers instead of readItems for the core directus_users collection
            const volunteerResponse = await useDirectus(readUsers({
              filter: {
                id: { _in: volunteerIds }
              },
              fields: ['id', 'first_name', 'last_name'],
              limit: -1
            }));
            
            volunteers = volunteerResponse.reduce((acc, v) => {
              acc[v.id] = v;
              return acc;
            }, {});
          } catch (err) {
            console.error('Error fetching volunteer details:', err);
            // Continue without volunteer details - we'll just use IDs
          }
        }
        
        // Fetch site details
        let sites = {};
        if (siteIds.length > 0) {
          try {
            const siteResponse = await useDirectus(readItems('wwky_sites', {
              filter: {
                wwkyid_pk: { _in: siteIds }
              },
              fields: ['wwkyid_pk', 'description'],
              limit: -1
            }));
            
            sites = siteResponse.reduce((acc, s) => {
              acc[s.wwkyid_pk] = s;
              return acc;
            }, {});
            
          } catch (err) {
            console.error('Error fetching site details:', err);
            // Continue without site details
          }
        }
        
        // Enhance the samples with nested data
        actualSamplingData.value = response.map(sample => ({
          ...sample,
          volunteer_id: volunteers[sample.volunteer_id] || { id: sample.volunteer_id },
          wwky_id: sites[sample.wwky_id] || { wwkyid_pk: sample.wwky_id }
        }));
        
      } else {
        actualSamplingData.value = [];
        console.log('No samples found in database');
      }
    } catch (err) {
      console.error('Error fetching actual sampling data:', err);
      actualSamplingData.value = [];
    }
  };

  // Fetch equipment history for all users
  const fetchEquipmentData = async () => {
    try {
      const response = await useDirectus(readItems('equipment_history', {
        fields: ['user_id', 'kit_option', 'date_created'],
        sort: ['-date_created'],
        limit: -1
      }));
      
      // Get most recent equipment for each user
      const equipmentMap = {};
      response.forEach(item => {
        if (!equipmentMap[item.user_id]) {
          equipmentMap[item.user_id] = item;
        }
      });
      equipmentData.value = equipmentMap;
    } catch (err) {
      console.error('Error fetching equipment data:', err);
      equipmentData.value = {};
    }
  };

  // Fetch training history for all users
  const fetchTrainingHistoryData = async () => {
    try {
      const response = await useDirectus(readItems('training_history', {
        fields: ['user_id', 'training_date', 'training_field_chemistry', 'training_r_card', 'training_habitat', 'training_biological'],
        sort: ['-training_date'],
        limit: -1
      }));
      
      // Group by user and get latest training
      const trainingMap = {};
      response.forEach(item => {
        if (!trainingMap[item.user_id]) {
          trainingMap[item.user_id] = [];
        }
        trainingMap[item.user_id].push(item);
      });
      trainingHistoryData.value = trainingMap;
    } catch (err) {
      console.error('Error fetching training history:', err);
      trainingHistoryData.value = {};
    }
  };

  const getUserSamplingCount = (userId) => {
    return actualSamplingData.value.filter(sample => {
      const sampleVolunteerId = sample.volunteer_id?.id || sample.volunteer_id;
      return sampleVolunteerId === userId;
    }).length;
  };

  const getUserUniqueSites = (userId) => {
    const userSamples = actualSamplingData.value.filter(sample => {
      const sampleVolunteerId = sample.volunteer_id?.id || sample.volunteer_id;
      return sampleVolunteerId === userId;
    });
    
    const uniqueSites = new Set(
      userSamples
        .map(sample => {
          if (sample.wwky_id?.wwkyid_pk && sample.wwky_id?.description) {
            return `${sample.wwky_id.wwkyid_pk}: ${sample.wwky_id.description}`;
          }
          return sample.wwky_id?.wwkyid_pk || sample.wwky_id?.description || sample.wwky_id;
        })
        .filter(Boolean)
    );
    return Array.from(uniqueSites);
  };

  const getUserUniqueSiteIds = (userId) => {
    const userSamples = actualSamplingData.value.filter(sample => {
      const sampleVolunteerId = sample.volunteer_id?.id || sample.volunteer_id;
      return sampleVolunteerId === userId;
    });
    
    const uniqueSiteIds = new Set(
      userSamples
        .map(sample => sample.wwky_id?.wwkyid_pk)
        .filter(Boolean)
    );
    return Array.from(uniqueSiteIds);
  };

  // Get training status summary for table display
  const getTrainingStatusSummary = (user) => {
    const userId = user.id;
    const history = trainingHistoryData.value[userId];
    
    if (!history || history.length === 0) {
      return { status: 'None', lastDate: null, types: [] };
    }
    
    // Aggregate ALL training types from ALL history records
    const allTypes = new Set();
    let mostRecentDate = null;
    
    history.forEach(record => {
      if (record.training_field_chemistry) allTypes.add('FC');
      if (record.training_r_card) allTypes.add('R');
      if (record.training_habitat) allTypes.add('H');
      if (record.training_biological) allTypes.add('B');
      
      // Track most recent date
      const recordDate = new Date(record.training_date);
      if (!mostRecentDate || recordDate > mostRecentDate) {
        mostRecentDate = recordDate;
      }
    });
    
    const types = Array.from(allTypes);
    
    return {
      status: types.length > 0 ? types.join(', ') : 'None',
      lastDate: mostRecentDate,
      types: types
    };
  };

  // Get equipment kit option for table display
  const getEquipmentKitOption = (user) => {
    const userId = user.id;
    const equipment = equipmentData.value[userId];

    if (!equipment || !equipment.kit_option) {
      return 'N/A';
    }else {
      switch (equipment.kit_option.toLowerCase()) {
        case 'personal':
          return 'KYWW issued kit for individual use';
        case 'other':
          return 'Borrow (borrow from friend/other sampler)';
        case 'own':
          return 'Personal (personally bought/acquired not from KYWW)';
        case 'borrow':
          return 'Borrowed kit from Hub (either you already have it or plan to pick it up)';
        case 'none':
          return 'Non-sampler';
        default:
          return 'N/A';
      }
    } 
  };

  const exportToCSV = async () => {
    const months = [
      { name: 'January', abbr: 'Jan', key: 'jan' },
      { name: 'February', abbr: 'Feb', key: 'feb' },
      { name: 'March', abbr: 'Mar', key: 'mar' },
      { name: 'April', abbr: 'Apr', key: 'apr' },
      { name: 'May', abbr: 'May', key: 'may' },
      { name: 'June', abbr: 'Jun', key: 'jun' },
      { name: 'July', abbr: 'Jul', key: 'jul' },
      { name: 'August', abbr: 'Aug', key: 'aug' },
      { name: 'September', abbr: 'Sep', key: 'sep' },
      { name: 'October', abbr: 'Oct', key: 'oct' },
      { name: 'November', abbr: 'Nov', key: 'nov' },
      { name: 'December', abbr: 'Dec', key: 'dec' }
    ];
    
    const headers = [
      'First Name',
      'Last Name',
      'Email',
      'Phone',
      'Status',
      'Hub',
      'Roles',
      'Street',
      'City',
      'State',
      'ZIP',
      'Training Field Chemistry',
      'Training R-Card',
      'Training Habitat',
      'Training Biological',
      'Original Training Date',
      'Latest Training Date',
      'Actual Samples Collected',
      'Unique Sites Sampled',
      'Sites List'
    ];

    months.forEach(month => {
      headers.push(`${month.abbr} Sites (Planned)`);
      headers.push(`${month.abbr} R-Cards (Planned)`); // Changed from E.coli Cards
    });

    let samplingIntentData = [];
    try {
      const response = await useDirectus(readItems('sampling_intent', {
        filter: {
          year: { _eq: currentYear.value }
        },
        fields: ['*'],
        limit: -1
      }));
      samplingIntentData = response;
    } catch (err) {
      console.error('Error fetching sampling intent data for CSV:', err);
    }

    const intentByUserId = {};
    samplingIntentData.forEach(intent => {
      intentByUserId[intent.user_id] = intent;
    });

    const getUserRoles = (user) => {
      const userRoles = [];
      Object.entries(userGroups).forEach(([key, group]) => {
        if (user.policies?.some(p => p.policy?.id === group.policyId)) {
          userRoles.push(group.title);
        }
      });
      return userRoles.join(' | ');
    };

    const csvData = filteredAndSortedUsers.value.map(user => {
      const userData = [
        user.first_name,
        user.last_name,
        user.email,
        formatPhoneNumber(user.phone),
        user.status,
        user.sampler_data?.hub_id?.Description,
        getUserRoles(user),
        user.street,
        user.city,
        user.state,
        user.zip,
        user.sampler_data?.training_field_chemistry ? 'Yes' : 'No',
        user.sampler_data?.training_r_card ? 'Yes' : 'No',
        user.sampler_data?.training_habitat ? 'Yes' : 'No',
        user.sampler_data?.training_biological ? 'Yes' : 'No',
        formatDate(user.sampler_data?.original_training_date),
        formatDate(user.sampler_data?.latest_training_date),
        getUserSamplingCount(user.id),
        getUserUniqueSites(user.id).length,
        getUserUniqueSiteIds(user.id).join(' | ')
      ];

      const userIntent = intentByUserId[user.id] || null;
      
      months.forEach(month => {
        const key = month.key;
        userData.push(userIntent ? (userIntent[`${key}_sites`] || 0) : 0);
        // For R-cards: -1 = Yes, 0 or anything else = No
        const rCardValue = userIntent?.[`${key}_ecoli`];
        userData.push(rCardValue === -1 ? 'Yes' : 'No');
      });

      return userData;
    });

    const csvContent = [headers, ...csvData]
      .map(row => row.map(cell => `"${(cell !== undefined && cell !== null) ? cell : ''}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `users_export_${currentYear.value}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };


  const visibleGroups = ref(Object.keys(userGroups).reduce((acc, key) => {
    acc[key] = true;
    return acc;
  }, {}));

  // Year selection buttons
  const changeYear = (newYear) => {
    currentYear.value = newYear;
    selectedSamplingPlan.value = 'all';  // reset plan filter when year changes
    fetchSamplersWithPlansCount();
  };

  const fetchUsers = async () => {
    loading.value = true;
    error.value = null;
    
    try {
      const nuxtApp = useNuxtApp();
      const response = await nuxtApp.$directus.request(readItems('sampler_data', {
        fields: [
          '*',
          'user_id.*.*',
          'hub_id.*.*',
          'hub_id.Basin',
          'hub_id.County',
          'user_id.policies.*.*'
        ],
        limit: -1,
      }));

      const transformedUsers = response
        .filter(item => item.user_id)
        .map(item => ({
          ...item.user_id,
          id: item.user_id.id,
          policies: item.user_id.policies,
          sampler_data: {
            hub_id: item.hub_id,
            status: item.status,
            id: item.id,
            original_training_date: item.original_training_date,
            training_field_chemistry: item.training_field_chemistry,
            training_r_card: item.training_r_card,
            training_habitat: item.training_habitat,
            training_biological: item.training_biological,
            kit_option: item.kit_option
         }
        }));
      
      users.value = transformedUsers;
    } catch (err) {
      console.error('Error fetching users:', err);
      error.value = 'Failed to load users';
    } finally {
      loading.value = false;
    }
  };

  const getUsersByPolicy = (policyId) => {
    return computed(() => {
      return filteredAndSortedUsers.value
        .filter(user => user.policies?.some(p => p.policy?.id === policyId))
        .sort((a, b) => {
          const aValue = getSortValueForTable(a, tableSortBy.value);
          const bValue = getSortValueForTable(b, tableSortBy.value);
          
          // Handle numeric sorting for activity and sites
          if (tableSortBy.value === 'activity' || tableSortBy.value === 'sites') {
            return tableSortDirection.value === 'asc' ? aValue - bValue : bValue - aValue;
          }
          
          return tableSortDirection.value === 'asc' 
            ? String(aValue).localeCompare(String(bValue))
            : String(bValue).localeCompare(String(aValue));
        });
    });
  };

  const toggleGroupVisibility = (groupKey) => {
    visibleGroups.value[groupKey] = !visibleGroups.value[groupKey];
  };

  // Format functions
  const formatDate = (date) => {
    if (!date) return 'Never';
    return new Date(date).toLocaleDateString();
  };

  const formatName = (user) => {
    return `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Unnamed User';
  };

  const formatPhoneNumber = (phone: string | null) => {
    if (!phone) return 'Not specified';
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length !== 10) {
      return phone;
    }
    return `(${cleaned.slice(0,3)}) ${cleaned.slice(3,6)}-${cleaned.slice(6)}`;
  };

  const samplerCount = computed(() => {
    return users.value.filter(user => 
      user.policies?.some(p => p.policy?.id === config.public.SAMPLER_POLICY_ID)
    ).length;
  });

  const goToSamplingIntentDashboard = () => {
    navigateTo('/portal/SamplingIntentDashboard');
  };

  // Load data on mount
  onMounted(() => {
    fetchUsers();
    fetchSamplersWithPlansCount();
    fetchActualSamplingData();
    fetchEquipmentData();
    fetchTrainingHistoryData();
  });
</script>

<template>
  <PolicyGuard path="/portal/users">
    <div>
      <PortalPageHeader
        title="Kentucky Watershed Watch Users"
        :breadcrumbs="[
          { title: 'Portal', href: '/portal' },
          { title: 'Users', href: '/portal/users' }
        ]"
      />

      <div class="container mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <ULoadingBlock v-if="loading" class="h-64" />

        <UAlert
          v-else-if="error"
          type="error"
          :title="error"
          class="mb-4"
        />
       
        <template v-else>
          <!-- Filter Controls -->
          <UCard>
            <div class="space-y-4">
              <div class="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                <div class="flex flex-col sm:flex-row sm:items-center sm:gap-4">
                  <h3 class="text-lg font-semibold">Filters</h3>
                  <UBadge color="blue" variant="soft" size="sm">
                    {{ filteredAndSortedUsers.length }} of {{ users.length }} users
                  </UBadge>
                </div>
                
                <!-- Year selection -->
                <div class="flex flex-col sm:flex-row sm:items-center sm:gap-2">
                  <span class="text-sm text-gray-600">Current Year:</span>
                  <UButtonGroup size="sm">
                    <UButton
                      :color="currentYear === new Date().getFullYear() - 1 ? 'primary' : 'gray'"
                      @click="changeYear(new Date().getFullYear() - 1)"
                      size="sm"
                    >
                      {{ new Date().getFullYear() - 1 }}
                    </UButton>
                    <UButton
                      :color="currentYear === new Date().getFullYear() ? 'primary' : 'gray'"
                      @click="changeYear(new Date().getFullYear())"
                      size="sm"
                    >
                      {{ new Date().getFullYear() }}
                    </UButton>
                    <UButton
                      :color="currentYear === new Date().getFullYear() + 1 ? 'primary' : 'gray'"
                      :disabled="new Date().getFullYear() + 1 > new Date().getFullYear() + 1"
                      @click="changeYear(new Date().getFullYear() + 1)"
                      size="sm"
                    >
                      {{ new Date().getFullYear() + 1 }}
                    </UButton>
                  </UButtonGroup>
                </div>
              </div>

              <!-- Filter Statistics -->
              <div class="bg-gray-50 p-4 rounded-lg">
                <div class="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
                  <div class="text-center p-2 bg-white rounded shadow-sm">
                    <div class="text-2xl font-bold text-green-600">{{ filterStats.activeSamplers }}</div>
                    <div class="text-gray-600 text-xs">Active Samplers</div>
                  </div>
                  <div class="text-center p-2 bg-white rounded shadow-sm">
                    <div class="text-2xl font-bold text-gray-600">{{ filterStats.inactiveSamplers }}</div>
                    <div class="text-gray-600 text-xs">No Samples Yet</div>
                  </div>
                  <div class="text-center p-2 bg-white rounded shadow-sm">
                    <div class="text-2xl font-bold text-blue-600">{{ filterStats.highActivitySamplers }}</div>
                    <div class="text-gray-600 text-xs">High Activity (5+)</div>
                  </div>
                  <div class="text-center p-2 bg-white rounded shadow-sm">
                    <div class="text-2xl font-bold text-purple-600">{{ filterStats.multipleSiteSamplers }}</div>
                    <div class="text-gray-600 text-xs">Multiple Sites</div>
                  </div>
                  <div class="text-center p-2 bg-white rounded shadow-sm">
                    <div class="text-2xl font-bold text-orange-600">{{ users.length }}</div>
                    <div class="text-gray-600 text-xs">Total Users</div>
                  </div>
                </div>
              </div>

              <!-- Main Filters - First Row -->
              <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                <!-- Search -->
                <div class="md:col-span-2 lg:col-span-1">
                  <UInput
                    v-model="searchQuery"
                    icon="i-heroicons-magnifying-glass"
                    placeholder="Search users..."
                  />
                </div>

                <!-- Status Filter -->
                <USelect
                  v-model="selectedStatus"
                  :options="[
                    { value: 'all', label: 'All Statuses' },
                    { value: 'active', label: 'Active' },
                    { value: 'inactive', label: 'Inactive' }
                  ]"
                />

                <!-- Hub Filter -->
                <USelect
                  v-model="selectedHub"
                  :options="uniqueHubs.map(hub => ({
                    value: hub,
                    label: hub === 'all' ? 'All Hubs' : hub
                  }))"
                />

                <!-- Basin Filter -->
                <USelect
                  v-model="selectedBasin"
                  :options="uniqueBasins.map(basin => ({
                    value: basin,
                    label: basin === 'all' ? 'All Basins' : basin
                  }))"
                  placeholder="Filter by basin"
                />

                <!-- Role/Group Filter -->
                <USelect
                  v-model="selectedRole"
                  :options="roleOptions"
                  placeholder="Filter by role"
                />
              </div>

              <!-- Second Row - Training Filter -->
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <!-- Training Filter -->
                <USelect
                  v-model="selectedTraining"
                  :options="trainingOptions"
                />

                <!-- Sampling Plan Filter -->
                <USelect
                  v-model="selectedSamplingPlan"
                  :options="samplingPlanOptions"
                  placeholder="Filter by sampling plan"
                />
              </div>

              <!-- Third Row - Sampling Filters -->
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <!-- Sampling Activity Filter -->
                <USelect
                  v-model="selectedSamplingActivity"
                  :options="samplingActivityOptions"
                  placeholder="Filter by sampling activity"
                />

                <!-- Site Search -->
                <UInput
                  v-model="siteSearchQuery"
                  icon="i-heroicons-map-pin"
                  placeholder="Search by site ID or description..."
                />
              </div>

              <!-- Controls Row -->
              <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                <!-- Clear Filters -->
                <UButton
                  @click="clearAllFilters"
                  color="gray"
                  variant="outline"
                  size="sm"
                  icon="i-heroicons-x-mark"
                >
                  Clear Filters
                </UButton>

                <!-- Export Button -->
                <UButton
                  @click="exportToCSV"
                  icon="i-heroicons-arrow-down-tray"
                  color="primary"
                  size="sm"
                >
                  Export CSV
                </UButton>
              </div>

              <!-- Active Filters Display -->
              <div v-if="searchQuery || selectedStatus !== 'all' || selectedHub !== 'all' || selectedBasin !== 'all' || selectedTraining !== 'all' || selectedRole !== 'all' || selectedSamplingActivity !== 'all' || siteSearchQuery" 
                   class="flex flex-wrap gap-2">
                <span class="text-sm text-gray-600 mr-2">Active filters:</span>
                
                <UBadge v-if="searchQuery" color="blue" variant="soft" @click="searchQuery = ''" class="cursor-pointer">
                  Search: "{{ searchQuery }}" ×
                </UBadge>
                
                <UBadge v-if="selectedStatus !== 'all'" color="green" variant="soft" @click="selectedStatus = 'all'" class="cursor-pointer">
                  Status: {{ selectedStatus }} ×
                </UBadge>
                
                <UBadge v-if="selectedHub !== 'all'" color="purple" variant="soft" @click="selectedHub = 'all'" class="cursor-pointer">
                  Hub: {{ selectedHub }} ×
                </UBadge>
                
                <UBadge v-if="selectedBasin !== 'all'" color="teal" variant="soft" @click="selectedBasin = 'all'" class="cursor-pointer">
                  Basin: {{ selectedBasin }} ×
                </UBadge>
                
                <UBadge v-if="selectedRole !== 'all'" color="indigo" variant="soft" @click="selectedRole = 'all'" class="cursor-pointer">
                  Role: {{ userGroups[selectedRole]?.title }} ×
                </UBadge>
                
                <UBadge v-if="selectedTraining !== 'all'" color="orange" variant="soft" @click="selectedTraining = 'all'" class="cursor-pointer">
                  Training: {{ trainingOptions.find(t => t.value === selectedTraining)?.label }} ×
                </UBadge>
                
                <UBadge v-if="selectedSamplingPlan !== 'all'" color="emerald" variant="soft" @click="selectedSamplingPlan = 'all'" class="cursor-pointer">
                  Plan: {{ samplingPlanOptions.find(p => p.value === selectedSamplingPlan)?.label }} ×
                </UBadge>

                <UBadge v-if="selectedSamplingActivity !== 'all'" color="red" variant="soft" @click="selectedSamplingActivity = 'all'" class="cursor-pointer">
                  Activity: {{ samplingActivityOptions.find(a => a.value === selectedSamplingActivity)?.label }} ×
                </UBadge>
                
                <UBadge v-if="siteSearchQuery" color="gray" variant="soft" @click="siteSearchQuery = ''" class="cursor-pointer">
                  Site: "{{ siteSearchQuery }}" ×
                </UBadge>
              </div>
            </div>
          </UCard>

          <DataExportPanel
            v-if="isAdmin"
            title="Download sampler participation report"
            :buttons="[
              { label: 'Download participation CSV', endpoint: '/api/export/participation', filename: 'wwky_participation', authRequired: true },
            ]"
          />

          <!-- Volunteer Activity Report -->
          <UCard>
            <template #header>
              <div class="flex items-center gap-2">
                <UIcon name="i-heroicons-clock" class="w-5 h-5" />
                <h2 class="text-xl font-semibold">{{ currentYear }} Volunteer Activity</h2>
              </div>
              <p class="text-sm text-gray-600 mt-1">Hours and miles for {{ filteredAndSortedUsers.length }} users</p>
            </template>

            <VolunteerActivityReport
              :user-ids="filteredUserIds"
              :year="currentYear"
            />
          </UCard>

          <!-- Sampling Intent Summary -->
          <UCard>
            <template #header>
              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div class="flex items-center gap-2">
                  <UIcon name="i-heroicons-chart-bar" class="w-5 h-5" />
                  <h2 class="text-xl font-semibold">{{ currentYear }} Sampling Plans</h2>
                </div>
              </div>
              <p class="text-sm text-gray-600 mt-1">
                Overview for {{ filteredAndSortedUsers.length }} users
              </p>
            </template>

            <div class="overflow-x-auto">
              <SamplingIntentSummary
                :user-ids="filteredUserIds"
                :year="currentYear"
                @update:count="updateSamplersCount"
              />
            </div>
          </UCard>
         
          <!-- Stats Overview -->
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div 
              v-for="(group, key) in userGroups" 
              :key="key" 
              class="p-4 bg-gray-50 rounded-lg cursor-pointer hover:bg-gray-100 transition-colors"
              @click="toggleGroupVisibility(key)"
            >
              <div class="flex items-center justify-between mb-2">
                <UIcon :name="group.icon" class="w-8 h-8 text-primary-500" />
                <UIcon 
                  :name="visibleGroups[key] ? 'i-heroicons-eye' : 'i-heroicons-eye-slash'" 
                  class="w-5 h-5 text-gray-500"
                />
              </div>
              <div class="text-2xl font-bold">
                {{ getUsersByPolicy(group.policyId).value.length }}
              </div>
              <div class="text-sm text-gray-600">{{ group.title }}</div>
            </div>
            
            <!-- Sampling plan summary card -->
            <div class="p-4 bg-gray-50 rounded-lg">
              <div class="mb-2">
                <UIcon name="i-heroicons-document-chart-bar" class="w-8 h-8 text-blue-500" />
              </div>
              <div class="text-2xl font-bold text-blue-600">
                {{ samplersWithPlans }}
              </div>
              <div class="text-sm text-gray-600">Samplers with Plans</div>
              <div class="text-xs text-gray-500 mt-1" v-if="samplersWithPlans > 0">
                For {{ currentYear }}
              </div>
            </div>
          </div>

          <!-- Connections Dashboard -->
          <UCard>
            <template #header>
              <div class="flex items-center gap-2">
                <UIcon name="i-heroicons-chat-bubble-left-right" class="w-5 h-5" />
                <h2 class="text-xl font-semibold">Sampler Connections Analytics</h2>
              </div>
              <p class="text-sm text-gray-600 mt-1">Visualizing collaboration between samplers for {{ currentYear }}</p>
            </template>
            
            <ConnectionsDashboard 
              :user-ids="filteredUserIds" 
              :year="currentYear"
            />
          </UCard>

          <!-- Training Key Legend -->
          <UCard>
            <template #header>
              <div class="flex items-center gap-2">
                <UIcon name="i-heroicons-academic-cap" class="w-5 h-5" />
                <h2 class="text-lg font-semibold">Training Abbreviations Key</h2>
              </div>
            </template>
            
            <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div class="flex items-center gap-2">
                <UBadge color="blue" variant="soft" size="sm">FC</UBadge>
                <span class="text-sm text-gray-700">Field Chemistry</span>
              </div>
              <div class="flex items-center gap-2">
                <UBadge color="blue" variant="soft" size="sm">R</UBadge>
                <span class="text-sm text-gray-700">R-Card</span>
              </div>
              <div class="flex items-center gap-2">
                <UBadge color="blue" variant="soft" size="sm">H</UBadge>
                <span class="text-sm text-gray-700">Habitat Assessment</span>
              </div>
              <div class="flex items-center gap-2">
                <UBadge color="blue" variant="soft" size="sm">B</UBadge>
                <span class="text-sm text-gray-700">Biological Assessment</span>
              </div>
            </div>
            
            <div class="mt-4 pt-4 border-t border-gray-200">
              <p class="text-xs text-gray-600">
                <UIcon name="i-heroicons-information-circle" class="inline w-4 h-4" />
                Training badges show all certifications a user has received across their training history. The "Last" date indicates the most recent training session.
              </p>
            </div>
          </UCard>

          <!-- User Lists by Type with Tables -->
          <div v-for="(group, key) in userGroups" :key="key">
            <UCard 
              v-if="getUsersByPolicy(group.policyId).value.length && visibleGroups[key]"
              class="transition-all duration-300"
            >
              <template #header>
                <div 
                  class="flex justify-between items-center cursor-pointer"
                  @click="toggleSection(key)"
                >
                  <div class="flex items-center gap-2">
                    <UIcon :name="group.icon" class="w-5 h-5" />
                    <h2 class="text-xl font-semibold">{{ group.title }}</h2>
                    <UBadge>{{ getUsersByPolicy(group.policyId).value.length }}</UBadge>
                  </div>
                  <UIcon 
                    :name="collapsedSections[key] ? 'i-heroicons-chevron-down' : 'i-heroicons-chevron-up'"
                    class="w-5 h-5 text-gray-500 transition-transform"
                  />
                </div>
                <p class="text-sm text-gray-600 mt-1">{{ group.description }}</p>
              </template>

              <!-- Collapsible Table Content -->
              <div v-show="!collapsedSections[key]">
                <!-- Sort Controls -->
                <div class="flex flex-wrap gap-2 mb-4 px-2">
                  <span class="text-sm text-gray-600 mr-2">Sort by:</span>
                  <UButton
                    size="xs"
                    :color="tableSortBy === 'user' ? 'primary' : 'gray'"
                    :variant="tableSortBy === 'user' ? 'solid' : 'outline'"
                    @click="sortTable('user')"
                  >
                    Name
                    <UIcon 
                      v-if="tableSortBy === 'user'"
                      :name="tableSortDirection === 'asc' ? 'i-heroicons-arrow-up' : 'i-heroicons-arrow-down'"
                      class="ml-1"
                    />
                  </UButton>
                  <UButton
                    size="xs"
                    :color="tableSortBy === 'county' ? 'primary' : 'gray'"
                    :variant="tableSortBy === 'county' ? 'solid' : 'outline'"
                    @click="sortTable('county')"
                  >
                    County
                    <UIcon 
                      v-if="tableSortBy === 'county'"
                      :name="tableSortDirection === 'asc' ? 'i-heroicons-arrow-up' : 'i-heroicons-arrow-down'"
                      class="ml-1"
                    />
                  </UButton>
                  <UButton
                    size="xs"
                    :color="tableSortBy === 'city' ? 'primary' : 'gray'"
                    :variant="tableSortBy === 'city' ? 'solid' : 'outline'"
                    @click="sortTable('city')"
                  >
                    City
                    <UIcon 
                      v-if="tableSortBy === 'city'"
                      :name="tableSortDirection === 'asc' ? 'i-heroicons-arrow-up' : 'i-heroicons-arrow-down'"
                      class="ml-1"
                    />
                  </UButton>
                  <UButton
                    size="xs"
                    :color="tableSortBy === 'basin' ? 'primary' : 'gray'"
                    :variant="tableSortBy === 'basin' ? 'solid' : 'outline'"
                    @click="sortTable('basin')"
                  >
                    Basin
                    <UIcon 
                      v-if="tableSortBy === 'basin'"
                      :name="tableSortDirection === 'asc' ? 'i-heroicons-arrow-up' : 'i-heroicons-arrow-down'"
                      class="ml-1"
                    />
                  </UButton>
                  <UButton
                    size="xs"
                    :color="tableSortBy === 'hub' ? 'primary' : 'gray'"
                    :variant="tableSortBy === 'hub' ? 'solid' : 'outline'"
                    @click="sortTable('hub')"
                  >
                    Hub
                    <UIcon 
                      v-if="tableSortBy === 'hub'"
                      :name="tableSortDirection === 'asc' ? 'i-heroicons-arrow-up' : 'i-heroicons-arrow-down'"
                      class="ml-1"
                    />
                  </UButton>
                  <UButton
                    size="xs"
                    :color="tableSortBy === 'sites' ? 'primary' : 'gray'"
                    :variant="tableSortBy === 'sites' ? 'solid' : 'outline'"
                    @click="sortTable('sites')"
                  >
                    Sites
                    <UIcon 
                      v-if="tableSortBy === 'sites'"
                      :name="tableSortDirection === 'asc' ? 'i-heroicons-arrow-up' : 'i-heroicons-arrow-down'"
                      class="ml-1"
                    />
                  </UButton>
                  <UButton
                    size="xs"
                    :color="tableSortBy === 'activity' ? 'primary' : 'gray'"
                    :variant="tableSortBy === 'activity' ? 'solid' : 'outline'"
                    @click="sortTable('activity')"
                  >
                    Samples
                    <UIcon 
                      v-if="tableSortBy === 'activity'"
                      :name="tableSortDirection === 'asc' ? 'i-heroicons-arrow-up' : 'i-heroicons-arrow-down'"
                      class="ml-1"
                    />
                  </UButton>
                </div>

                <!-- Responsive Table -->
                <div class="overflow-hidden">
                  <UTable
                    :columns="tableColumns"
                    :rows="getUsersByPolicy(group.policyId).value"
                    :ui="{
                      wrapper: 'overflow-visible',
                      base: 'w-full',
                      divide: 'divide-y divide-gray-200',
                      thead: 'bg-gray-50',
                      tbody: 'divide-y divide-gray-200 bg-white',
                      tr: {
                        base: 'hover:bg-gray-50'
                      },
                      th: { 
                        base: 'px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider',
                        padding: 'px-3 py-3'
                      },
                      td: { 
                        base: 'px-3 py-4',
                        padding: 'px-3 py-4'
                      }
                    }"
                  >
                    <!-- User Info Column - Stacked -->
                    <template #user-data="{ row }">
                      <div class="space-y-1">
                        <div class="font-medium text-gray-900">{{ formatName(row) }}</div>
                        <div class="text-xs text-gray-500 flex items-center gap-1">
                          <UIcon name="i-heroicons-envelope" class="w-3 h-3" />
                          {{ row.email }}
                        </div>
                        <div class="text-xs text-gray-500 flex items-center gap-1">
                          <UIcon name="i-heroicons-phone" class="w-3 h-3" />
                          {{ formatPhoneNumber(row.phone) }}
                        </div>
                      </div>
                    </template>

                    <!-- Location Column - Stacked -->
                    <template #location-data="{ row }">
                      <div class="space-y-1">
                        <div class="text-sm font-medium text-gray-900">
                          {{ row.sampler_data?.hub_id?.County || 'No County' }}
                        </div>
                        <div class="text-xs text-gray-600">
                          {{ row.city || 'N/A' }}, {{ row.state || '' }}
                        </div>
                        <div class="text-xs text-gray-500 flex items-center gap-1">
                          <UIcon name="i-heroicons-map" class="w-3 h-3" />
                          Basin: {{ row.sampler_data?.hub_id?.Basin || 'N/A' }}
                        </div>
                        <div class="text-xs text-gray-500 flex items-center gap-1">
                          <UIcon name="material-symbols:hub-outline" class="w-3 h-3" />
                          {{ row.sampler_data?.hub_id?.Description || 'No Hub' }}
                        </div>
                        <UBadge 
                          :color="row.status === 'active' ? 'green' : 'yellow'" 
                          size="xs"
                          variant="soft"
                        >
                          {{ row.status }}
                        </UBadge>
                      </div>
                    </template>

                    <!-- Training Column - Stacked -->
                    <template #training-data="{ row }">
                      <div class="space-y-1">
                        <div class="flex flex-wrap gap-1">
                          <UBadge 
                            v-if="getTrainingStatusSummary(row).types.length > 0"
                            v-for="type in getTrainingStatusSummary(row).types"
                            :key="type"
                            color="blue" 
                            variant="soft" 
                            size="xs"
                          >
                            {{ type }}
                          </UBadge>
                          <UBadge v-else color="gray" variant="soft" size="xs">
                            None
                          </UBadge>
                        </div>
                        <div v-if="getTrainingStatusSummary(row).lastDate" class="text-xs text-gray-500">
                          Last: {{ new Date(getTrainingStatusSummary(row).lastDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) }}
                        </div>
                        <div class="text-xs text-gray-500 flex items-center gap-1">
                          <UIcon name="i-heroicons-wrench-screwdriver" class="w-3 h-3" />
                          Kit: 
                          <UBadge 
                            v-if="getEquipmentKitOption(row) !== 'N/A'"
                            color="purple" 
                            variant="soft" 
                            size="xs"
                          >
                            {{ getEquipmentKitOption(row) }}
                          </UBadge>
                          <span v-else>N/A</span>
                        </div>
                      </div>
                    </template>

                    <!-- Activity Column - Stacked -->
                    <template #activity-data="{ row }">
                      <div class="space-y-2">
                        <div class="flex items-center gap-2">
                          <div class="text-center">
                            <UBadge color="blue" variant="soft">
                              {{ getUserSamplingCount(row.id) }}
                            </UBadge>
                            <div class="text-xs text-gray-500 mt-1">Samples</div>
                          </div>
                          <div class="text-center">
                            <UBadge color="green" variant="soft">
                              {{ getUserUniqueSites(row.id).length }}
                            </UBadge>
                            <div class="text-xs text-gray-500 mt-1">Sites</div>
                          </div>
                        </div>
                      </div>
                    </template>

                    <!-- Actions Column -->
                    <template #actions-data="{ row }">
                      <UButton
                        icon="i-heroicons-eye"
                        size="sm"
                        color="primary"
                        variant="ghost"
                        @click="openUserModal(row)"
                      />
                    </template>
                  </UTable>
                </div>
              </div>
            </UCard>
          </div>
        </template>
      </div>

      <!-- User Detail Modal -->
      <UModal v-model="showUserModal" :ui="{ width: 'sm:max-w-4xl' }">
        <UCard v-if="selectedUser">
          <template #header>
            <div class="flex justify-between items-center">
              <div>
                <h3 class="text-lg font-semibold">{{ formatName(selectedUser) }}</h3>
                <p class="text-sm text-gray-600">{{ selectedUser.email }}</p>
              </div>
              <UButton
                icon="i-heroicons-x-mark"
                color="gray"
                variant="ghost"
                @click="closeUserModal"
              />
            </div>
          </template>

          <div class="space-y-6">
            <!-- Basic Info -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h4 class="font-medium text-gray-900 mb-2">Contact Information</h4>
                <div class="text-sm space-y-1">
                  <p><span class="font-medium">Phone:</span> {{ formatPhoneNumber(selectedUser.phone) }}</p>
                  <p><span class="font-medium">Email:</span> {{ selectedUser.email }}</p>
                </div>
              </div>
              <div>
                <h4 class="font-medium text-gray-900 mb-2">Address</h4>
                <div class="text-sm space-y-1">
                  <p>{{ selectedUser.street }}</p>
                  <p>{{ selectedUser.city }}, {{ selectedUser.state }} {{ selectedUser.zip }}</p>
                </div>
              </div>
            </div>

            <!-- Role and Hub -->
            <div>
              <h4 class="font-medium text-gray-900 mb-2">Role & Hub</h4>
              <div class="text-sm space-y-2">
                <p>
                  <span class="font-medium">Role(s):</span>
                  {{ selectedUser.policies?.map(p => p.policy?.name).filter(Boolean).join(', ') || 'No Role' }}
                </p>
                <p>
                  <span class="font-medium">Status:</span>
                  <UBadge :color="selectedUser.status === 'active' ? 'green' : 'yellow'" size="xs" class="ml-2">
                    {{ selectedUser.status }}
                  </UBadge>
                </p>
                <p>
                  <span class="font-medium">Preferred Hub:</span>
                  {{ selectedUser.sampler_data?.hub_id?.Description || 'None' }}
                </p>
              </div>
            </div>

            <!-- Sampling Activity -->
            <div>
              <h4 class="font-medium text-gray-900 mb-2">Stream Sampling Activity (all years, as lead)</h4>
              <div class="bg-blue-50 p-4 rounded">
                <div class="grid grid-cols-2 gap-4 mb-3">
                  <div>
                    <p class="text-blue-800 font-medium">Samples Collected</p>
                    <p class="text-2xl font-bold text-blue-600">{{ getUserSamplingCount(selectedUser.id) }}</p>
                  </div>
                  <div>
                    <p class="text-blue-800 font-medium">Unique Sites</p>
                    <p class="text-2xl font-bold text-blue-600">{{ getUserUniqueSites(selectedUser.id).length }}</p>
                  </div>
                </div>
              </div>
            </div>

            <!-- Sample Reports by Site -->
            <div>
              <h4 class="font-medium text-gray-900 mb-2">
                Sample Reports by Site
                <span v-if="!loadingUserReports && userSampleReports.length" class="text-sm font-normal text-gray-500">
                  ({{ userSampleReports.reduce((n, g) => n + g.samples.length, 0) }} reports at {{ userSampleReports.length }} site{{ userSampleReports.length === 1 ? '' : 's' }}, incl. co-sampling)
                </span>
              </h4>

              <div v-if="loadingUserReports" class="flex items-center text-sm text-gray-500 py-2">
                <ULoadingIcon class="mr-2" /> Loading sample reports...
              </div>

              <p v-else-if="userSampleReports.length === 0" class="text-sm text-gray-500">
                No sample reports found for this user.
              </p>

              <div v-else class="border border-gray-200 rounded divide-y divide-gray-200 max-h-96 overflow-y-auto">
                <div v-for="group in userSampleReports" :key="group.siteId" class="p-3">
                  <NuxtLink
                    :to="`/portal/sites/${group.siteId}`"
                    class="font-medium text-blue-700 hover:underline"
                    @click="closeUserModal"
                  >
                    {{ group.label }}
                  </NuxtLink>
                  <div class="flex flex-wrap gap-2 mt-2">
                    <NuxtLink
                      v-for="smp in group.samples"
                      :key="smp.key"
                      :to="`${smp.type.path}${smp.id}`"
                      class="inline-flex items-center gap-1 text-xs px-2 py-1 rounded hover:ring-2 hover:ring-blue-300"
                      :class="smp.type.badge"
                      :title="`${smp.type.label} sample #${smp.id} (${smp.role})`"
                      @click="closeUserModal"
                    >
                      <span class="font-semibold">{{ smp.type.label }}</span>
                      <span>{{ formatReportDate(smp.date) }}</span>
                      <span v-if="smp.role === 'Co-sampler'" class="italic opacity-75">(co)</span>
                    </NuxtLink>
                  </div>
                </div>
              </div>
            </div>

            <!-- Training History -->
            <div>
              <h4 class="font-medium text-gray-900 mb-3">Training History</h4>
              <TrainingHistoryPanel
                :user-id="selectedUser.id"
                :editable="false"
                :is-trainer="false"
              />
            </div>

            <!-- Equipment History -->
            <div>
              <h4 class="font-medium text-gray-900 mb-3">Equipment Status</h4>
              <EquipmentHistoryPanel
                :user-id="selectedUser.id"
                :editable="false"
              />
            </div>

            <!-- Sampling Plans -->
            <div>
              <h4 class="font-medium text-gray-900 mb-3">Sampling Plans</h4>
              <UserSamplingIntent 
                :user-id="selectedUser.id"
                :year="currentYear"
              />
            </div>
          </div>
        </UCard>
      </UModal>
    </div>
  </PolicyGuard>
</template>

<style scoped>
.container {
  max-width: 1400px;
}

html {
  scroll-behavior: smooth;
}

/* Mobile-specific improvements */
@media (max-width: 640px) {
  .container {
    padding-left: 0.75rem;
    padding-right: 0.75rem;
  }
  
  /* Make table cells more compact on mobile */
  :deep(td) {
    padding: 0.75rem !important;
  }
  
  :deep(th) {
    padding: 0.75rem !important;
    font-size: 0.75rem;
  }
}

/* Tablet-specific adjustments */
@media (min-width: 640px) and (max-width: 1024px) {
  .container {
    padding-left: 1rem;
    padding-right: 1rem;
  }
}

/* Desktop optimizations */
@media (min-width: 1024px) {
  .container {
    padding-left: 1.5rem;
    padding-right: 1.5rem;
  }
}
</style>