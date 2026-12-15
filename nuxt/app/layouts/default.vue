<script setup lang="ts">
import {
  CONTACT_EMAIL,
  SOCIAL_X_HANDLE,
  SOCIAL_X_URL,
  contactHref,
} from '~~/shared/content/site-contact'

const { locale, setLocale, pick } = useLang()

/**
 * The footer is where Waffo's reviewer looks for a real reporting channel.
 * With no mailbox configured we render nothing rather than a made-up address;
 * the legal documents fall back to the support ticket system until then.
 * The X account is a second monitored channel, not six unmonitored placeholders
 * — the Waffo TOS template explicitly prefers fewer real channels.
 */
const contactMail = contactHref()
const contactLabel = CONTACT_EMAIL
const socialXUrl = SOCIAL_X_URL
const socialXHandle = SOCIAL_X_HANDLE

const colorMode = useColorMode()
const route = useRoute()
const switchLocalePath = useSwitchLocalePath()

/**
 * Every internal link on this layout goes through `localePath`.
 *
 * The zh pages are a real mirror at `/zh/...`, and `detectBrowserLanguage` is
 * off — so a bare `to="/tools"` on a zh page sends the reader to the English
 * catalogue with no way back. That was true of the whole layout: the sidebar,
 * the footer and the drawer all dropped the prefix, which made the Chinese
 * build navigable only by editing the URL.
 */
const localePath = useLocalePath()

/**
 * Landing back where you were is the whole point of `next`.
 *
 * The topbar and the drawer both linked to a bare `/sign-in`, so every
 * sign-in dropped the reader on the homepage. On the zh mirror that meant
 * the *English* homepage — the one place a Chinese reader has no way back
 * from without editing the URL. Carry `route.fullPath` instead, and when the
 * reader is already on the sign-in page, send them to the homepage in the
 * language they are reading.
 */
const signInLink = computed(() => {
  const here = route.fullPath
  const onSignIn = here === '/sign-in' || here.startsWith('/sign-in?') || here === '/zh/sign-in' || here.startsWith('/zh/sign-in?')
  return localePath({ path: '/sign-in', query: { next: onSignIn ? localePath('/') : here } })
})

/**
 * Markup mirrors the live site one-for-one: `shell` > `sidebar` + `main` >
 * `topbar` + content + `footer`. The class names are the original ones, and
 * the rules that style them come from legacy.css — so the rail width, the
 * 56px topbar, the 15.5rem sidebar and the sticky behaviour are the site's
 * own numbers rather than re-derived Tailwind approximations.
 */
const navGroups = computed(() => [
  {
    label: pick('浏览', 'Browse'),
    items: [
      { label: pick('发现', 'Discover'), to: '/', icon: 'compass' },
      { label: pick('产品', 'Products'), to: '/products', icon: 'layout-grid' },
      { label: pick('应用', 'Apps'), to: '/apps', icon: 'layout-grid' },
      { label: pick('分类', 'Categories'), to: '/categories', icon: 'shapes' },
      { label: pick('工具', 'Tools'), to: '/tools', icon: 'sparkles' },
      { label: pick('定价', 'Pricing'), to: '/pricing', icon: 'credit-card' },
      { label: 'Billboard', to: '/billboard', icon: 'megaphone' },
      { label: pick('SEO 诊断', 'SEO check'), to: '/seo-check', icon: 'gauge' },
      { label: pick('周榜', 'Weekly'), to: '/weekly', icon: 'trophy' },
      { label: pick('最新收录', 'Just added'), to: '/just-added', icon: 'activity' },
    ],
  },
  {
    label: pick('更多', 'More'),
    items: [
      // Blog is deliberately not linked: the source's two posts are demo
      // content, not this site's writing. The page still exists at /blog so it
      // can be switched on once there is something real to publish.
      { label: pick('提交产品', 'Submit a product'), to: '/submit', icon: 'plus' },
      { label: pick('提交应用', 'Submit an app'), to: '/apps/submit', icon: 'plus' },
      { label: pick('深度文章', 'Spotlights'), to: '/spotlights', icon: 'file-text' },
      // `git-compare` is not in the sprite, so this rendered an empty glyph for
      // as long as the item has existed. `arrow-up-right` is what the item
      // means anyway: the other platforms, seen from here.
      { label: pick('发布平台对比', 'Alternatives'), to: '/alternatives', icon: 'arrow-up-right' },
      { label: pick('我的提交', 'My submissions'), to: '/settings/submissions', icon: 'inbox' },
    ],
  },
])

/**
 * Compare against the locale-less path: under `prefix_except_default` the zh
 * routes carry a /zh prefix, and the raw `route.path` would never match the
 * `to` values above — which silently dropped the active state on every zh page.
 */
function isActive(to: string) {
  const path = locale.value === 'zh'
    ? (route.path.replace(/^\/zh(?=\/|$)/, '') || '/')
    : route.path
  if (to === '/') return path === '/'
  return path === to || path.startsWith(`${to}/`)
}

const drawerOpen = ref(false)
const drawerRoot = ref<HTMLElement | null>(null)
const drawerTrigger = ref<HTMLButtonElement | null>(null)
const searchOpen = useState('directory-search-open', () => false)
const launchHome = computed(() => ['/', '/zh', '/zh/'].includes(route.path))
let previousBodyOverflow = ''
let drawerRestoreFocus: HTMLElement | null = null

watch(() => route.fullPath, () => {
  drawerOpen.value = false
  searchOpen.value = false
})

/** Keep the mobile drawer modal to keyboard and touch users, not just visually. */
watch(drawerOpen, async (isOpen) => {
  if (!import.meta.client) return

  if (isOpen) {
    drawerRestoreFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : drawerTrigger.value
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    await nextTick()
    const first = drawerFocusableElements()[0]
    ;(first ?? drawerRoot.value)?.focus()
    return
  }

  document.body.style.overflow = previousBodyOverflow
  const target = drawerRestoreFocus
  drawerRestoreFocus = null
  await nextTick()
  if (target?.isConnected) target.focus()
})

function drawerFocusableElements(): HTMLElement[] {
  return Array.from(
    drawerRoot.value?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? [],
  ).filter((element) => element.getClientRects().length > 0 && !element.hasAttribute('disabled'))
}

function onDrawerKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    drawerOpen.value = false
    return
  }

  if (event.key !== 'Tab') return
  const focusable = drawerFocusableElements()
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement

  if (!first || !last) {
    event.preventDefault()
    drawerRoot.value?.focus()
  } else if (event.shiftKey && (active === first || active === drawerRoot.value || !drawerRoot.value?.contains(active))) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || active === drawerRoot.value || !drawerRoot.value?.contains(active))) {
    event.preventDefault()
    first.focus()
  }
}

const isDark = computed(() => colorMode.value === 'dark')

/**
 * The footer's category column.
 *
 * The eight slugs are an editorial choice and stay fixed — this is not "list
 * every category". What changes is where the *labels* come from: they used to
 * be eight hard-coded `pick()` pairs, which meant a renamed category left a
 * stale name here and a tombstoned one left a link to a 404. Reading the live
 * list fixes both, and a slug the operator removed simply drops out instead of
 * pointing at a page that no longer exists.
 */
const { categories: liveCategories } = useDirectoryMeta()
const overrides = useOverrides()
const FOOTER_CATS = ['chatbots', 'coding', 'image', 'video', 'audio', 'writing', 'productivity', 'research']
const footerCats = computed(() =>
  FOOTER_CATS.map((slug) => categoryBySlug(slug, liveCategories.value))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((c) => ({
      label: localizeCategory(c, locale.value).name,
      to: `/categories/${c.slug}`,
    })),
)

type FooterLink = { label: string; to: string; hash?: string }

const footerCols = computed<{ title: string; links: FooterLink[] }[]>(() => [
  {
    title: pick('目录', 'Directory'),
    links: [
      { label: pick('产品', 'Products'), to: '/products' },
      { label: pick('应用', 'Apps'), to: '/apps' },
      { label: pick('分类', 'Categories'), to: '/categories' },
      { label: pick('工具', 'Tools'), to: '/tools' },
      { label: pick('SEO 诊断', 'SEO check'), to: '/seo-check' },
      { label: pick('周榜', 'Weekly'), to: '/weekly' },
      { label: pick('最新收录', 'Just added'), to: '/just-added' },
    ],
  },
  {
    title: pick('资源', 'Resources'),
    links: [
      { label: pick('定价', 'Pricing'), to: '/pricing' },
      { label: pick('发布平台对比', 'Alternatives'), to: '/alternatives' },
      { label: pick('深度文章', 'Spotlights'), to: '/spotlights' },
      { label: 'Billboard', to: '/billboard' },
      { label: pick('投放', 'Advertise'), to: '/advertise' },
      { label: pick('目录数字', 'Directory numbers'), to: '/stats' },
      { label: pick('提交产品', 'Submit a product'), to: '/submit' },
      { label: pick('提交应用', 'Submit an app'), to: '/apps/submit' },
      { label: pick('我的提交', 'My submissions'), to: '/settings/submissions' },
      // Rules and FAQ come before the legal pages: they are what a seller reads
      // before paying, and both answer questions the policies only define.
      { label: pick('排名与收录规则', 'Ranking rules'), to: '/rules' },
      { label: pick('常见问答', 'Questions'), to: '/faq' },
      { label: pick('隐私政策', 'Privacy Policy'), to: '/privacy-policy' },
      { label: pick('服务条款', 'Terms of Service'), to: '/terms-of-service' },
      { label: pick('可接受使用政策', 'Acceptable Use Policy'), to: '/terms-of-service', hash: 'acceptable-use' },
      { label: pick('举报与申诉', 'Report & appeal'), to: '/terms-of-service', hash: 'reporting' },
      { label: pick('本站不生成内容', 'This site does not generate content'), to: '/terms-of-service', hash: 'no-generative-features' },
    ],
  },
  {
    title: pick('热门分类', 'Popular categories'),
    links: footerCats.value,
  },
  {
    title: pick('热门产品', 'Popular products'),
    // Fixed editorial set, same idea as the category column: a hidden listing
    // answers 410, so the link drops out instead of staying clickable.
    links: [
      { label: 'Claude', to: '/products/claude' },
      { label: 'Consensus', to: '/products/consensus' },
      { label: 'Perplexity', to: '/products/perplexity' },
      { label: 'Replit', to: '/products/replit' },
      { label: 'Jasper', to: '/products/jasper' },
      { label: 'Pika', to: '/products/pika' },
    ].filter((link) => !overrides.value.hidden.includes(link.to.replace('/products/', ''))),
  },
])

/**
 * The AUP anchors live on the terms page instead of on new routes: no new
 * URL, no sitemap change, and the policy stays one document that cannot drift
 * out of sync with the terms it belongs to. localePath() adds the /zh prefix,
 * then the hash is appended to the resolved path.
 */
function linkHref(link: FooterLink): string {
  const path = localePath(link.to)
  return link.hash ? `${path}#${link.hash}` : String(path)
}

/**
 * Resolved during SSR, not after hydration.
 *
 * This used to run in `onMounted` on the theory that the two states rendered
 * the same markup and only the label changed. They do not: signed out is a
 * `Sign In` link, signed in is an account button with a menu. Waiting until
 * hydration meant a signed-in visitor was shown "Sign In" on first paint and
 * then had it swapped out — a visible flash of the wrong state, on every page.
 *
 * The lookup is an internal `useRequestFetch` call, not a network round trip,
 * so it costs a cookie read and an HMAC verify. The settings layout already
 * resolves its session this way for the same reason.
 */
const { user: me, ensure: ensureSession, signOut } = useSession()
await ensureSession()

/**
 * The account menu in the topbar.
 *
 * The live site had no signed-in state at all — it was static — so this is new
 * surface rather than a port. Three decisions worth keeping:
 *
 * - It is a real `<button aria-expanded>` plus a menu, not a `<details>`, so
 *   screen readers announce "expanded/collapsed" instead of "group".
 * - A document listener closes it. Without one the menu survives a click on the
 *   page behind it, which reads as a stuck overlay.
 * - The initial is a fallback, not a placeholder: Google avatar URLs 404 often
 *   enough that a letter beats a broken image.
 */
const userMenuOpen = ref(false)
const userMenuRoot = ref<HTMLElement | null>(null)
const avatarBroken = ref(false)

const initial = computed(() =>
  (me.value?.name || me.value?.email || 'U').trim().charAt(0).toUpperCase() || 'U',
)

const avatarUrl = computed(() => (avatarBroken.value ? '' : me.value?.picture || ''))
watch(avatarUrl, () => {
  avatarBroken.value = false
})

function onDocumentClick(event: MouseEvent) {
  if (!userMenuOpen.value) return
  const root = userMenuRoot.value
  if (root && !root.contains(event.target as Node)) userMenuOpen.value = false
}

function onDocumentKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    userMenuOpen.value = false
    drawerOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKey)
  if (drawerOpen.value) document.body.style.overflow = previousBodyOverflow
})

function onSignOut() {
  userMenuOpen.value = false
  if (!window.confirm(pick('确定要退出登录吗？', 'Sign out of your account?'))) return
  signOut(localePath('/'))
}

/** A menu left open across a navigation would hover over the new page. */
watch(() => route.fullPath, () => {
  userMenuOpen.value = false
})
</script>

<template>
  <IconSprite />

  <BlackFridayBar :inert="drawerOpen" />

  <div class="shell shell--topnav" :class="{ 'home-shell': launchHome }">
    <!-- ── Left rail ─────────────────────────────────────────────────────── -->
    <aside class="sidebar" :inert="drawerOpen">
      <div class="sidebar__brand">
        <NuxtLink class="brand" :to="localePath('/')">
          <img src="/assets/img/brand/logo.png" alt="DirTool" width="28" height="28" >
          <span>DirTool</span>
        </NuxtLink>
      </div>

      <div class="sidebar__body">
        <nav class="sidebar__nav">
          <div v-for="group in navGroups" :key="group.label" class="nav-group">
            <p class="nav-group__label">{{ group.label }}</p>
            <ul class="nav-list">
              <li v-for="item in group.items" :key="item.to">
                <NuxtLink
                  class="nav-item"
                  :class="{ 'is-active': isActive(item.to) }"
                  :to="localePath(item.to)"
                  :aria-current="isActive(item.to) ? 'page' : undefined"
                >
                  <Icon :name="item.icon" />
                  {{ item.label }}
                </NuxtLink>
              </li>
            </ul>
          </div>
        </nav>

        <div class="sidebar__promo">
          <p>{{ pick('做了个好东西？', 'Built something great?') }}</p>
          <p>{{ pick('提交你的产品，触达正在寻找它的人。', 'Submit your product and reach people looking for it.') }}</p>
          <NuxtLink class="btn btn--primary" :to="localePath('/submit')">
            <Icon name="plus" />
            {{ pick('提交', 'Submit') }}
          </NuxtLink>
        </div>
      </div>
    </aside>

    <!-- ── Main column ───────────────────────────────────────────────────── -->
    <div class="main" :inert="drawerOpen">
      <header class="topbar">
        <div class="topbar__inner">
          <button
            ref="drawerTrigger"
            class="icon-btn topbar__toggle"
            type="button"
            aria-haspopup="dialog"
            aria-controls="drawer-root"
            :aria-expanded="drawerOpen"
            :aria-label="drawerOpen ? pick('关闭菜单', 'Close menu') : pick('打开菜单', 'Open menu')"
            :title="drawerOpen ? pick('关闭菜单', 'Close menu') : pick('打开菜单', 'Open menu')"
            @click="drawerOpen = true"
          >
            <Icon name="panel-left" :size="20" />
          </button>

          <div class="topbar__logo">
            <NuxtLink class="brand" :to="localePath('/')">
              <img src="/assets/img/brand/logo.png" alt="DirTool" width="28" height="28" >
              <span>DirTool</span>
            </NuxtLink>
          </div>

          <div class="topbar__search-wrap">
            <button
              class="search-trigger"
              type="button"
              :aria-label="pick('搜索产品…', 'Search products…')"
              @click="searchOpen = true"
            >
              <Icon name="search" />
              <span>{{ pick('搜索产品…', 'Search products…') }}</span>
              <kbd>⌘K</kbd>
            </button>
          </div>

          <nav v-if="!launchHome" class="topbar__nav" :aria-label="pick('主导航', 'Primary')">
            <NuxtLink class="topbar__link" :to="localePath('/')">{{ pick('发现', 'Discover') }}</NuxtLink>
            <NuxtLink class="topbar__link" :to="localePath('/products')">{{ pick('产品', 'Products') }}</NuxtLink>
            <NuxtLink class="topbar__link" :to="localePath('/apps')">{{ pick('应用', 'Apps') }}</NuxtLink>
            <NuxtLink class="topbar__link" :to="localePath('/tools')">{{ pick('工具', 'Tools') }}</NuxtLink>
            <NuxtLink class="topbar__link" :to="localePath('/weekly')">{{ pick('周榜', 'Weekly') }}</NuxtLink>
            <NuxtLink class="topbar__link" :to="localePath('/seo-check')">{{ pick('SEO 诊断', 'SEO check') }}</NuxtLink>
            <NuxtLink class="topbar__link" :to="localePath('/alternatives')">{{ pick('替代品', 'Alternatives') }}</NuxtLink>
            <NuxtLink class="topbar__link topbar__link--spotlight" :to="localePath('/spotlights')">{{ pick('深度文章', 'Spotlights') }}</NuxtLink>
            <NuxtLink class="topbar__link topbar__link--billboard" :to="localePath('/billboard')">Billboard</NuxtLink>
            <NuxtLink class="topbar__link" :to="localePath('/pricing')">{{ pick('定价', 'Pricing') }}</NuxtLink>
          </nav>

          <div class="topbar__actions">
            <NuxtLink class="btn btn--primary topbar__submit" :to="localePath('/submit')">
              <Icon name="plus" />
              {{ pick('提交', 'Submit') }}
            </NuxtLink>

            <div class="topbar__extras">
              <NuxtLink
                class="icon-btn"
                :to="switchLocalePath(locale === 'zh' ? 'en' : 'zh')"
                :hreflang="locale === 'zh' ? 'en' : 'zh-Hans'"
                :aria-label="pick('切换语言', 'Switch language')"
                :title="locale === 'zh' ? 'English' : '中文'"
                @click.prevent="setLocale(locale === 'zh' ? 'en' : 'zh')"
              >
                <Icon name="globe" :size="16" />
                <span class="sr-only">{{ pick('切换语言', 'Switch language') }}</span>
              </NuxtLink>

              <ClientOnly>
                <button
                  class="icon-btn"
                  type="button"
                  :aria-label="pick('切换主题', 'Toggle theme')"
                  @click="colorMode.preference = isDark ? 'light' : 'dark'"
                >
                  <!-- Both icons ship in the DOM; `.dark` in legacy.css swaps them. -->
                  <span class="theme-sun"><Icon name="sun" :size="16" /></span>
                  <span class="theme-moon"><Icon name="moon" :size="16" /></span>
                  <span class="sr-only">{{ pick('切换主题', 'Toggle theme') }}</span>
                </button>
                <template #fallback>
                  <button class="icon-btn" type="button" aria-hidden="true" tabindex="-1">
                    <span class="theme-sun"><Icon name="sun" :size="16" /></span>
                    <span class="theme-moon"><Icon name="moon" :size="16" /></span>
                  </button>
                </template>
              </ClientOnly>
            </div>

            <div v-if="me" ref="userMenuRoot" class="topbar-user-wrap">
              <button
                class="topbar-user"
                type="button"
                aria-haspopup="menu"
                :aria-expanded="userMenuOpen"
                :aria-label="pick('账户菜单', 'Account menu')"
                @click="userMenuOpen = !userMenuOpen"
              >
                <span class="user-chip__avatar">
                  <img
                    v-if="avatarUrl"
                    :src="avatarUrl"
                    alt=""
                    @error="avatarBroken = true"
                  >
                  <template v-else>{{ initial }}</template>
                </span>
                <b>{{ me.name || me.email }}</b>
                <Icon name="chevron-down" :size="14" />
              </button>

              <div v-if="userMenuOpen" class="user-menu user-menu--top" role="menu" @click.stop>
                <NuxtLink role="menuitem" :to="localePath('/settings')">
                  {{ pick('概览', 'Overview') }}
                </NuxtLink>
                <NuxtLink role="menuitem" :to="localePath('/settings/submissions')">
                  {{ pick('我的提交', 'My submissions') }}
                </NuxtLink>
                <NuxtLink role="menuitem" :to="localePath('/settings/profile')">
                  {{ pick('个人资料', 'Profile') }}
                </NuxtLink>
                <button type="button" role="menuitem" @click="onSignOut">
                  {{ pick('退出登录', 'Sign out') }}
                </button>
              </div>
            </div>
            <NuxtLink v-else class="btn btn--ghost" :to="signInLink">
              {{ pick('登录', 'Sign In') }}
            </NuxtLink>
          </div>
        </div>
      </header>

      <main>
        <slot />
      </main>

      <footer class="footer">
        <div class="footer__inner">
          <p class="footer__tagline">{{ pick('DirTool 帮助开发者发布 AI 工具、SaaS 产品和移动应用。', 'DirTool helps makers launch AI tools, SaaS products and mobile apps.') }}</p>
          <AskAssistants />
          <!-- Site-wide disambiguation. Waffo's site check reads category labels
               such as "Image Generation" / "Text to Speech" / "Video Generation"
               as if they were features of this site. Stating the nature of the
               service in the shared footer puts the correction on every page a
               reviewer (or crawler) can open, without touching the catalogue. -->
          <p style="margin: 6px 0 0; font-size: 12px; line-height: 1.6; opacity: .72">
            {{ pick('DirTool 是第三方工具目录站，不提供任何内容生成功能，也不调用底层 AI 模型；站内「图像生成」「语音合成」「视频生成」等词均为第三方产品的分类标签。', 'DirTool lists third-party software. Categories such as Image Generation, Text to Speech and Video Generation describe the listed products. DirTool does not generate content or operate AI models.') }}
          </p>
          <div class="footer__cols">
            <nav v-for="col in footerCols" :key="col.title" :aria-label="col.title">
              <h3>{{ col.title }}</h3>
              <ul>
                <li v-for="link in col.links" :key="link.to + link.label">
                  <NuxtLink :to="linkHref(link)">{{ link.label }}</NuxtLink>
                </li>
              </ul>
            </nav>
          </div>
        </div>
        <div class="footer__bottom">
          <div class="footer__bottom-inner">
            <span>{{ pick('© 2026 DirTool 保留所有权利。', '© 2026 DirTool. All rights reserved.') }}</span>
            <!-- Both channels are independent: clearing the mailbox must not
                 silently remove the X contact from the footer as well. -->
            <span v-if="contactMail || socialXUrl">
              {{ pick('联系与举报：', 'Contact & report:') }}
              <a v-if="contactMail" :href="contactMail">{{ contactLabel }}</a>
              <template v-if="contactMail && socialXUrl"> · </template>
              <a v-if="socialXUrl" :href="socialXUrl" target="_blank" rel="noopener noreferrer">{{ socialXHandle }}</a>
            </span>
            <span v-else>{{ pick('免费审核 · 极速发布', 'Free review · Fast-Track publishing') }}</span>
          </div>
          <nav class="footer__quick" :aria-label="pick('快捷链接', 'Quick links')">
            <NuxtLink :to="localePath('/weekly')">{{ pick('归档', 'Archive') }}</NuxtLink>
            <NuxtLink :to="localePath('/seo-check')">{{ pick('SEO 诊断', 'SEO check') }}</NuxtLink>
            <NuxtLink :to="localePath('/pricing')">{{ pick('定价', 'Pricing') }}</NuxtLink>
            <NuxtLink :to="localePath('/apps')">{{ pick('应用', 'Apps') }}</NuxtLink>
            <NuxtLink :to="localePath('/alternatives')">{{ pick('替代品', 'Alternatives') }}</NuxtLink>
            <NuxtLink :to="localePath('/submit')">{{ pick('提交', 'Submit') }}</NuxtLink>
            <NuxtLink :to="localePath('/sponsor')">{{ pick('投放', 'Sponsor') }}</NuxtLink>
            <NuxtLink :to="localePath('/privacy-policy')">{{ pick('隐私', 'Privacy') }}</NuxtLink>
            <NuxtLink :to="localePath('/terms-of-service')">{{ pick('条款', 'Terms') }}</NuxtLink>
          </nav>
        </div>
      </footer>
    </div>

    <!-- ── Mobile drawer ─────────────────────────────────────────────────── -->
    <Transition name="mobile-drawer">
      <div
        v-show="drawerOpen"
        id="drawer-root"
        ref="drawerRoot"
        class="drawer-root"
        role="dialog"
        :aria-modal="drawerOpen ? 'true' : undefined"
        :aria-hidden="!drawerOpen"
        :inert="!drawerOpen"
        :aria-label="pick('菜单', 'Menu')"
        tabindex="-1"
        @keydown="onDrawerKeydown"
      >
        <div class="modal-overlay" @click="drawerOpen = false" />
        <div class="drawer">
          <div class="sidebar__brand">
            <NuxtLink class="brand" :to="localePath('/')">
              <img src="/assets/img/brand/logo.png" alt="DirTool" width="28" height="28" >
              <span>DirTool</span>
            </NuxtLink>
          </div>
          <nav class="sidebar__nav">
            <div v-for="group in navGroups" :key="group.label" class="nav-group">
              <p class="nav-group__label">{{ group.label }}</p>
              <ul class="nav-list">
                <li v-for="item in group.items" :key="item.to">
                  <NuxtLink
                    class="nav-item"
                    :class="{ 'is-active': isActive(item.to) }"
                    :to="localePath(item.to)"
                    @click="drawerOpen = false"
                  >
                    <Icon :name="item.icon" />
                    {{ item.label }}
                  </NuxtLink>
                </li>
              </ul>
            </div>
          </nav>
          <div class="drawer__foot">
            <NuxtLink class="icon-btn" :to="switchLocalePath(locale === 'zh' ? 'en' : 'zh')" :aria-label="pick('切换语言', 'Switch language')">
              <Icon name="globe" :size="16" />
            </NuxtLink>
            <button class="icon-btn" type="button" @click="colorMode.preference = isDark ? 'light' : 'dark'">
              <Icon :name="isDark ? 'sun' : 'moon'" :size="16" />
              <span class="sr-only">{{ pick('切换主题', 'Toggle theme') }}</span>
            </button>
            <!--
              Session-aware: the drawer used to show the sign-in CTA to everyone,
              so a signed-in visitor on a phone had no way to reach their account
              and was invited to sign in again.
            -->
            <NuxtLink v-if="me" class="btn btn--primary" style="margin-left: auto" :to="localePath('/settings')">
              {{ pick('我的账户', 'My account') }}
            </NuxtLink>
            <NuxtLink v-else class="btn btn--primary" style="margin-left: auto" :to="signInLink">
              {{ pick('登录', 'Sign In') }}
            </NuxtLink>
          </div>
        </div>
      </div>
    </Transition>

    <SearchDialog v-model:open="searchOpen" />
    <CampaignFloat :inert="drawerOpen" />
  </div>
</template>

<style scoped>
.home-shell {
  background: var(--background);
  --home-width: 1460px;
  --home-left: clamp(226px, 18vw, 264px);
  --home-right: clamp(254px, 21vw, 302px);
  --home-head: 62px;
}
.home-shell:not(.dark .home-shell) {
  --background: #fff;
  --foreground: #101013;
  --border: #e4e4e8;
  --muted: #f7f7f8;
}
.home-shell .topbar__submit { border-radius: 9px; background: #0b0b0d; color: white; font-weight: 580; }
.home-shell .topbar__inner { height: var(--home-head); padding-inline: 18px; }
.home-shell .topbar__actions { margin-left: auto; }
.home-shell .topbar { border: 0; }
@media (min-width: 1060px) {
  .home-shell .topbar {
    margin-left: calc(max(0px, (100% - var(--home-width)) / 2) + var(--home-left));
    width: calc(min(100%, var(--home-width)) - var(--home-left) - var(--home-right));
    border-inline: 2px dotted var(--border);
  }
  .home-shell .topbar__search-wrap, .home-shell .topbar__toggle { display: none; }
  .home-shell .topbar__logo { display: flex; }
  .home-shell .topbar__extras { display: flex; }
  .home-shell .topbar__submit { order: 2; }
  .home-shell .topbar__logo .brand span { font-size: 18px; font-weight: 760; }
}
@media (max-width: 1059px) {
  .home-shell .topbar__inner { max-width: 820px; margin-inline: auto; padding-inline: 12px; }
  .home-shell .topbar__toggle { display: grid; }
}
@media (max-width: 550px) {
  .home-shell .topbar__search-wrap { flex: 0 0 32px; margin-left: auto; }
  .home-shell .search-trigger { width: 32px; justify-content: center; padding: 0; border: 0; background: none; }
  .home-shell .search-trigger span,.home-shell .search-trigger kbd { display: none; }
  .home-shell .topbar__inner { gap: 4px; padding-inline: 8px; }
  .home-shell .topbar__actions { gap: 4px; margin-left: 0; }
  .home-shell .topbar__actions .btn { padding-inline: 10px; }
}
@media (max-width: 355px) {
  .home-shell .brand img { width: 24px; height: 24px; }
  .home-shell .brand { gap: 4px; }
  .home-shell .topbar__actions .btn { padding-inline: 6px; }
  .home-shell .topbar__submit svg { display: none; }
  .home-shell .topbar__inner { padding-inline: 3px; }
}

.footer__quick {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px 14px;
  margin-top: 10px;
}
.footer__quick a {
  font-size: 12px;
  color: var(--muted-foreground, #6b7280);
  text-decoration: none;
}
.footer__quick a:hover {
  color: var(--primary, #b45309);
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
