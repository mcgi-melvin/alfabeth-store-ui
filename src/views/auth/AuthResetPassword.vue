<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'

const route = useRoute(),
  router = useRouter(),
  { showToast } = useToastService(),
  token = computed(() => String(route.query.token ?? '')),
  form = ref({ password: '', password_confirm: '' }),
  saving = ref(false),
  error = ref('')

const validLink = computed(() => /^[a-f0-9]{64}$/.test(token.value))
const mismatch = computed(() => !!form.value.password_confirm && form.value.password !== form.value.password_confirm)

async function submit() {
  saving.value = true
  error.value = ''
  try {
    const res = await ApiService.post<{ message: string }>('/auth/reset-password', { token: token.value, ...form.value })
    showToast('success', 'Password changed', res.data.message)
    await router.replace({ name: 'auth-login' })
  } catch (e) {
    error.value = getErrorMessage(e, 'Could not change the password')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <div class="mb-6 grid size-12 place-items-center rounded-xl bg-primary-50 text-primary dark:bg-primary-950">
      <i class="pi pi-lock text-xl"></i>
    </div>
    <h1 class="text-2xl font-semibold tracking-tight">Choose a new password</h1>

    <template v-if="!validLink">
      <p class="mt-2 text-sm text-surface-500">This reset link is incomplete. Open the link from your email again, or request a new one.</p>
      <RouterLink :to="{ name: 'auth-forgot-password' }"><Button label="Request a new link" class="mt-6" /></RouterLink>
    </template>

    <form v-else class="mt-6 flex flex-col gap-5" @submit.prevent="submit">
      <p class="text-sm text-surface-500">You'll be signed out on every device and can sign in with the new password.</p>
      <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle">
        {{ error }}
        <RouterLink v-if="error.includes('expired')" :to="{ name: 'auth-forgot-password' }" class="ml-1 font-medium underline">Request a new link</RouterLink>
      </Message>
      <div class="flex flex-col gap-2">
        <label for="new_password" class="text-sm font-medium">New password</label>
        <Password v-model="form.password" input-id="new_password" toggle-mask :feedback="false" autocomplete="new-password" required fluid autofocus />
        <small class="text-surface-500">At least 8 characters.</small>
      </div>
      <div class="flex flex-col gap-2">
        <label for="new_password_confirm" class="text-sm font-medium">Confirm new password</label>
        <Password v-model="form.password_confirm" input-id="new_password_confirm" toggle-mask :feedback="false" autocomplete="new-password" required fluid :invalid="mismatch" />
        <small v-if="mismatch" class="text-red-600 dark:text-red-400">Passwords don't match.</small>
      </div>
      <Button type="submit" label="Change password" icon="pi pi-check" :loading="saving" :disabled="form.password.length < 8 || mismatch" fluid />
    </form>

    <div class="mt-8">
      <RouterLink :to="{ name: 'auth-login' }" class="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
        <i class="pi pi-arrow-left text-xs"></i> Back to sign in
      </RouterLink>
    </div>
  </div>
</template>
