import type { RouteRecordRaw } from 'vue-router'

export default [
  {
    path: 'store',
    name: 'store',
    meta: { layout: 'store', auth: true },
    component: () => import('@/views/StoreMain.vue'),
    redirect: { name: 'store-pos' },
    children: [
      {
        path: 'pos',
        name: 'store-pos',
        meta: { title: 'Register' },
        component: () => import('@/views/store/StorePos.vue')
      },
      {
        path: 'orders',
        name: 'store-orders',
        meta: { title: 'Orders' },
        component: () => import('@/views/store/orders/OrderList.vue')
      },
      {
        path: 'orders/:id',
        name: 'store-order-view',
        meta: { title: 'Orders' },
        component: () => import('@/views/store/orders/OrderList.vue')
      },
      {
        path: 'manage/products',
        name: 'manage-products',
        meta: { title: 'Products', roles: ['owner', 'manager'] },
        component: () => import('@/views/manage/ManageProducts.vue')
      },
      {
        path: 'manage/categories',
        name: 'manage-categories',
        meta: { title: 'Categories', roles: ['owner', 'manager'] },
        component: () => import('@/views/manage/ManageCategories.vue')
      },
      {
        path: 'manage/addons',
        name: 'manage-modifiers',
        meta: { title: 'Add-ons', roles: ['owner', 'manager'] },
        component: () => import('@/views/manage/ManageModifiers.vue')
      },
      {
        path: 'manage/customers',
        name: 'manage-customers',
        meta: { title: 'Customers', roles: ['owner', 'manager'] },
        component: () => import('@/views/manage/ManageCustomers.vue')
      },
      {
        path: 'manage/reports',
        name: 'manage-reports',
        meta: { title: 'Reports', roles: ['owner', 'manager'] },
        component: () => import('@/views/manage/ManageReports.vue')
      },
      {
        path: 'manage/activity',
        name: 'manage-activity',
        meta: { title: 'Activity log', roles: ['owner', 'manager'] },
        component: () => import('@/views/manage/ManageActivity.vue')
      },
      {
        path: 'manage/staff',
        name: 'manage-staff',
        meta: { title: 'Staff', roles: ['owner', 'manager'] },
        component: () => import('@/views/manage/ManageStaff.vue')
      },
      {
        path: 'manage/plan',
        name: 'manage-plan',
        meta: { title: 'Plan', roles: ['owner', 'manager'] },
        component: () => import('@/views/manage/ManagePlan.vue')
      },
      {
        path: 'manage/settings',
        name: 'manage-settings',
        meta: { title: 'Shop settings', roles: ['owner'] },
        component: () => import('@/views/manage/ManageSettings.vue')
      },
      {
        path: 'transaction',
        name: 'store-transaction',
        redirect: { name: 'store-transaction-list' },
        children: [
          {
            path: 'list',
            name: 'store-transaction-list',
            meta: { title: 'Transactions' },
            component: () => import('@/views/store/transaction/TransactionList.vue')
          },
          {
            path: ':id',
            name: 'store-transaction-view',
            meta: { title: 'Transactions' },
            component: () => import('@/views/store/transaction/TransactionList.vue')
          }
        ]
      }
    ]
  },
  {
    // Outside the app shell so the receipt page prints without navigation chrome
    path: 'store/transaction/:id/print',
    name: 'store-transaction-view-print',
    meta: { auth: true, title: 'Receipt' },
    component: () => import('@/views/store/transaction/TransactionPrint.vue')
  }
] satisfies RouteRecordRaw[]
