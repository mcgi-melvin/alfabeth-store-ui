<script setup lang="ts">
import BrandMark from '@/components/BrandMark.vue'
import ColorModeToggle from '@/components/ColorModeToggle.vue'
</script>

<template>
    <section class="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
        <aside class="relative hidden overflow-hidden lg:block">
            <div class="relative flex h-full flex-col justify-between p-10 bg-blue-900 text-white">
                <BrandMark with-name class="[&_.text-surface-500]:text-white/70" />
                <div>

                </div>
                <div class="max-w-md">
                    <h2 class="text-3xl font-semibold tracking-tight">Ring up sales in seconds.</h2>
                    <p class="mt-3 text-white/75">
                        Scan or search products, take payment and print receipts from one screen.
                    </p>
                </div>
            </div>
        </aside>

        <div class="relative flex items-center justify-center px-6 py-12">
            <ColorModeToggle class="!absolute top-4 right-4" />
            <div class="w-full max-w-sm">
                <BrandMark class="mb-10 lg:hidden" with-name />
                <RouterView />
            </div>
        </div>
    </section>
</template>
