<script setup lang="ts">
import { ref } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'

const login = ref(''),
  sending = ref(false),
  sent = ref(''),
  error = ref('')

async function submit() {
  sending.value = true
  error.value = ''
  try {
    const res = await ApiService.post<{ message: string }>('/auth/forgot-password', { login: login.value })
    sent.value = res.data.message
  } catch (e) {
    error.value = getErrorMessage(e, 'Could not send the reset link')
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div>
    <div class="mb-6 grid size-12 place-items-center rounded-xl bg-primary-50 text-primary dark:bg-primary-950">
      <i class="pi pi-key text-xl"></i>
    </div>
    <h1 class="text-2xl font-semibold tracking-tight">Forgot your password?</h1>

    <template v-if="sent">
      <p class="mt-2 text-sm text-surface-500">{{ sent }} The link works for one hour. Check your spam folder if it doesn't arrive.</p>
      <Button label="Send again" severity="secondary" outlined class="mt-6" @click="sent = ''" />
    </template>

    <form v-else class="mt-6 flex flex-col gap-5" @submit.prevent="submit">
      <p class="text-sm text-surface-500">Enter your username or email and we'll email you a link to choose a new password.</p>
      <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle">{{ error }}</Message>
      <div class="flex flex-col gap-2">
        <label for="login" class="text-sm font-medium">Username or email</label>
        <IconField>
          <InputIcon class="pi pi-user" />
          <InputText id="login" v-model="login" maxlength="100" autocomplete="username" required fluid autofocus />
        </IconField>
      </div>
      <Button type="submit" label="Send reset link" icon="pi pi-send" :loading="sending" :disabled="!login.trim()" fluid />
    </form>

    <div class="mt-8">
      <RouterLink :to="{ name: 'auth-login' }" class="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
        <i class="pi pi-arrow-left text-xs"></i> Back to sign in
      </RouterLink>
    </div>
  </div>
</template>
