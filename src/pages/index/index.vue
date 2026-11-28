<template>
  <view class="home-page" :class="{ 'home-page--chat': showLifeChat }">
    <wd-toast />

    <!-- 加载态：转圈 + 标准文案（与全站 loading 风格统一；方案 2 全站统一为转圈） -->
    <view v-if="isLoading" class="page-state" data-testid="home-loading">
      <wd-loading color="#267A5A" size="40rpx" />
      <text class="page-state__title">正在加载首页</text>
    </view>

    <view v-else-if="loadError" class="page-state" data-testid="home-error">
      <wd-icon name="close" size="76rpx" color="#ff8f79" />
      <text class="page-state__title">家庭资料暂时走丢了</text>
      <text class="page-state__copy">{{ loadError }}</text>
      <wd-button type="primary" :loading="isLoading" @click="loadHome">重新加载</wd-button>
    </view>

    <view
      v-else-if="household && profile"
      class="home-content"
      :data-testid="household.memberCount === 1 ? 'home-single-member' : 'home-two-members'"
    >
      <view class="hero">
        <!-- 品牌 logo 放在 eyebrow 行（与"睦录"同级），保持视觉但不喧宾夺主。
             旁边跟品牌主色文字 + 圆形描边占位，跟《品牌视觉标准》"Logo 周围应保留充足空白"对齐。 -->
        <view class="hero__brand">
          <image
            class="hero__logo"
            src="/static/brand/logo.png"
            mode="aspectFit"
            aria-label="睦录品牌 logo"
          />
          <text class="hero__eyebrow">睦录</text>
        </view>
        <text class="hero__title">欢迎回家</text>
        <text class="hero__copy">家不在大小，有人惦记就好。</text>
      </view>

      <HomeFamilyCover
        :name="household.name"
        :members="household.members"
        :member-avatar-urls="memberAvatarUrls"
        :member-avatar-loading="memberAvatarLoading"
        :can-invite="householdStore.canInviteMember"
        @edit="openHouseholdEditor"
        @invite="openMemberManagement"
      />

      <!-- 本月账本小卡（PRD 008 优化 R11-R15 + 用户反馈：同时显示支出和收入）。无家庭时已在外层 v-if="household" 隐藏。 -->
      <MonthlyExpenseCard
        :expense-cents="monthlyExpenseCents"
        :income-cents="monthlyIncomeCents"
        :loading="ledgerStatsLoading"
        :error-message="ledgerStatsError"
        @press="goLedger"
        @retry="reloadLedgerStats"
      />

      <!-- 足迹摘要与首页其它模块独立加载；读取失败时保留入口，不阻塞事项和账本。 -->
      <HomeFootprintCard
        :summary="footprintSummary"
        :loading="footprintLoading"
        :error-message="footprintError"
        :cover-url="footprintCoverUrl"
        @press="goFootprint"
      />

      <!-- 事项区：单成员 / 双成员家庭都用同一套——只是单成员没有 "完成记录" 链接。
           不再把单成员锁在外面"等邀请另一半"——一个人也能记下自己的事。 -->
      <view v-if="taskCurrent || showLifeChat" class="home-tasks">
        <!-- 有事项时嵌入首组标题，空列表或加载失败时仍保留同排的栏目入口。 -->
        <TaskList v-if="taskCurrent && hasAnyOpenTask" :current="taskCurrent" @press="onPressTask">
          <template v-if="showLifeChat" #action>
            <wd-button
              variant="text"
              size="small"
              icon="message"
              custom-style="background: transparent; padding: 0; font-size: 24rpx;"
              @click="goTaskChat"
            >
              <text data-testid="task-life-chat">一句话记事</text>
            </wd-button>
          </template>
        </TaskList>
        <view v-else-if="showLifeChat" class="home-tasks__heading">
          <text class="home-tasks__title">事项</text>
          <wd-button
            variant="text"
            size="small"
            icon="message"
            custom-style="background: transparent; padding: 0; font-size: 24rpx;"
            @click="goTaskChat"
          >
            <text data-testid="task-life-chat">一句话记事</text>
          </wd-button>
        </view>
        <WarmEmptyState
          v-if="taskCurrent && !hasAnyOpenTask"
          image-src="/static/warm-life/scenes/empty-tasks.png"
          title="先记下一件事"
          copy="生活里的小事记下来，才不会从聊天里溜走。"
          compact
          data-testid="home-tasks-empty"
        />
      </view>
      <view v-if="homeError" class="home-error" data-testid="home-tasks-error">{{ homeError }}</view>
      <view
        v-if="hasCompletedLink"
        class="home-completed-link"
        data-testid="home-completed-link"
        @click="goCompleted"
      >
        <view class="home-completed-link__icon">
          <wd-icon name="history" size="40rpx" color="#267A5A" />
        </view>
        <view class="home-completed-link__text">
          <text class="home-completed-link__title">{{ completedLinkTitle }}</text>
          <text class="home-completed-link__copy">已完成和已放弃会一直留着</text>
        </view>
        <text class="home-completed-link__arrow">›</text>
      </view>
    </view>

    <!-- 首页只提供是否可用的家庭状态，菜单顺序、遮罩和跳转由公共入口统一处理。 -->
    <GlobalQuickAdd :visible="Boolean(household && profile) && !isLoading && !loadError" with-tab-bar />

    <AppTabBar active="home" />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { onShow } from '@dcloudio/uni-app'
import MonthlyExpenseCard from '../../components/home/MonthlyExpenseCard.vue'
import WarmEmptyState from '../../components/WarmEmptyState.vue'
import HomeFootprintCard from './components/HomeFootprintCard.vue'
import HomeFamilyCover from './components/HomeFamilyCover.vue'
import AppTabBar from '../../components/AppTabBar.vue'
import GlobalQuickAdd from '../../components/GlobalQuickAdd.vue'
import { lifeChatEnabled, lifeChatUrl } from '../../utils/life-chat-entry'
import TaskList from '../../components/task/TaskList.vue'
import { useAuthStore } from '../../store/modules/auth'
import { useHouseholdStore } from '../../store/modules/household'
import { useTaskStore } from '../../store/modules/task'
import { useLedgerStore } from '../../store/modules/ledger'
import { useFootprintStore } from '../../store/modules/footprint'
import { formatLedgerMonth } from '../../utils/format'
import { isCurrentMemberAvatarRequest, resolveHomeLoadDestination } from './home-view'
import { getAvatarTemporaryUrl } from '../../services/avatar-media'
import type { CustomAvatar, HouseholdMemberDisplay } from '../../types/household'
import type { CurrentTasks } from '../../types/task'

const authStore = useAuthStore()
/** 从首页事项区只打开事项助手。 */
function goTaskChat(): void {
  if (!showLifeChat.value) return
  uni.navigateTo({ url: lifeChatUrl('task') })
}

const householdStore = useHouseholdStore()
// 和原记账入口使用同一个已确认的设置。
const showLifeChat = computed(() => lifeChatEnabled && householdStore.optionalEntriesEnabled)
const taskStore = useTaskStore()
const ledgerStore = useLedgerStore()
const footprintStore = useFootprintStore()
const { hasCompletedLogin, errorMessage: authError } = storeToRefs(authStore)
const { phase, household, profile, errorMessage: householdError } = storeToRefs(householdStore)
const { current: taskCurrent, errorMessage: taskError } = storeToRefs(taskStore)
const { stats: ledgerStats, phase: ledgerPhase, errorMessage: ledgerError } = storeToRefs(ledgerStore)
const {
  summary: footprintSummary,
  pending: footprintPending,
  summaryError: footprintStoreError,
} = storeToRefs(footprintStore)

// 首次进入且没有可展示资料时才显示整页加载；返回首页刷新时继续展示已确认内容，避免闪屏。
const isLoading = computed(() => phase.value === 'checking' && !(household.value && profile.value))
const loadError = computed(() => authError.value || householdError.value)
const homeError = computed(() => taskError.value || '')
// 自定义头像 URL 由云端异步签发；sign 'empty' 期间不要让组件显示默认头像。
// 用 avatarLoading 单独控制占位状态，householdAvatarUrl 仅在拿到真实 URL 时才赋值。
const memberAvatarUrls = ref<Record<string, string>>({})
const memberAvatarLoading = ref<Record<string, boolean>>({})
const memberAvatarRequestVersion = ref(0)
const footprintCoverUrl = ref('')

const hasAnyOpenTask = computed(() => {
  const c = taskCurrent.value as CurrentTasks | undefined
  if (!c) return false
  return (
    c.priority.length > 0 ||
    c.groups.low_stock.length > 0 ||
    c.groups.to_handle.length > 0 ||
    c.groups.expiring.length > 0
  )
})

// 历史记录入口：有家庭时一直显示（单成员也能看自己做完的事），文案根据成员数变
// "看看我们做完的事"（双成员）/ "看看我做完的事"（单成员）。
const hasCompletedLink = computed(() => Boolean(household.value))
const completedLinkTitle = computed(() =>
  household.value?.memberCount === 2 ? '看看我们做完的事' : '看看我做完的事',
)

// PRD 008 优化 R12：首页小卡 = ledger store stats.monthExpenseCents
// 用户反馈：当前卡片只显示支出，要同时显示收入。
// 双成员家庭里 A / B 看到一样的数字（跟"双方都看全部"对齐）；不按当前用户拆。
const monthlyExpenseCents = computed(() => ledgerStats.value?.monthExpenseCents ?? null)
const monthlyIncomeCents = computed(() => ledgerStats.value?.monthIncomeCents ?? null)
const ledgerStatsLoading = computed(() => ledgerPhase.value === 'loading' && ledgerStats.value === null)
const ledgerStatsError = computed(() =>
  ledgerError.value && ledgerStats.value === null ? ledgerError.value : null,
)
const footprintLoading = computed(() => footprintPending.value.summary && footprintSummary.value === null)
const footprintError = computed(() =>
  footprintStoreError.value && footprintSummary.value === null ? footprintStoreError.value : null,
)

/** 使用重新进入页面清空错误页面历史，避免返回到失效身份状态。 */
function relaunch(url: string): void {
  uni.reLaunch({ url })
}

function onPressTask(taskId: string): void {
  uni.navigateTo({ url: `/subpackages/task/task-detail/index?taskId=${taskId}` })
}

function goCompleted(): void {
  uni.navigateTo({ url: '/subpackages/task/completed-tasks/index' })
}

/** 点击本月支出小卡：跳账本 tab（R13）。
 *  注意：项目用 Wot UI 自定义 `wd-tabbar` 组件做底栏（不是 pages.json 的原生 tabBar），
 *  所以 `uni.switchTab` 会报"can not switch to no-tabBar page"。改用 `uni.reLaunch`
 *  跟 src/components/AppTabBar.vue:handleChange 的做法保持一致——清栈后跳目标页，
 *  不会出现"假 tabBar 叠加"问题。 */
function goLedger(): void {
  uni.reLaunch({ url: '/pages/ledger/index' })
}

/** 首页卡片和底部入口统一进入同一个足迹主页。 */
function goFootprint(): void {
  uni.reLaunch({ url: '/pages/footprint/index' })
}

/** 足迹摘要成功后只为首张封面申请短期地址，避免首页预取无关照片。 */
async function loadFootprintSummary(householdId: string): Promise<void> {
  footprintStore.setHouseholdContext(householdId)
  const version = footprintStore.contextVersion
  footprintCoverUrl.value = ''
  await footprintStore.loadSummary()
  if (version !== footprintStore.contextVersion) return
  const cover = footprintStore.summary?.latestEntry?.coverPhoto
  if (!cover) {
    footprintCoverUrl.value = ''
    return
  }
  const urls = await footprintStore.hydratePhotoUrls([cover])
  if (version === footprintStore.contextVersion) footprintCoverUrl.value = urls[cover.resourceId] || ''
}

/** 重试加载账本统计。 */
function reloadLedgerStats(): void {
  if (!household.value) return
  ledgerStore.setHouseholdContext(household.value.id, '')
  void ledgerStore.loadStats(formatLedgerMonth(new Date()))
}

/** 点击首页的家庭资料卡：跳到编辑家庭资料页（改家庭名 / 头像）。
 *  与 profile 页 HomeSummaryCard 行为保持一致——同一组件，同一交互。 */
function openHouseholdEditor(): void {
  uni.navigateTo({ url: '/subpackages/household/edit-household/index' })
}

/** 确认云端已开放邀请后，单人家庭创建者才可从封面进入。 */
function openMemberManagement(): void {
  if (!householdStore.canInviteMember) return
  uni.navigateTo({ url: '/subpackages/household/member-management/index' })
}

/** 拉取自定义家庭头像 URL（云端异步签发）。失败兜底为空串 + 保持 loading=false，
 *  让 HomeSummaryCard 继续按空 src 渲染（占位圈由父组件决定）。 */
async function loadMemberAvatarUrls(householdId: string, members: HouseholdMemberDisplay[]): Promise<void> {
  const requestVersion = ++memberAvatarRequestVersion.value
  const customMembers = members.filter(
    (member): member is typeof member & { avatar: CustomAvatar } => member.avatar.kind === 'custom',
  )
  memberAvatarUrls.value = {}
  memberAvatarLoading.value = Object.fromEntries(
    customMembers.map((member) => [member.avatar.resourceId, true]),
  )
  await Promise.all(
    customMembers.map(async (member) => {
      const resourceId = member.avatar.resourceId
      const canWriteResult = (): boolean =>
        isCurrentMemberAvatarRequest({
          requestVersion,
          currentVersion: memberAvatarRequestVersion.value,
          requestHouseholdId: householdId,
          currentHouseholdId: household.value?.id,
        })
      try {
        const url = await getAvatarTemporaryUrl(resourceId)
        if (!canWriteResult()) return
        memberAvatarUrls.value = { ...memberAvatarUrls.value, [resourceId]: url || '' }
      } catch {
        if (!canWriteResult()) return
        memberAvatarUrls.value = { ...memberAvatarUrls.value, [resourceId]: '' }
      } finally {
        if (canWriteResult()) {
          memberAvatarLoading.value = { ...memberAvatarLoading.value, [resourceId]: false }
        }
      }
    }),
  )
}

/** 登录确认和家庭查询串行执行，旧资料在查询开始时立即清空。
 *  拉到家庭后，并行拉 ①自定义头像 URL ②事项列表 ③本月支出统计——避免一个一个串行阻塞，
 *  让用户感知到所有数据几乎同时就绪（之前是"先 household，再 task，再 ledger stats"，
 *  出现家庭卡 → 短暂停顿 → 任务卡 / 支出卡 闪入的视觉断层）。 */
async function loadHome(): Promise<void> {
  if (resolveHomeLoadDestination(hasCompletedLogin.value) === 'login') {
    relaunch('/pages/login/index')
    return
  }

  await authStore.restore()
  const route = authStore.consumeNavigationIntent()
  if (authError.value) return
  if (route && route.url !== '/pages/index/index') {
    relaunch(route.url)
    return
  }

  // 返回首页时保留已确认内容，远端结果在后台更新；首次进入仍走完整加载态。
  const result = await householdStore.loadCurrent({ preserveExisting: true })
  if (result?.status === 'HOME') {
    ledgerStore.setHouseholdContext(result.household.id, '')
    const month = formatLedgerMonth(new Date())
    const tasks: Array<Promise<unknown>> = [
      taskStore.loadCurrent(),
      ledgerStore.loadStats(month),
      loadFootprintSummary(result.household.id),
    ]
    tasks.push(loadMemberAvatarUrls(result.household.id, result.household.members))
    await Promise.all(tasks)
  } else {
    // 家庭离开或切换时先让旧头像请求失效，迟到结果不得写回新的封面。
    memberAvatarRequestVersion.value += 1
    if (result?.status === 'NO_HOME') {
      footprintStore.resetFootprintStore()
      footprintCoverUrl.value = ''
    }
    // 非 HOME（如 NO_HOME）清空头像相关状态
    memberAvatarUrls.value = {}
    memberAvatarLoading.value = {}
  }
  const destination = resolveHomeLoadDestination(hasCompletedLogin.value, result?.status)
  if (destination === 'login') relaunch('/pages/login/index')
  if (destination === 'create-home') relaunch('/subpackages/household/create-home/index')
}

onShow(() => {
  void loadHome()
})

// 首页不注册微信分享生命周期，好友转发与朋友圈分享均保持关闭。
</script>

<style lang="scss" scoped>
.home-page {
  min-height: 100vh;
  padding: 48rpx 32rpx 160rpx;
  box-sizing: border-box;
  background: $brand-color-background;
  // 开放双悬浮入口时，最后一组事项可以滚到按钮上方再操作。
  &--chat {
    padding-bottom: 320rpx;
  }
}
.page-state {
  display: flex;
  min-height: calc(100vh - 128rpx);
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  &__title {
    margin-top: 28rpx;
    color: $brand-color-text;
    font-size: 34rpx;
    font-weight: 700;
  }
  &__copy {
    max-width: 520rpx;
    margin: 16rpx 0 36rpx;
    color: $brand-color-text-secondary;
    font-size: 26rpx;
    line-height: 1.65;
  }
}
.home-content {
  display: flex;
  flex-direction: column;
  animation: home-content-rise 0.28s ease-out both;

  // 整页只在内容首次挂载时轻微上移，避免每张卡片依次飞入影响查找效率。
  @keyframes home-content-rise {
    from {
      opacity: 0;
      transform: translateY(10rpx);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
}
.hero {
  display: flex;
  flex-direction: column;
  margin-bottom: 42rpx;
  // 品牌行：logo + eyebrow 文字并排，与家庭名层级错开但视觉成组。
  &__brand {
    display: flex;
    align-items: center;
    gap: 16rpx;
  }
  &__logo {
    width: 56rpx;
    height: 56rpx;
    flex-shrink: 0;
  }
  &__eyebrow {
    color: $brand-color-primary;
    font-size: 23rpx;
    font-weight: 600;
    letter-spacing: 4rpx;
  }
  &__title {
    margin-top: 14rpx;
    color: $brand-color-text;
    font-size: 52rpx;
    font-weight: 700;
    line-height: 1.3;
  }
  &__copy {
    margin-top: 12rpx;
    color: $brand-color-text-secondary;
    font-size: 27rpx;
    line-height: 1.6;
  }
}
.home-tasks {
  margin-top: 36rpx;
  // 空列表的标题和聊天动作同排，有列表时由原事项分组承载。
  &__heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16rpx;
    min-height: 52rpx;
  }
  &__title {
    color: $brand-color-text;
    font-size: 28rpx;
    font-weight: 700;
  }
}
.home-error {
  display: block;
  margin-top: 24rpx;
  color: #c5684d;
  font-size: 25rpx;
  text-align: center;
}
.home-completed-link {
  display: flex;
  align-items: center;
  gap: 20rpx;
  margin-top: 24rpx;
  padding: 24rpx 24rpx;
  border-radius: 20rpx;
  background: $brand-color-surface;
  transition:
    transform 0.12s ease,
    background 0.15s ease;
  &:active {
    transform: scale(0.99);
    background: #effbf5;
  }
  &__icon {
    width: 64rpx;
    height: 64rpx;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 16rpx;
    background: #effbf5;
    flex-shrink: 0;
  }
  &__text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4rpx;
    min-width: 0;
  }
  &__title {
    color: $brand-color-text;
    font-size: 28rpx;
    font-weight: 600;
    line-height: 1.3;
  }
  &__copy {
    color: $brand-color-text-secondary;
    font-size: 22rpx;
    line-height: 1.4;
  }
  &__arrow {
    color: $brand-color-text-secondary;
    font-size: 40rpx;
    font-weight: 300;
    line-height: 1;
    flex-shrink: 0;
  }
}
</style>
