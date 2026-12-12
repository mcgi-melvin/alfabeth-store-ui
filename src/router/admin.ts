import type { RouteRecordRaw } from 'vue-router'

/** Platform admin: every shop and account (users.role = 'admin') */
export default [
  {
    path: 'admin',
    name: 'admin',
    meta: { auth: true, needsShop: false, admin: true },
    component: () => import('@/views/admin/AdminLayout.vue'),
    redirect: { name: 'admin-overview' },
    children: [
      { path: 'overview', name: 'admin-overview', meta: { title: 'Admin' }, component: () => import('@/views/admin/AdminOverview.vue') },
      { path: 'shops', name: 'admin-shops', meta: { title: 'Shops · Admin' }, component: () => import('@/views/admin/AdminShops.vue') },
      { path: 'shops/:id', name: 'admin-shop', meta: { title: 'Shop · Admin' }, component: () => import('@/views/admin/AdminShop.vue') },
      { path: 'users', name: 'admin-users', meta: { title: 'Accounts · Admin' }, component: () => import('@/views/admin/AdminUsers.vue') },
      { path: 'plans', name: 'admin-plans', meta: { title: 'Plans · Admin' }, component: () => import('@/views/admin/AdminPlans.vue') },
      { path: 'payments', name: 'admin-payments', meta: { title: 'Plan payments · Admin' }, component: () => import('@/views/admin/AdminPayments.vue') },
      { path: 'log', name: 'admin-log', meta: { title: 'Admin log' }, component: () => import('@/views/admin/AdminLog.vue') }
    ]
  }
] satisfies RouteRecordRaw[]
