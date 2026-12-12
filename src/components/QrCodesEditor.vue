<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { resizeImage, useToastService } from '@/core/helpers'
import { qrUrl } from '@/core/branding'
import { MAX_QR_CODES, QR_HELP, QR_PROVIDERS } from '@/core/qrCodes'
import { useShop } from '@/stores/shop'
import type { QrCode, Shop } from '@/core/types'

/**
 * The shop's payment QR codes (GCash, Maya, BPI …). Each one is saved on its own;
 * a new one is a draft until it has a picture and a provider.
 */
const shop = useShop(),
  confirm = useConfirm(),
  { showToast } = useToastService()

interface Row {
  /** null for a draft not saved yet */
  id: string | null
  provider: string
  label: string
  /** Saved file name */
  image: string | null
  /** New picture picked (data: URL), not saved yet */
  upload: string | null
  saving: boolean
}

const saved = computed<QrCode[]>(() => shop.current?.qr_codes ?? [])
const toRow = (c: QrCode): Row => ({ id: c.id, provider: c.provider, label: c.label ?? '', image: c.image, upload: null, saving: false })
const rows = ref<Row[]>(saved.value.map(toRow))
// Keep drafts while refreshing saved codes from the server
watch(saved, (codes) => (rows.value = [...codes.map(toRow), ...rows.value.filter((r) => !r.id)]))

const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
/** The row the next picked file goes to; null = a new draft */
let pickingFor: Row | null = null

const preview = (row: Row) => row.upload ?? qrUrl(row.image)
const changed = (row: Row) => {
  if (!row.id) return true
  const code = saved.value.find((c) => c.id === row.id)
  return !!row.upload || !code || code.provider !== row.provider || (code.label ?? '') !== row.label.trim()
}
const canAdd = computed(() => rows.value.length < MAX_QR_CODES)
/** Next provider not used yet, so a second QR doesn't default to GCash again */
const nextProvider = () => QR_PROVIDERS.find((p) => !rows.value.some((r) => r.provider === p)) ?? 'Other'

function pick(row: Row | null) {
  pickingFor = row
  fileInput.value?.click()
}

async function onPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    // Keep it sharp: a blurry QR code won't scan
    const upload = await resizeImage(file, 900, 0.95)
    if (pickingFor) pickingFor.upload = upload
    else rows.value.push({ id: null, provider: nextProvider(), label: '', image: null, upload, saving: false })
  } catch {
    showToast('error', "Couldn't read that picture", 'Use a JPG, PNG or WebP screenshot of your QR code.')
  }
}

async function save(row: Row) {
  row.saving = true
  try {
    const body = { provider: row.provider, label: row.label, image: row.upload ?? undefined }
    const res = row.id
      ? await ApiService.put<{ message: string; shop: Shop }>(`/shop/qr-codes/${row.id}`, body)
      : await ApiService.post<{ message: string; shop: Shop }>('/shop/qr-codes', body)
    // A saved draft comes back as a saved code
    if (!row.id) rows.value = rows.value.filter((r) => r !== row)
    shop.updateShop(res.data.shop)
    showToast('success', res.data.message, Number(res.data.shop.qr_enabled) ? '' : 'Turn on QR payment to show it at checkout.')
  } catch (e) {
    showToast('error', 'Could not save the QR code', getErrorMessage(e))
  } finally {
    row.saving = false
  }
}

function remove(row: Row) {
  if (!row.id) return (rows.value = rows.value.filter((r) => r !== row))
  confirm.require({
    header: `Remove the ${row.provider} QR code?`,
    message: saved.value.length === 1 ? 'It is your only one, so QR payment turns off.' : 'Customers will no longer see it at checkout.',
    icon: 'pi pi-trash',
    acceptProps: { label: 'Remove', severity: 'danger' },
    rejectProps: { label: 'Keep', severity: 'secondary', outlined: true },
    async accept() {
      row.saving = true
      try {
        const res = await ApiService.delete<{ message: string; shop: Shop }>(`/shop/qr-codes/${row.id}`)
        shop.updateShop(res.data.shop)
        showToast('success', res.data.message, '')
      } catch (e) {
        row.saving = false
        showToast('error', 'Could not remove the QR code', getErrorMessage(e))
      }
    }
  })
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div
      v-for="(row, i) in rows"
      :key="row.id ?? `draft-${i}`"
      class="flex flex-wrap items-start gap-4 rounded-xl border p-3"
      :class="row.id ? 'border-surface-200 dark:border-surface-700' : 'border-dashed border-primary-300 bg-primary-50/40 dark:border-primary-500/40 dark:bg-primary-500/5'"
    >
      <button
        type="button"
        class="group relative grid size-28 shrink-0 place-items-center overflow-hidden rounded-lg border border-surface-200 bg-white dark:border-surface-700"
        :aria-label="`Change the ${row.provider} QR picture`"
        @click="pick(row)"
      >
        <img v-if="preview(row)" :src="preview(row)!" :alt="`${row.provider} QR code`" class="size-full object-contain" />
        <span class="absolute inset-0 grid place-items-center bg-black/50 text-xs font-medium text-white opacity-0 transition group-hover:opacity-100">
          <span><i class="pi pi-upload mr-1"></i>Change</span>
        </span>
      </button>
      <div class="flex min-w-0 flex-1 flex-col gap-2">
        <div class="grid gap-2 sm:grid-cols-[10rem_1fr]">
          <Select v-model="row.provider" :options="[...QR_PROVIDERS]" :aria-label="`QR ${i + 1} bank or e-wallet`" size="small" fluid />
          <InputText v-model="row.label" maxlength="100" placeholder="Account name and number" :aria-label="`QR ${i + 1} account name and number`" size="small" fluid />
        </div>
        <small v-if="QR_HELP[row.provider] && !row.id" class="text-surface-500">{{ QR_HELP[row.provider] }}</small>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-if="changed(row)"
            :label="row.id ? 'Save' : 'Add QR code'"
            icon="pi pi-check"
            size="small"
            :loading="row.saving"
            @click="save(row)"
          />
          <Button :label="row.id ? 'Remove' : 'Discard'" severity="danger" text size="small" :disabled="row.saving" @click="remove(row)" />
          <span v-if="row.id && row.upload" class="text-xs text-amber-700 dark:text-amber-400">New picture not saved yet</span>
        </div>
      </div>
    </div>

    <button
      v-if="canAdd"
      type="button"
      class="flex items-center justify-center gap-2 rounded-xl border border-dashed border-surface-300 p-4 text-sm font-medium text-surface-600 transition-colors hover:border-primary-400 hover:text-primary dark:border-surface-600 dark:text-surface-300"
      @click="pick(null)"
    >
      <i class="pi pi-plus"></i>{{ rows.length ? 'Add another QR code' : 'Upload a QR code' }}
    </button>
    <small class="text-surface-500">
      Add one for each bank or e-wallet you accept (up to {{ MAX_QR_CODES }}). The account name shows under each QR so customers can check
      they're paying the right account.
    </small>
    <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" @change="onPicked" />
  </div>
</template>
