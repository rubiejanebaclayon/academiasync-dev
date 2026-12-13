<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

definePageMeta({
  layout: 'auth',
  middleware: ['guest'],
})

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive({
  email: '',
  password: '',
})

const { errors, validateField, validateAll } = useFormValidation(form, {
  email: [required('Email'), emailRule],
  password: [required('Password')],
})

const serverErrors = ref<string[]>([])
const showPassword = ref(false)
const forgotNotice = ref(false)
const expiredNotice = computed(() => route.query.expired === '1')

async function onSubmit() {
  serverErrors.value = []
  if (!validateAll()) return
  try {
    await auth.login(form.email, form.password)
    if (!auth.isVerified) {
      await router.push('/pending-verification')
      return
    }
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/dashboard'
    await router.push(redirect)
  } catch (err) {
    serverErrors.value = extractApiError(err)
  }
}

</script>

<template>
  <div class="auth-form-wrap">
    <div class="card-brand-badge" aria-hidden="true">
      <img src="/logo.svg" alt="" width="28" height="28" />
    </div>

    <h2 class="login-title">Sign in to your account</h2>
    <p class="text-sm text-muted mt-1 mb-4">Access your courses, rubrics, and OBE outcomes.</p>

    <AlertBanner
      v-if="expiredNotice"
      type="warning"
      messages="Your session expired. Please sign in again."
    />
    <AlertBanner
      v-if="forgotNotice"
      type="info"
      messages="Password resets are managed by your Academic Administrator (admin@example.com)."
    />
    <AlertBanner v-if="serverErrors.length" type="error" title="Sign in failed" :messages="serverErrors" />

    <form novalidate @submit.prevent="onSubmit">
      <div class="form-group">
        <label for="login-email" class="form-label">
          Email address <span class="req" aria-hidden="true">*</span>
        </label>
        <div class="input-icon-wrap" :class="{ 'has-error': Boolean(errors.email) }">
          <svg class="input-leading-icon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </svg>
          <input
            id="login-email"
            v-model="form.email"
            name="email"
            type="email"
            class="icon-input"
            placeholder="you@example.com"
            autocomplete="email"
            required
            @blur="validateField('email')"
          />
        </div>
        <span v-if="errors.email" class="field-error">{{ errors.email }}</span>
      </div>

      <div class="form-group">
        <div class="flex items-center justify-between gap-2">
          <label for="login-password" class="form-label">
            Password <span class="req" aria-hidden="true">*</span>
          </label>
          <button
            type="button"
            class="forgot-link"
            @click="forgotNotice = !forgotNotice"
          >
            Forgot password?
          </button>
        </div>
        <div class="input-icon-wrap" :class="{ 'has-error': Boolean(errors.password) }">
          <svg class="input-leading-icon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <input
            id="login-password"
            v-model="form.password"
            name="password"
            :type="showPassword ? 'text' : 'password'"
            class="icon-input has-trailing"
            placeholder="Enter your password"
            autocomplete="current-password"
            required
            @blur="validateField('password')"
          />
          <button
            type="button"
            class="toggle-pw-btn"
            :aria-label="showPassword ? 'Hide password' : 'Show password'"
            @click="showPassword = !showPassword"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span>{{ showPassword ? 'Hide' : 'Show' }}</span>
          </button>
        </div>
        <span v-if="errors.password" class="field-error">{{ errors.password }}</span>
      </div>

      <button type="submit" class="btn btn-signin-gradient w-full mt-1" :disabled="auth.loading" :aria-busy="auth.loading">
        {{ auth.loading ? 'Signing in...' : 'Sign in' }}
      </button>
    </form>

    <p class="text-sm text-muted text-center mt-4">
      New student? <NuxtLink to="/register" class="fw-700">Create a student account</NuxtLink>
    </p>
  </div>
</template>

<style scoped>
.w-full { width: 100%; }
.text-center { text-align: center; }
.card-brand-badge {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: linear-gradient(135deg, #6d28d9 0%, #4f46e5 55%, #06b6d4 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 0.85rem;
  box-shadow: 0 8px 20px rgba(79, 70, 229, 0.28);
}
.card-brand-badge img {
  border-radius: 8px;
}
.login-title {
  font-size: 1.32rem;
  font-weight: 800;
  color: var(--text-primary);
}
.input-icon-wrap {
  position: relative;
  display: flex;
  align-items: center;
}
.input-leading-icon {
  position: absolute;
  left: 0.85rem;
  color: #94a3b8;
  pointer-events: none;
}
.icon-input {
  width: 100%;
  min-height: 44px;
  padding: 0.6rem 0.85rem 0.6rem 2.5rem;
  font-family: var(--font-sans);
  font-size: 0.94rem;
  color: var(--text-primary);
  background: var(--bg-surface);
  border: 1.5px solid var(--border-strong);
  border-radius: 10px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.icon-input.has-trailing {
  padding-right: 4.75rem;
}
.icon-input:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.16);
}
.input-icon-wrap.has-error .icon-input {
  border-color: var(--danger-bar);
}
.field-error {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--danger-text);
}
.forgot-link {
  border: none;
  background: transparent;
  padding: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: #3b82f6;
  cursor: pointer;
}
.forgot-link:hover {
  text-decoration: underline;
}
.toggle-pw-btn {
  position: absolute;
  right: 0.65rem;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0.25rem 0.35rem;
  border-radius: 6px;
}
.toggle-pw-btn:hover {
  color: var(--text-primary);
  background: var(--bg-muted);
}
.auth-form-wrap :deep(.form-group) {
  margin-bottom: 0.78rem;
}
.btn-signin-gradient {
  min-height: 44px;
  border-radius: 10px;
  background: linear-gradient(90deg, #6d5ce7 0%, #5865f2 50%, #3b82f6 100%);
  color: #ffffff;
  font-weight: 700;
  font-size: 0.94rem;
  box-shadow: 0 8px 20px rgba(88, 101, 242, 0.28);
}
.btn-signin-gradient:hover:not(:disabled) {
  background: linear-gradient(90deg, #5b48de 0%, #4854ec 50%, #2563eb 100%);
  transform: translateY(-1px);
  box-shadow: 0 10px 24px rgba(88, 101, 242, 0.36);
}
</style>

