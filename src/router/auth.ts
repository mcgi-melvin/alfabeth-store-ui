import type { RouteRecordRaw } from 'vue-router'

export default [
  {
    path: 'auth',
    name: 'auth',
    component: () => import('@/views/layout/AuthLayout.vue'),
    redirect: { name: 'auth-login' },
    meta: { layout: 'auth', auth: false },
    children: [
      {
        path: 'login',
        name: 'auth-login',
        meta: { title: 'Sign in' },
        component: () => import('@/views/auth/AuthLogin.vue')
      },
      {
        path: 'register',
        name: 'auth-register',
        meta: { title: 'Create account' },
        component: () => import('@/views/auth/AuthRegister.vue')
      },
      {
        path: 'forgot-password',
        name: 'auth-forgot-password',
        meta: { title: 'Forgot password' },
        component: () => import('@/views/auth/AuthForgotPassword.vue')
      },
      {
        path: 'reset-password',
        name: 'auth-reset-password',
        meta: { title: 'Reset password' },
        component: () => import('@/views/auth/AuthResetPassword.vue')
      }
    ]
  }
] satisfies RouteRecordRaw[]
