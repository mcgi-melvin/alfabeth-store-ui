/// <reference types="vite/client" />

import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    layout?: 'auth' | 'store'
    /** Platform admin screens (users.role = 'admin') */
    admin?: boolean
    auth?: boolean
    /** Signed-in screens need a selected shop unless this is false */
    needsShop?: boolean
    /** Shop roles allowed on this screen (any member when unset) */
    roles?: Array<'owner' | 'manager' | 'cashier'>
    /** Public storefront page: no sign-in or shop checks */
    public?: boolean
    title?: string
  }
}

interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string
  readonly VITE_API_URL: string
  readonly VITE_BASE_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
