<script setup lang="ts">
import { ref } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import ApiService, { getErrorMessage } from '@/core/ApiService'
import { useToastService } from '@/core/helpers'
import { useStore } from '@/stores/store'
import type { ProductCategory } from '@/core/types'

const store = useStore(),
  confirm = useConfirm(),
  { showToast } = useToastService(),
  categories = ref<ProductCategory[]>([]),
  loading = ref(false),
  editor = ref<{ visible: boolean; saving: boolean; item: ProductCategory | null; name: string; description: string }>({
    visible: false,
    saving: false,
    item: null,
    name: '',
    description: ''
  })

async function load() {
  loading.value = true
  try {
    categories.value = (await ApiService.get<ProductCategory[]>('/categories')).data ?? []
  } catch (e) {
    showToast('error', 'Could not load categories', getErrorMessage(e))
  } finally {
    loading.value = false
  }
}
load()

const open = (item: ProductCategory | null = null) =>
  (editor.value = { visible: true, saving: false, item, name: item?.name ?? '', description: item?.description ?? '' })

async function save() {
  const { item, name, description } = editor.value
  editor.value.saving = true
  try {
    const res = item
      ? await ApiService.put<{ categories: ProductCategory[] }>(`/categories/${item.ID}`, { name, description })
      : await ApiService.post<{ categories: ProductCategory[] }>('/categories', { name, description })
    categories.value = res.data.categories
    store.loaded = false
    editor.value.visible = false
    showToast('success', item ? 'Category saved' : 'Category added', name)
  } catch (e) {
    showToast('error', 'Could not save the category', getErrorMessage(e))
  } finally {
    editor.value.saving = false
  }
}

const remove = (item: ProductCategory) =>
  confirm.require({
    header: 'Delete category?',
    message: item.product_count
      ? `${item.product_count} product(s) in "${item.name}" will become uncategorised. The products themselves are kept.`
      : `"${item.name}" will be deleted.`,
    icon: 'pi pi-trash',
    acceptProps: { label: 'Delete', severity: 'danger' },
    rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
    async accept() {
      try {
        const res = await ApiService.delete<{ categories: ProductCategory[] }>(`/categories/${item.ID}`)
        categories.value = res.data.categories
        store.loaded = false
        showToast('success', 'Category deleted', item.name)
      } catch (e) {
        showToast('error', 'Could not delete the category', getErrorMessage(e))
      }
    }
  })
</script>

<template>
  <div class="flex h-full flex-col gap-4 p-3 md:p-4">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Categories</h1>
        <p class="text-sm text-surface-500">Group products so cashiers can find them faster on the register.</p>
      </div>
      <Button label="Add category" icon="pi pi-plus" @click="open()" />
    </header>

    <section class="panel scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div v-if="loading && !categories.length" class="space-y-2 p-3">
        <Skeleton v-for="n in 6" :key="n" height="3.5rem" border-radius="0.75rem" />
      </div>
      <p v-else-if="!categories.length" class="p-10 text-center text-sm text-surface-400">
        No categories yet.
      </p>
      <ul v-else class="divide-y divide-surface-100 dark:divide-surface-800">
        <li v-for="c in categories" :key="c.ID" class="flex items-center gap-3 px-4 py-3">
          <div class="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-100 text-surface-500 dark:bg-surface-800">
            <i class="pi pi-tag"></i>
          </div>
          <div class="min-w-0 flex-1">
            <div class="font-medium">{{ c.name }}</div>
            <div v-if="c.description" class="truncate text-xs text-surface-500">{{ c.description }}</div>
          </div>
          <span class="text-sm text-surface-500 tabular-nums">
            {{ c.product_count ?? 0 }} {{ Number(c.product_count) === 1 ? 'product' : 'products' }}
          </span>
          <Button icon="pi pi-pencil" text rounded size="small" severity="secondary" :aria-label="`Edit ${c.name}`" @click="open(c)" />
          <Button icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Delete ${c.name}`" @click="remove(c)" />
        </li>
      </ul>
    </section>

    <Dialog
      v-model:visible="editor.visible"
      modal
      :header="editor.item ? 'Edit category' : 'Add category'"
      class="w-full max-w-md"
      dismissable-mask
    >
      <form class="flex flex-col gap-4" @submit.prevent="save">
        <div class="flex flex-col gap-2">
          <label for="c_name" class="text-sm font-medium">Name</label>
          <InputText id="c_name" v-model="editor.name" maxlength="45" required fluid autofocus />
        </div>
        <div class="flex flex-col gap-2">
          <label for="c_desc" class="text-sm font-medium">Description <span class="text-surface-400">(optional)</span></label>
          <Textarea id="c_desc" v-model="editor.description" maxlength="500" rows="3" auto-resize fluid />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <Button label="Cancel" severity="secondary" outlined @click="editor.visible = false" />
          <Button type="submit" label="Save" icon="pi pi-check" :loading="editor.saving" />
        </div>
      </form>
    </Dialog>
  </div>
</template>
