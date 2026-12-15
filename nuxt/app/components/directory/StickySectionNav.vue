<script setup lang="ts">
/** Follow the section at the top edge of the reading area, including short
 * sections that can fit together in a single viewport. */
import type { SectionTabItem } from '~/utils/directory-ui'
import { pageScrollBehavior } from '~/utils/motion'

const props = defineProps<{ tabs: SectionTabItem[] }>()

const HEADER_OFFSET_PX = 56

const activeTab = ref(props.tabs[0]?.id ?? '')
const navRef = ref<HTMLElement | null>(null)

function stickyOffsetPx() {
  return HEADER_OFFSET_PX + (navRef.value?.offsetHeight || 48)
}

let sections: HTMLElement[] = []
let frame = 0
function updateActive() {
  frame = 0
  const threshold = stickyOffsetPx() + 16
  let current = sections[0]
  for (const section of sections) {
    if (section.getBoundingClientRect().top > threshold) break
    current = section
  }
  // The last, short section may never reach the top of a tall viewport.
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
  if (atEnd && window.scrollY > 0) current = sections.at(-1)
  if (current) activeTab.value = current.id
}

function scheduleUpdate() {
  if (!frame) frame = requestAnimationFrame(updateActive)
}

function connect() {
  sections = props.tabs.map(tab => document.getElementById(tab.id))
    .filter((section): section is HTMLElement => !!section)
  scheduleUpdate()
}

onMounted(() => {
  connect()
  window.addEventListener('scroll', scheduleUpdate, { passive: true })
  window.addEventListener('resize', scheduleUpdate)
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', scheduleUpdate)
  window.removeEventListener('resize', scheduleUpdate)
  cancelAnimationFrame(frame)
})
watch(() => props.tabs.map((tab) => tab.id).join(','), connect, { flush: 'post' })

watch(activeTab, () => {
  const nav = navRef.value
  const link = nav?.querySelector<HTMLElement>('[aria-current]')
  if (!nav || !link) return
  const left = link.offsetLeft - nav.scrollLeft
  if (left < 0 || left + link.offsetWidth > nav.clientWidth) {
    nav.scrollTo({ left: link.offsetLeft - 12, behavior: pageScrollBehavior() })
  }
}, { flush: 'post' })

function goTo(event: MouseEvent, id: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  activeTab.value = id
  const el = document.getElementById(id)
  if (!el) return
  const top = window.scrollY + el.getBoundingClientRect().top - stickyOffsetPx()
  window.scrollTo({ top: Math.max(0, top), behavior: pageScrollBehavior() })
  window.history.replaceState(window.history.state, '', `#${id}`)
}
</script>

<template>
  <nav
    v-if="tabs.length > 1"
    ref="navRef"
    class="profile-tabs"
  >
    <a
      v-for="tab in tabs"
      :key="tab.id"
      :href="`#${tab.id}`"
      :aria-current="activeTab === tab.id ? 'location' : undefined"
      @click="goTo($event, tab.id)"
    >
      {{ tab.label }}
    </a>
  </nav>
</template>

<style scoped>
.profile-tabs {
  position: sticky; top: 56px; z-index: 20; display: flex; align-items: center;
  padding-inline: var(--gutter, 20px); gap: 24px; overflow-x: auto; scrollbar-width: none;
  background: var(--card); border-block: 1px solid var(--border);
}
.profile-tabs a {
  flex-shrink: 0; color: var(--muted-foreground); padding: 15px 0 13px;
  font-size: 14px; line-height: 19px; font-weight: 570; border-bottom: 2px solid transparent;
}
.profile-tabs a:hover,.profile-tabs a[aria-current] { color: var(--foreground); }
.profile-tabs a[aria-current] { border-bottom-color: var(--primary); font-weight: 660; }
@media(max-width: 680px) { .profile-tabs { gap: 20px; } }
</style>
