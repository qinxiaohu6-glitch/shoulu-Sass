<script setup lang="ts">
import type { LocalizedTool } from '~~/shared/types/catalog'
import { SCHEMA_SITE } from '~~/shared/utils/schema'
import { weekPresentation } from '~~/shared/utils/weekly-board'
import { listingBoardWeekId } from '~~/shared/utils/board-listing'

const props = defineProps<{ tool: LocalizedTool; sameWeek: LocalizedTool[]; topPicks: LocalizedTool[]; pageUrl: string }>()
const localePath = usePublicPath()
const { pick } = useLang()
const week = computed(() => weekPresentation(listingBoardWeekId(props.tool)))
const listed = computed(() => (props.tool.live_at || props.tool.created_at).slice(0, 10))
const groups = computed(() => [
  { title: pick('同期发布', 'From the same week'), tools: props.sameWeek, icon: 'calendar' },
  { title: pick('本周热门', 'Trending this week'), tools: props.topPicks, icon: 'activity' },
].filter(group => group.tools.length))
const dark = ref(true)
const badge = computed(() => dark.value ? '/listed-dark.svg?v=rocket' : '/listed-light.svg?v=rocket')
const embed = computed(() => '<a href="' + props.pageUrl + '" target="_blank" rel="noopener"><img src="' +
  SCHEMA_SITE + badge.value + '" alt="Listed on DirTool" width="172" height="54"></a>')
</script>

<template>
  <aside class="detail-rail">
    <section class="rail-card">
      <h2><Icon name="calendar" :size="17" />{{ pick('发布信息', 'Launch details') }}</h2>
      <dl>
        <div v-if="listed">
          <dt>{{ pick('上线日期', 'Published') }}</dt><dd><time :datetime="listed">{{ listed }}</time></dd>
        </div>
        <div v-if="tool.makerName">
          <dt>{{ pick('开发团队', 'Maker') }}</dt><dd>{{ tool.makerName }}</dd>
        </div>
        <div v-if="week">
          <dt>{{ pick('发布周', 'Launch week') }}</dt>
          <dd>{{ week.id }}</dd>
        </div>
      </dl>
      <NuxtLink v-if="week" class="week-link" :to="localePath({ path: '/', query: { week: week.id } })">
        <span>
          <strong>{{ pick('查看同期产品', 'Browse launch week') }}</strong>
          <small>{{ pick(week.label_zh, week.label_en) }}</small>
        </span>
        <Icon name="arrow-right" :size="16" />
      </NuxtLink>
    </section>
    <section v-for="group in groups" :key="group.icon" class="rail-card">
      <h2><Icon :name="group.icon" :size="17" />{{ group.title }}</h2>
      <NuxtLink v-for="item in group.tools" :key="item.slug" class="rail-product" :to="localePath('/products/' + item.slug)">
        <span class="rail-logo"><ToolLogo :logo="item.logo" :name="item.name" :size="34" lazy decorative /></span>
        <span><strong>{{ item.name }}</strong><small v-if="item.short">{{ item.short }}</small></span>
        <Icon name="chevron-right" :size="14" />
      </NuxtLink>
    </section>
    <section id="listing-badge" class="rail-card embed-card">
      <h2><Icon name="award" :size="17" />{{ pick('收录徽章', 'Listing badge') }}</h2>
      <p>{{ pick('在你的网站上展示 ' + tool.name + ' 的收录链接。', 'Link to this launch from your website.') }}</p>
      <div class="badge-preview"><img :src="badge" alt="Listed on DirTool" width="172" height="54"></div>
      <div class="badge-controls">
        <button type="button" :aria-pressed="dark" @click="dark = true">{{ pick('深色', 'Dark') }}</button>
        <button type="button" :aria-pressed="!dark" @click="dark = false">{{ pick('浅色', 'Light') }}</button>
        <DirectoryCopyAction :key="embed" :value="embed" :label="pick('复制代码', 'Copy HTML')" icon="code" />
      </div>
    </section>
    <div class="src-page"><SponsorAdsSlot placement="detail" :limit="4" /></div>
  </aside>
</template>

<style scoped>
.detail-rail { display: grid; gap: 18px; align-self: start; min-width: 0; }
.rail-card { background: var(--card); border: 1px solid var(--border); border-radius: 17px; padding: 20px; min-width: 0; }
h2,.week-link,.rail-product,.badge-controls,.badge-controls :deep(button),dl div { display: flex; align-items: center; gap: 9px; }
h2 { font-size: 16px; font-weight: 680; letter-spacing: -.02em; margin-bottom: 12px; }
h2 .ic { color: var(--profile-accent); }
dl div,.week-link { justify-content: space-between; font-size: 14px; }
dl div { padding: 6px 0; }
dt,p,small { color: var(--muted-foreground); }
dt,.rail-logo,.ic { flex-shrink: 0; }
dd { text-align: right; font-weight: 550; }
.week-link { background: var(--muted); padding: 12px 14px; border-radius: 10px; margin-top: 12px; }
strong,small { display: block; }
strong { font-weight: 630; }
small,p { font-size: 13px; line-height: 1.55; }
small { margin-top: 2px; }
.rail-product { font-size: 14px; padding-block: 12px; }
.rail-product + .rail-product { border-top: 1px solid var(--border); }
.rail-product:last-child { padding-bottom: 0; }
.rail-product span:nth-child(2) { min-width: 0; flex: 1; }
.rail-product strong,.rail-product small { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.rail-logo { width: 36px; height: 36px; border-radius: 10px; overflow: hidden; border: 1px solid var(--border); }
.rail-logo :deep(img) { width: 100%; height: 100%; object-fit: contain; }
.rail-product:hover,.week-link:hover { color: var(--profile-accent); }
.badge-preview { display: grid; place-items: center; padding: 22px 4px; margin-block: 14px 10px; border-radius: 10px;
  background: radial-gradient(var(--border) .85px, transparent 1px) 0 0/10px 10px var(--muted); }
.badge-controls { gap: 3px; flex-wrap: wrap; }
.badge-controls :deep(button) { cursor: pointer; gap: 5px; font-weight: 550; padding: 7px; border-radius: 7px; font-size: 12px; }
.badge-controls :deep(button[aria-pressed="true"]) { background: var(--muted); }
.badge-controls :deep(.copy-action) { margin-left: auto; color: var(--profile-accent); }
.badge-controls :deep(button:hover) { background: var(--muted); }
@media (min-width: 960px) and (min-height: 940px) { .detail-rail { position: sticky; top: 76px; } }
@media (min-width: 660px) and (max-width: 959px) { .detail-rail { grid-template-columns: repeat(2, minmax(0,1fr)); align-items: start; } }
</style>
