<script setup lang="ts">
import { ref, watch } from 'vue'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import type { CustomerDetail, CustomerSummary } from '@/core/types'

/**
 * Add a customer (register and customer list) or edit one (customer list).
 * quick: just name and mobile number, for the register.
 */
const visible = defineModel<boolean>('visible', { default: false })
const props = defineProps<{ customer?: CustomerDetail | null; quick?: boolean; initialName?: string }>()
const emit = defineEmits<{ saved: [customer: CustomerSummary | null] }>()

const blank = () => ({ name: '', phone: '', email: '', birthday: '', address: '', landmark: '', note: '', tags: '' })
const form = ref(blank()),
  saving = ref(false),
  error = ref('')

watch(visible, (open) => {
  if (!open) return
  error.value = ''
  const c = props.customer
  form.value = c
    ? { name: c.name, phone: c.phone, email: c.email ?? '', birthday: c.birthday ?? '', address: c.address ?? '', landmark: c.landmark ?? '', note: c.note ?? '', tags: c.tags.join(', ') }
    : { ...blank(), ...(/^[\d+\s()-]+$/.test(props.initialName ?? '') ? { phone: props.initialName ?? '' } : { name: props.initialName ?? '' }) }
})

async function save() {
  error.value = ''
  if (!form.value.name.trim()) return (error.value = "Enter the customer's name")
  if (form.value.phone.replace(/\D/g, '').length < 7) return (error.value = 'Enter a mobile number')
  saving.value = true
  try {
    const body = props.quick ? { name: form.value.name, phone: form.value.phone, birthday: form.value.birthday } : form.value
    if (props.customer) {
      await ApiService.put(`/customers/${props.customer.ID}`, body)
      emit('saved', null)
    } else {
      const res = await ApiService.post<{ customer: CustomerSummary }>('/customers', body)
      emit('saved', res.data.customer)
    }
    visible.value = false
  } catch (e) {
    error.value = getErrorMessage(e, 'Could not save the customer')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Dialog v-model:visible="visible" modal :header="customer ? 'Edit customer' : 'New customer'" class="w-full max-w-lg" :draggable="false">
    <form class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-2">
          <label for="cu_name" class="text-sm font-medium">Name</label>
          <InputText id="cu_name" v-model="form.name" maxlength="100" autocomplete="off" autofocus fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="cu_phone" class="text-sm font-medium">Mobile number</label>
          <InputText id="cu_phone" v-model="form.phone" maxlength="40" type="tel" inputmode="tel" placeholder="0917 123 4567" autocomplete="off" fluid />
        </div>
      </div>
      <div class="grid gap-4" :class="quick ? '' : 'sm:grid-cols-2'">
        <div v-if="!quick" class="flex flex-col gap-2">
          <label for="cu_email" class="text-sm font-medium">Email <span class="font-normal text-surface-400">(optional)</span></label>
          <InputText id="cu_email" v-model="form.email" type="email" maxlength="100" autocomplete="off" fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="cu_bday" class="text-sm font-medium">Birthday <span class="font-normal text-surface-400">(optional)</span></label>
          <InputText id="cu_bday" v-model="form.birthday" type="date" fluid />
        </div>
      </div>
      <template v-if="!quick">
        <div class="flex flex-col gap-2">
          <label for="cu_address" class="text-sm font-medium">Address <span class="font-normal text-surface-400">(optional)</span></label>
          <InputText id="cu_address" v-model="form.address" maxlength="255" fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="cu_tags" class="text-sm font-medium">Tags <span class="font-normal text-surface-400">(comma separated, e.g. VIP, Wholesale)</span></label>
          <InputText id="cu_tags" v-model="form.tags" maxlength="255" fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="cu_note" class="text-sm font-medium">Note <span class="font-normal text-surface-400">(only staff see this)</span></label>
          <Textarea id="cu_note" v-model="form.note" maxlength="500" rows="2" auto-resize placeholder="e.g. Allergic to peanuts · suki since 2020" fluid />
        </div>
      </template>
      <Message v-if="error" severity="error" size="small" icon="pi pi-exclamation-circle">{{ error }}</Message>
      <div class="flex justify-end gap-2">
        <Button label="Cancel" severity="secondary" outlined @click="visible = false" />
        <Button type="submit" :label="customer ? 'Save' : 'Add customer'" icon="pi pi-check" :loading="saving" />
      </div>
    </form>
  </Dialog>
</template>
