<template>
	<div v-auto-animate>
	  <UAlert
		v-if="error"
		type="error"
		class="mb-4"
		:title="error"
		color="rose"
		variant="soft"
		icon="i-heroicons-exclamation-circle"
	  />
  
	  <form class="grid gap-4" @submit.prevent="handleSubmit">
		<UFormGroup label="Email" required>
		  <UInput
			v-model="form.email"
			type="email"
			:disabled="isLoading"
			size="lg"
			name="email"
			label="Work Email"
			placeholder="john@example.com"
		  />
		</UFormGroup>
		
		<UFormGroup label="Password" required>
		  <div class="relative">
			<UInput
			  v-model="form.password"
			  :type="showPassword ? 'text' : 'password'"
			  :disabled="isLoading"
			  size="lg"
			  name="password"
			  label="Password"
			  placeholder="Your Password"
			/>
			<button
			  type="button"
			  class="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600"
			  @click="togglePassword"
			>
			  <UIcon
				:name="showPassword ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
				class="w-5 h-5"
			  />
			</button>
		  </div>
		</UFormGroup>
  
		<div class="flex justify-end">
		  <NuxtLink 
			to="/request-password" 
			class="text-sm text-blue-600 hover:text-blue-800 transition-colors"
		  >
			Forgot your password?
		  </NuxtLink>
		</div>
  
		<button type="submit" class="submit-button">
		<UButton
			:loading="isLoading"
			:disabled="!isFormValid"
			size="lg"
			label="Sign In"
			trailing-icon="material-symbols:arrow-forward"
			block
		/>
		</button>
		<div ref="recaptchaContainer"></div>
	  </form>
	</div>
  </template>
  
  <script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue'

const isDev = process.env.NODE_ENV === 'development'
const recaptchaSiteKey = '6LeSlG4qAAAAAKo9KheTqBdOD1HhHGxjCAvt9Seg'

const isLoading = ref(false)
const error = ref(null)
const showPassword = ref(false)

const recaptchaContainer = ref(null)
let widgetId = null
let watchdog = null

const form = reactive({ email: '', password: '' })
const isFormValid = computed(() => form.email && form.password)
const togglePassword = () => { showPassword.value = !showPassword.value }

const getErrorMessage = (err) => {
  if (err.response?.status) {
    switch (err.response.status) {
      case 401: return 'Invalid email or password. Please try again.'
      case 429: return 'Too many login attempts. Please try again later.'
      case 503: return 'Service is temporarily unavailable. Please try again later.'
      default:  return 'Unable to sign in. Please try again.'
    }
  }
  if (err.message?.toLowerCase().includes('credentials'))
    return 'Invalid email or password. Please try again.'
  if (err.message?.toLowerCase().includes('network'))
    return 'Network error. Please check your connection and try again.'
  return 'An error occurred while signing in. Please try again.'
}

const clearWatchdog = () => { if (watchdog) { clearTimeout(watchdog); watchdog = null } }

const handleCaptchaSubmit = async (token) => {
  clearWatchdog()
  if (isLoading.value) return
  try {
    isLoading.value = true
    error.value = null
    const { login } = useDirectusAuth()
	if (!isDev) {
	const captchaVerification = await $fetch('/api/verify-captcha', {
		method: 'POST', body: { token }
	})
	if (!captchaVerification.success) {
		throw new Error('Security verification failed. Please try again.')
	}
	if (captchaVerification.degraded) {
		// Login allowed through despite verification not completing — visible in prod logs
		console.warn(
		`CAPTCHA degraded (${captchaVerification.reason}):`,
		captchaVerification.error
		)
	}
	}
    await login(form.email, form.password)
  } catch (err) {
    console.error('Login error:', err)
    error.value = getErrorMessage(err)
    if (window.grecaptcha && widgetId !== null) grecaptcha.reset(widgetId)
  } finally {
    isLoading.value = false
  }
}

const onCaptchaError = () => {
  clearWatchdog()
  isLoading.value = false
  error.value = 'The security check could not load. If you use Microsoft Edge or Brave, set tracking prevention to Balanced (or allow google.com), then reload and try again.'
  if (window.grecaptcha && widgetId !== null) grecaptcha.reset(widgetId)
}

const handleSubmit = () => {
  if (!isFormValid.value) return
  error.value = null

  if (isDev) { handleCaptchaSubmit('dev-mode'); return }

  if (typeof window.grecaptcha === 'undefined' || widgetId === null) {
    error.value = 'Security check failed to load. Please refresh the page.'
    return
  }

  try {
    clearWatchdog()
    watchdog = setTimeout(onCaptchaError, 8000) // blocked/slow challenge → show error
    grecaptcha.execute(widgetId)
  } catch (err) {
    console.error('reCAPTCHA execute failed:', err)
    onCaptchaError()
  }
}

const renderRecaptcha = () => {
  if (widgetId !== null || !recaptchaContainer.value) return
  widgetId = window.grecaptcha.render(recaptchaContainer.value, {
    sitekey: recaptchaSiteKey,
    size: 'invisible',
    callback: handleCaptchaSubmit,
    'expired-callback': () => { if (widgetId !== null) grecaptcha.reset(widgetId) },
    'error-callback': onCaptchaError,
  })
}

onMounted(() => {
  if (isDev) return
  window.onRecaptchaLoad = () => window.grecaptcha.ready(renderRecaptcha)
  // If api.js is already present (client-side nav back to /signin), render now
  if (window.grecaptcha?.render) window.grecaptcha.ready(renderRecaptcha)
})

onBeforeUnmount(() => { clearWatchdog(); delete window.onRecaptchaLoad })

useHead({
  script: !isDev ? [{
    src: 'https://www.google.com/recaptcha/api.js?render=explicit&onload=onRecaptchaLoad',
    async: true,
    defer: true,
  }] : [],
})
</script>
  
  <style scoped>
  .grid {
	position: relative;
  }
  
  .submit-button {
	width: 100%;
	background: none;
	border: none;
	padding: 0;
	margin: 0;
  }
  
  .grecaptcha-badge {
	visibility: hidden;
  }
  </style>