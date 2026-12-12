<script setup lang="ts">
import { computed, ref } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { useShop } from '@/stores/shop'
import { useUser } from '@/stores/user'
import type { ShopMember, ShopRole } from '@/core/types'
import PlanNotice from '@/components/PlanNotice.vue'

const shop = useShop(),
  user = useUser(),
  confirm = useConfirm(),
  { showToast } = useToastService(),
  members = ref<ShopMember[]>([]),
  loading = ref(false),
  invite = ref<{ visible: boolean; saving: boolean; user: string; role: ShopRole }>({
    visible: false,
    saving: false,
    user: '',
    role: 'cashier'
  })

const roleOptions = [
  { label: 'Manager', value: 'manager', help: 'Can sell, manage products and categories, and see reports.' },
  { label: 'Cashier', value: 'cashier', help: 'Can use the register and see transactions.' }
]
const roleSeverity = (role: ShopRole) => (role === 'owner' ? 'contrast' : role === 'manager' ? 'info' : 'secondary')
const fullName = (m: ShopMember) => `${m.first_name} ${m.last_name}`.trim() || m.username

async function load() {
  loading.value = true
  try {
    members.value = (await ApiService.get<ShopMember[]>('/shop/members')).data ?? []
  } catch (e) {
    showToast('error', 'Could not load staff', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
load()

async function addMember() {
  invite.value.saving = true
  try {
    const res = await ApiService.post<{ message: string; members: ShopMember[] }>('/shop/members', {
      user: invite.value.user,
      role: invite.value.role
    })
    members.value = res.data.members
    invite.value.visible = false
    showToast('success', 'Staff member added', invite.value.user)
  } catch (e) {
    showToast('error', 'Could not add', getErrorMessage(e))
  } finally {
    invite.value.saving = false
  }
}

async function changeRole(member: ShopMember, role: ShopRole) {
  try {
    const res = await ApiService.put<{ members: ShopMember[] }>(`/shop/members/${member.user_id}`, { role })
    members.value = res.data.members
    showToast('success', 'Role updated', `${fullName(member)} is now a ${role}`)
  } catch (e) {
    showToast('error', 'Could not change the role', getErrorMessage(e))
    await load()
  }
}

const remove = (member: ShopMember) =>
  confirm.require({
    header: 'Remove from shop?',
    message: `${fullName(member)} will lose access to ${shop.current?.name}. Their account and past sales are kept.`,
    icon: 'pi pi-user-minus',
    acceptProps: { label: 'Remove', severity: 'danger' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    async accept() {
      try {
        const res = await ApiService.delete<{ members: ShopMember[] }>(`/shop/members/${member.user_id}`)
        members.value = res.data.members
        showToast('success', 'Removed', fullName(member))
      } catch (e) {
        showToast('error', 'Could not remove', getErrorMessage(e))
      }
    }
  })

const atStaffLimit = computed(() => {
  const max = shop.current?.plan.max_staff
  return max !== null && max !== undefined && !loading.value && members.value.filter((m) => m.role !== 'owner').length >= max
})
</script>

<template>
  <div class="flex h-full flex-col gap-4 p-3 md:p-4">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Staff</h1>
        <p class="text-sm text-surface-500">People who can sign in to {{ shop.current?.name }}.</p>
      </div>
      <Button
        v-if="shop.isOwner"
        :disabled="atStaffLimit"
        label="Add staff"
        icon="pi pi-user-plus"
        @click="invite = { visible: true, saving: false, user: '', role: 'cashier' }"
      />
    </header>

    <PlanNotice
      v-if="atStaffLimit && shop.current"
      :message="shop.current.plan.max_staff === 0
        ? `The ${shop.current.plan.name} plan doesn't include staff accounts.`
        : `The ${shop.current.plan.name} plan allows ${shop.current.plan.max_staff} staff ${shop.current.plan.max_staff === 1 ? 'member' : 'members'} besides the owner.`"
    />
    <Message v-if="!shop.isOwner" severity="info" size="small" icon="pi pi-info-circle">
      Only the shop owner can add or remove staff.
    </Message>

    <section class="panel scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div v-if="loading && !members.length" class="space-y-2 p-3">
        <Skeleton v-for="n in 3" :key="n" height="3.5rem" border-radius="0.75rem" />
      </div>
      <ul v-else class="divide-y divide-surface-100 dark:divide-surface-800">
        <li v-for="m in members" :key="m.user_id" class="flex flex-wrap items-center gap-3 px-4 py-3">
          <Avatar
            :label="(m.first_name?.[0] ?? m.username[0] ?? '?').toUpperCase()"
            shape="circle"
            class="!bg-primary-100 !font-semibold !text-primary-800 dark:!bg-primary-500/20 dark:!text-primary-200"
          />
          <div class="min-w-0 flex-1">
            <div class="font-medium">
              {{ fullName(m) }}
              <span v-if="m.user_id === user.current?.ID" class="text-xs text-surface-400">(you)</span>
            </div>
            <div class="truncate text-xs text-surface-500">@{{ m.username }} · {{ m.email }}</div>
          </div>
          <template v-if="shop.isOwner && m.role !== 'owner'">
            <Select
              :model-value="m.role"
              :options="roleOptions"
              option-label="label"
              option-value="value"
              size="small"
              class="w-32"
              :aria-label="`Role for ${fullName(m)}`"
              @update:model-value="(role: ShopRole) => changeRole(m, role)"
            />
            <Button icon="pi pi-user-minus" text rounded size="small" severity="danger" :aria-label="`Remove ${fullName(m)}`" @click="remove(m)" />
          </template>
          <Tag v-else :value="m.role" :severity="roleSeverity(m.role)" class="capitalize" />
        </li>
      </ul>
    </section>

    <Dialog v-model:visible="invite.visible" modal header="Add staff" class="w-full max-w-md" dismissable-mask>
      <form class="flex flex-col gap-4" @submit.prevent="addMember">
        <p class="text-sm text-surface-500">
          They need a Connect My Service POS account first. Ask them to sign up, then enter their username or email here.
        </p>
        <div class="flex flex-col gap-2">
          <label for="m_user" class="text-sm font-medium">Username or email</label>
          <IconField>
            <InputIcon class="pi pi-user" />
            <InputText id="m_user" v-model="invite.user" required fluid autofocus autocomplete="off" />
          </IconField>
        </div>
        <div class="flex flex-col gap-2">
          <span class="text-sm font-medium">Role</span>
          <label
            v-for="option in roleOptions"
            :key="option.value"
            class="flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors"
            :class="invite.role === option.value ? 'border-primary-400 bg-primary-50 dark:bg-primary-500/10' : 'border-surface-200 dark:border-surface-700'"
          >
            <RadioButton v-model="invite.role" :value="option.value" name="m_role" class="mt-0.5" />
            <span>
              <span class="block text-sm font-medium">{{ option.label }}</span>
              <span class="block text-xs text-surface-500">{{ option.help }}</span>
            </span>
          </label>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <Button label="Cancel" severity="secondary" outlined @click="invite.visible = false" />
          <Button type="submit" label="Add to shop" icon="pi pi-check" :loading="invite.saving" />
        </div>
      </form>
    </Dialog>
  </div>
</template>
