import { createRouter, createWebHistory } from 'vue-router'
import auth from '@/router/auth'
import pos from '@/router/pos'
import storefront from '@/router/storefront'
import admin from '@/router/admin'
import { useUser } from '@/stores/user'
import { useShop } from '@/stores/shop'

const router = createRouter({
  history: createWebHistory(import.meta.env.VITE_BASE_URL),
  routes: [
    {
      path: '/',
      name: 'index',
      redirect: { name: 'auth-login' },
      children: [
        ...auth,
        ...pos,
        ...admin,
        {
          path: 'shop/new',
          name: 'shop-create',
          meta: { auth: true, needsShop: false, title: 'Create a shop' },
          component: () => import('@/views/shop/ShopCreate.vue')
        }
      ]
    },
    ...storefront,
    { path: '/:pathMatch(.*)*', redirect: { name: 'index' } }
  ]
})

router.beforeResolve(async (to) => {
  // Customers browsing a storefront never need a staff session
  if (to.meta.public) return
  const isLoggedIn = await useUser().isLoggedIn()

  if (to.meta.auth && !isLoggedIn) return { name: 'auth-login' }
  // A reset link still works while signed in (e.g. resetting from a shared computer)
  if (to.meta.layout === 'auth' && isLoggedIn && to.name !== 'auth-reset-password') return { name: 'store-pos' }
  // The server checks admin rights on every request too; this only keeps others off the screens
  if (to.meta.admin && useUser().current?.role !== 'admin') return { name: 'store-pos' }

  // Every signed-in screen except "create a shop" works inside a shop
  if (to.meta.auth && to.meta.needsShop !== false) {
    try {
      const shop = useShop()
      const shops = await shop.fetch()
      if (!shops.length) return { name: 'shop-create' }
      // Screens limited to some roles bounce everyone else to the register
      if (to.meta.roles && (!shop.current || !to.meta.roles.includes(shop.current.role)))
        return { name: 'store-pos' }
    } catch {
      return { name: 'auth-login' }
    }
  }
})

router.afterEach((to) => {
  if (to.meta.public) return // storefront pages set their own title (the shop's name)
  const appTitle = import.meta.env.VITE_APP_TITLE || 'Connect My Service POS'
  document.title = to.meta.title ? `${to.meta.title} · ${appTitle}` : appTitle
})

export default router
