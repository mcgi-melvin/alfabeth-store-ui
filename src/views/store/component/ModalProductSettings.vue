<script setup lang="ts">
import type { Product } from '@/core/types'
import ProductSettingsDetails from '@/views/store/component/settings/product/ProductSettingsDetails.vue'
import ProductSettingsPrice from '@/views/store/component/settings/product/ProductSettingsPrice.vue'

const visible = defineModel<boolean>('visible', { default: false })
defineProps<{ item: Product }>()
</script>

<template>
  <Dialog v-model:visible="visible" modal class="w-full max-w-lg" dismissable-mask>
    <template #header>
      <div>
        <div class="text-lg font-semibold tracking-tight">{{ item.name }}</div>
        <div v-if="item.barcode" class="font-mono text-xs text-surface-400">{{ item.barcode }}</div>
      </div>
    </template>
    <Tabs value="price">
      <TabList>
        <Tab value="price"><i class="pi pi-tag mr-2"></i>Pricing</Tab>
        <Tab value="details"><i class="pi pi-info-circle mr-2"></i>Details</Tab>
      </TabList>
      <TabPanels class="!px-0">
        <TabPanel value="price"><ProductSettingsPrice :item="item" /></TabPanel>
        <TabPanel value="details"><ProductSettingsDetails :item="item" /></TabPanel>
      </TabPanels>
    </Tabs>
  </Dialog>
</template>
