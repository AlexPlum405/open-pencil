<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, nextTick, onMounted, ref, useTemplateRef, watch, watchEffect } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import { useAIChat } from '@/app/ai/chat/use'
import { isVersionHistoryOpen } from '@/app/cloud/integration'
import { useEditorStore } from '@/app/editor/active-store'
import { countIssues } from '@/app/editor/design-check/issues'
import { editorPanelPreferences } from '@/app/settings/editor-panels'
import ChatPanel from '@/components/chat/ChatPanel.vue'
import { CloudVersionHistory } from '@/components/cloud/integration'
import propertiesTabsTheme from '@/theme/panel/properties-tabs'

import CodePanel from './CodePanel.vue'
import CommentsPanel from './comments/CommentsPanel.vue'
import DesignCheckPanel from './design-check/DesignCheckPanel.vue'
import DesignPanel from './DesignPanel.vue'
import MotionPanel from './motion/panel/MotionPanel.vue'
import AnimatePanel from './slides/animate/AnimatePanel.vue'

const propertiesTabs = tv(propertiesTabsTheme)

const { activeTab } = useAIChat()
const panels = useMessages('panels')
const checkMessages = useMessages('design-check')
const slideMessages = useMessages('slides')
const motionMessages = useMessages('panels/motion')
const store = useEditorStore()

const tabStyles = propertiesTabs()
/** The Comment tool turns the sidebar into the comments list, as in Figma; the tabs keep their state. */
const commenting = computed(() => store.state.activeTool === 'COMMENT')
/** Version history takes the sidebar while it is open, for the document and a version alike. */
const history = computed(() => isVersionHistoryOpen(store))

/** Whether the document has design lint: a board has none, as FigJam has none. */
const lints = computed(
  () => resolveEditorProfile(store.state).lint && editorPanelPreferences.value.showDesignCheckPanel
)
/** Whether the document is a deck, whose slides and layers animate. */
const animates = computed(() => resolveEditorProfile(store.state).filmstrip)
/** Whether the Motion keyframe tab is visible for regular designs. */
const showMotionTab = computed(
  () => !animates.value && editorPanelPreferences.value.showMotionPanel
)
// A board opened on the Lint tab, or a design on the Animate tab, shows Design instead.
watchEffect(() => {
  if (!lints.value && activeTab.value === 'lint') activeTab.value = 'design'
  if (!animates.value && activeTab.value === 'animate') activeTab.value = 'design'
  // A deck animates on its Animate tab, which takes Motion's place.
  if (!showMotionTab.value && activeTab.value === 'motion') activeTab.value = 'design'
})

/** Errors and warnings on the current page; suggestions do not earn an indicator. */
const problemCount = computed(() => {
  const snapshot = store.designCheck.snapshot.value
  if (!snapshot || snapshot.pageId !== store.state.currentPageId) return null
  const counts = countIssues(snapshot.issues)
  return { total: counts.error + counts.warning, severity: counts.error > 0 ? 'error' : 'warning' }
})

const tabBarRef = useTemplateRef<HTMLElement>('tabBar')
const sliderGeometry = ref<{ left: number; width: number } | null>(null)

function syncTabSlider(): void {
  const bar = tabBarRef.value
  if (!bar) return
  const activeEl = bar.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
  if (!activeEl || activeEl.offsetWidth === 0) {
    sliderGeometry.value = null
    return
  }
  sliderGeometry.value = { left: activeEl.offsetLeft, width: activeEl.offsetWidth }
}

useResizeObserver(tabBarRef, syncTabSlider)
onMounted(() => void nextTick(syncTabSlider))
watch(
  [activeTab, animates, lints, showMotionTab, commenting, history],
  () => {
    void nextTick(syncTabSlider)
  },
  { flush: 'post' }
)

const sliderStyle = computed(() => {
  const geo = sliderGeometry.value
  if (!geo) return undefined
  return {
    width: `${geo.width}px`,
    transform: `translateX(${geo.left}px)`
  }
})
</script>

<template>
  <aside
    data-test-id="properties-panel"
    class="flex min-w-0 flex-1 flex-col overflow-hidden border-s border-border/65 bg-panel"
    style="contain: paint layout style"
  >
    <CloudVersionHistory v-if="history" />
    <CommentsPanel v-else-if="commenting" />
    <TabsRoot
      v-show="!commenting && !history"
      v-model="activeTab"
      class="flex min-h-0 flex-1 flex-col"
    >
      <div ref="tabBar" :class="tabStyles.bar()">
        <TabsList :class="tabStyles.list()">
          <span
            v-if="sliderStyle"
            :class="tabStyles.slider()"
            :style="sliderStyle"
            aria-hidden="true"
          />
          <TabsTrigger
            value="design"
            data-test-id="properties-tab-design"
            :data-fallback="!sliderStyle || undefined"
            :class="tabStyles.trigger()"
          >
            <icon-ph-sliders-horizontal :class="tabStyles.icon()" aria-hidden="true" />
            <span :class="tabStyles.label()">{{ panels.design }}</span>
          </TabsTrigger>
          <TabsTrigger
            v-if="showMotionTab"
            value="motion"
            data-test-id="properties-tab-motion"
            :data-fallback="!sliderStyle || undefined"
            :class="tabStyles.trigger()"
          >
            <icon-ph-diamond :class="tabStyles.icon()" aria-hidden="true" />
            <span :class="tabStyles.label()">{{ motionMessages.motion }}</span>
          </TabsTrigger>
          <TabsTrigger
            v-if="animates"
            value="animate"
            data-test-id="properties-tab-animate"
            :data-fallback="!sliderStyle || undefined"
            :class="tabStyles.trigger()"
          >
            <icon-ph-magic-wand :class="tabStyles.icon()" aria-hidden="true" />
            <span :class="tabStyles.label()">{{ slideMessages.animate }}</span>
          </TabsTrigger>
          <TabsTrigger
            value="code"
            data-test-id="properties-tab-code"
            :data-fallback="!sliderStyle || undefined"
            :class="tabStyles.trigger()"
          >
            <icon-ph-code :class="tabStyles.icon()" aria-hidden="true" />
            <span :class="tabStyles.label()">{{ panels.code }}</span>
          </TabsTrigger>
          <TabsTrigger
            value="ai"
            data-test-id="properties-tab-ai"
            :data-fallback="!sliderStyle || undefined"
            :class="tabStyles.trigger()"
          >
            <icon-ph-sparkle :class="tabStyles.icon()" aria-hidden="true" />
            <span :class="tabStyles.label()">{{ panels.ai }}</span>
          </TabsTrigger>
          <TabsTrigger
            v-if="lints"
            value="lint"
            data-test-id="properties-tab-lint"
            :data-fallback="!sliderStyle || undefined"
            :aria-label="
              problemCount?.total
                ? `${checkMessages.tab}, ${checkMessages.tabCount({ count: problemCount.total })}`
                : checkMessages.tab
            "
            :class="tabStyles.trigger()"
          >
            <!-- Errors and warnings tint the icon, which costs no room in a full row. -->
            <icon-ph-checks
              :data-severity="problemCount?.total ? problemCount.severity : undefined"
              :class="tabStyles.icon()"
              aria-hidden="true"
            />
            <span :class="tabStyles.label()">{{ checkMessages.tab }}</span>
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent
        value="design"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="activeTab !== 'design'"
      >
        <DesignPanel />
      </TabsContent>

      <TabsContent
        value="motion"
        class="flex min-h-0 flex-1 flex-col"
        :hidden="activeTab !== 'motion'"
      >
        <MotionPanel v-if="activeTab === 'motion'" />
      </TabsContent>

      <TabsContent
        v-if="animates"
        value="animate"
        class="flex min-h-0 flex-1 flex-col"
        :hidden="activeTab !== 'animate'"
      >
        <AnimatePanel v-if="activeTab === 'animate'" />
      </TabsContent>

      <TabsContent
        value="code"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="activeTab !== 'code'"
      >
        <CodePanel :active="activeTab === 'code'" />
      </TabsContent>

      <TabsContent
        value="lint"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="activeTab !== 'lint'"
      >
        <DesignCheckPanel :active="activeTab === 'lint'" />
      </TabsContent>

      <TabsContent
        value="ai"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="activeTab !== 'ai'"
      >
        <ChatPanel />
      </TabsContent>
    </TabsRoot>
  </aside>
</template>
