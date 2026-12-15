<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { formatDate, useToastService } from '@/core/helpers'
import { useShop } from '@/stores/shop'
import type { Campaign, CampaignAudience } from '@/core/types'

const props = defineProps<{ tags: string[] }>()

const shop = useShop(),
  confirm = useConfirm(),
  { showToast } = useToastService(),
  allowed = computed(() => !!shop.current?.plan.loyalty),
  campaigns = ref<Campaign[]>([]),
  audience = ref<CampaignAudience>({ who: 'all', days: 60 }),
  count = ref<number | null>(null),
  form = ref({ subject: '', body: '' }),
  sending = ref(false)

const WHO: { value: CampaignAudience['who']; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'inactive', label: "Haven't visited lately" },
  { value: 'regulars', label: 'Regulars' },
  { value: 'new', label: 'New customers' },
  { value: 'birthday', label: 'Birthdays this month' },
  { value: 'tag', label: 'With a tag' }
]

async function loadCampaigns() {
  try {
    campaigns.value = (await ApiService.get<Campaign[]>('/campaigns')).data
  } catch {
    /* the list is a nice-to-have */
  }
}
onMounted(loadCampaigns)

let timer: ReturnType<typeof setTimeout> | undefined
watch(
  audience,
  () => {
    clearTimeout(timer)
    if (!allowed.value) return
    if (audience.value.who === 'tag' && !audience.value.tag) return (count.value = null)
    timer = setTimeout(async () => {
      try {
        count.value = (await ApiService.post<{ count: number }>('/campaigns/audience', { audience: audience.value })).data.count
      } catch {
        count.value = null
      }
    }, 250)
  },
  { deep: true, immediate: true }
)

function send() {
  if (!form.value.subject.trim() || !form.value.body.trim()) return showToast('warn', 'Almost there', 'Add a subject and a message')
  confirm.require({
    header: 'Send this email?',
    message: `It goes to ${count.value ?? 0} customer${count.value === 1 ? '' : 's'} now and can't be taken back.`,
    icon: 'pi pi-send',
    acceptProps: { label: 'Send' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    accept: async () => {
      sending.value = true
      try {
        const res = await ApiService.post<{ message: string }>('/campaigns', { ...form.value, audience: audience.value })
        showToast('success', 'Email on its way', res.data.message)
        form.value = { subject: '', body: '' }
        await loadCampaigns()
        setTimeout(loadCampaigns, 5000)
      } catch (e) {
        showToast('error', 'Could not send', getErrorMessage(e))
      } finally {
        sending.value = false
      }
    }
  })
}

const IDEAS = [
  { subject: 'We miss you!', body: "It's been a while! Drop by this week and show this email for a little treat on us." },
  { subject: 'New on the menu', body: 'We just added something new. Come try it, or order online for pickup or delivery.' },
  { subject: 'Happy birthday!', body: 'Happy birthday from all of us! Visit us this month for your birthday treat.' }
]
</script>

<template>
  <div class="grid items-start gap-4 lg:grid-cols-[1fr_340px]">
    <section class="panel flex flex-col gap-4 p-4 sm:p-5">
      <PlanNotice v-if="!allowed" message="Emailing your customers is part of paid plans." />
      <fieldset class="flex flex-col gap-4" :disabled="!allowed">
        <div class="flex flex-col gap-2">
          <span id="aud_label" class="text-sm font-medium">Send to</span>
          <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="aud_label">
            <Button
              v-for="w in WHO"
              :key="w.value"
              :label="w.label"
              size="small"
              rounded
              role="radio"
              :aria-checked="audience.who === w.value"
              :severity="audience.who === w.value ? undefined : 'secondary'"
              :outlined="audience.who !== w.value"
              :disabled="w.value === 'tag' && !props.tags.length"
              @click="audience.who = w.value"
            />
          </div>
          <div v-if="audience.who === 'inactive'" class="flex items-center gap-2 text-sm">
            Not seen in
            <Select v-model="audience.days" :options="[30, 60, 90, 180]" aria-label="Days" class="w-28">
              <template #value="{ value }">{{ value }} days</template>
              <template #option="{ option }">{{ option }} days</template>
            </Select>
          </div>
          <Select v-if="audience.who === 'tag'" v-model="audience.tag" :options="props.tags" placeholder="Choose a tag" class="w-56" aria-label="Tag" />
          <p class="text-sm" :class="count ? 'text-surface-600 dark:text-surface-300' : 'text-amber-700 dark:text-amber-400'">
            <i class="pi pi-users mr-1 text-xs"></i>
            <template v-if="count === null">…</template>
            <template v-else-if="count">{{ count }} customer{{ count === 1 ? '' : 's' }} will get this</template>
            <template v-else>No one yet. Only customers who said yes to offers and gave an email are emailed.</template>
          </p>
        </div>

        <div class="flex flex-col gap-2">
          <label for="cmp_subject" class="text-sm font-medium">Subject</label>
          <InputText id="cmp_subject" v-model="form.subject" maxlength="150" fluid />
        </div>
        <div class="flex flex-col gap-2">
          <label for="cmp_body" class="text-sm font-medium">Message</label>
          <Textarea id="cmp_body" v-model="form.body" maxlength="3000" rows="6" auto-resize fluid />
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="idea in IDEAS"
              :key="idea.subject"
              type="button"
              class="rounded-full border border-surface-200 px-2.5 py-1 text-xs text-surface-600 hover:border-primary-300 hover:text-primary dark:border-surface-700 dark:text-surface-300"
              @click="form = { ...idea }"
            >
              {{ idea.subject }}
            </button>
          </div>
          <p class="text-xs text-surface-500">
            Starts with “Hi &lt;first name&gt;,” and ends with a button to your shop page and an unsubscribe link. Up to 3 emails a day.
          </p>
        </div>
        <div class="flex justify-end">
          <Button label="Send email" icon="pi pi-send" :loading="sending" :disabled="!count" @click="send" />
        </div>
      </fieldset>
    </section>

    <aside class="panel flex flex-col gap-2 p-4 sm:p-5">
      <h3 class="font-semibold">Sent</h3>
      <p v-if="!campaigns.length" class="text-sm text-surface-500">Nothing sent yet.</p>
      <ul v-else class="flex flex-col divide-y divide-surface-100 dark:divide-surface-800">
        <li v-for="c in campaigns" :key="c.ID" class="py-2 text-sm">
          <div class="font-medium">{{ c.subject }}</div>
          <div class="text-xs text-surface-500">
            {{ c.audience }} · {{ c.status === 'sending' ? `sending ${c.sent}/${c.recipients}` : `${c.sent} sent` }} · {{ formatDate(c.date_created) }}
          </div>
        </li>
      </ul>
    </aside>
  </div>
</template>
