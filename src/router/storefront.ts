import type { RouteRecordRaw } from 'vue-router'

export default [
  {
    path: '/s/:slug',
    component: () => import('@/views/storefront/StorefrontLayout.vue'),
    meta: { public: true },
    children: [
      {
        path: '',
        name: 'shop-front',
        meta: { public: true },
        component: () => import('@/views/storefront/StorefrontHome.vue')
      },
      {
        path: 'checkout',
        name: 'shop-checkout',
        meta: { public: true },
        component: () => import('@/views/storefront/StorefrontCheckout.vue')
      },
      {
        path: 'account',
        name: 'shop-account',
        meta: { public: true },
        component: () => import('@/views/storefront/StorefrontAccount.vue')
      },
      {
        path: 'order/:token',
        name: 'shop-order',
        meta: { public: true },
        component: () => import('@/views/storefront/StorefrontOrder.vue')
      }
    ]
  },
  {
    path: '/u/:token',
    name: 'unsubscribe',
    meta: { public: true },
    component: () => import('@/views/storefront/UnsubscribePage.vue')
  },
  {
    path: '/r/:token',
    name: 'public-receipt',
    meta: { public: true },
    component: () => import('@/views/storefront/PublicReceipt.vue')
  }
] satisfies RouteRecordRaw[]
