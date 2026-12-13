// 文件用途：在实际微信模拟器操作聊天页面，云端只使用该次内存替身。
/* global getApp, getCurrentPages, wx */
const suite = process.env.MULU_LIFE_CHAT_E2E === '1' ? describe : describe.skip

suite('睦录统一聊天', () => {
  let program
  let installed = false

  // 先关闭所有默认云动作，以虚构账目检查页面依次提交哪些操作。
  beforeAll(async () => {
    const automator = require(process.env.MINIPROGRAM_AUTOMATOR_PATH || 'miniprogram-automator')
    program = await automator.connect({ wsEndpoint: process.env.MULU_LIFE_CHAT_WS || 'ws://127.0.0.1:9429' })
    const deadline = Date.now() + 12_000
    let appReady = false
    while (Date.now() < deadline && !appReady) {
      appReady = await program.evaluate(() => typeof getApp === 'function' && Boolean(getApp()?.$vm?.$pinia))
      if (!appReady) await new Promise((resolve) => setTimeout(resolve, 200))
    }
    expect(appReady).toBe(true)
    installed = await program.evaluate(function install() {
      const app = getApp()
      const pinia = app.$vm.$pinia
      const store = pinia._s.get('household')
      const previous = store ? { ...store.$state } : pinia.state.value.household
      const auth = pinia._s.get('auth')
      const priorAuth = auth && { ...auth.$state }
      const authStorage = ['auth.login.completed', 'auth.invite.pending'].map((key) => [
        key,
        wx.getStorageSync(key),
      ])
      const originalCloud = wx.cloud
      const cloud = originalCloud || {}
      if (!originalCloud) wx.cloud = cloud
      if (wx.cloud !== cloud) return false
      const oldCall = cloud.callFunction
      const oldInit = cloud.init
      const id = 'life-chat-e2e-home'
      const profile = { nickname: '虚构用户', avatar: { kind: 'builtin', id: 'person-neutral' } }
      const household = {
        id,
        name: '虚构家庭',
        avatar: { kind: 'builtin', id: 'household-01' },
        memberCount: 1,
        currentMemberRole: 'owner',
        members: [{ ...profile, isSelf: true }],
        invitationEnabled: true,
      }
      const fixture = {
        actions: [],
        calls: [],
        writes: 0,
        restore() {
          cloud.callFunction = oldCall
          cloud.init = oldInit
          if (!originalCloud) delete wx.cloud
          const current = pinia._s.get('household')
          if (current && previous) current.$patch(previous)
          else if (current) current.$reset()
          else if (previous) pinia.state.value.household = previous
          else delete pinia.state.value.household
          if (priorAuth) auth.$patch(priorAuth)
          for (const [key, value] of authStorage) {
            if (value) wx.setStorageSync(key, value)
            else wx.removeStorageSync(key)
          }
          delete app.__lifeChatFixture
        },
      }
      const respond = (result) => ({ result })
      const call = async ({ name, data }) => {
        fixture.calls.push(`${name}:${data.action || ''}`)
        if (name === 'resolve-login') return respond({ status: 'HOME', retryable: false })
        if (name === 'household' && data.action === 'get')
          return respond({ status: 'HOME', retryable: false, created: false, profile, household })
        if (name === 'task' && data.action === 'listCurrent')
          return respond({
            status: 'LISTED',
            retryable: false,
            current: { priority: [], groups: { low_stock: [], to_handle: [], expiring: [] } },
          })
        if (name === 'ledger' && data.action === 'initCategories')
          return respond({ status: 'INITED', categories: [] })
        if (name === 'ledger' && data.action === 'listEntries')
          return respond({ status: 'LISTED', entries: [], deletedEntries: [], hasMore: false })
        if (name === 'ledger' && data.action === 'getStats')
          return respond({
            status: 'LOADED',
            stats: {
              month: data.month || '',
              monthExpenseCents: 0,
              monthIncomeCents: 0,
              netCents: 0,
              byCategory: [],
              byPayer: [],
            },
          })
        if (name === 'footprint' && ['getOverview', 'getSummary'].includes(data.action))
          return respond({
            status: 'LOADED',
            summary: { placeCount: 0, latestEntry: null },
            places: [],
            entries: [],
            entriesCursor: null,
            placesCursor: null,
            showPreJoinHistoryNotice: false,
          })
        if (name === 'ledgerBookkeeping' && data.householdId === id) {
          if (data.action === 'getDraftAvailability') return respond({ status: 'DRAFT_AVAILABILITY', available: true })
          if (data.action === 'listBatches') return respond({ status: 'BATCH_LIST', batches: [] })
          if (data.action === 'understandDraft') {
            // 仅在检查按钮位置时暂停虚构回复，避免页面瞬间跳到确认卡。
            if (fixture.holdDraft) await fixture.holdDraft
            const day = '2026-12-06'
            return respond({
              status: 'DRAFT_READY', sealed: 'fixture-sealed', question: '',
              draft: {
                id: data.draftId, revision: 1, anchorDay: day, expiresAt: Date.now() + 900_000,
                entries: [['bike', 188, '小电驴'], ['train', 300, '地铁']].map(([entryId, amountCents, note]) => ({
                  id: entryId, amountCents, note, type: 'expense', date: day, categoryKey: 'c1', memberKey: 'm1', mealPeriod: null,
                })),
              },
              categories: [{ key: 'c1', name: '交通', dining: false }],
              members: [{ key: 'm1', name: '虚构用户', self: true }],
            })
          }
        }
        if (name !== 'life-chat' || data.householdId !== id)
          return respond({ status: 'TEMPORARY_FAILURE', retryable: false })
        fixture.actions.push(data.action)
        if (data.action === 'status') return respond({ kind: 'ready', version: 1 })
        if (data.action === 'open' && data.consent === 1)
          return respond({ kind: 'opened', sessionId: 'fixture-life-chat' })
        if (data.action === 'ask' && data.text.startsWith('小电驴花了')) {
          return respond({ kind: 'ledger_draft', text: data.text })
        }
        if (data.action === 'ask' && data.text === '我现在记录了什么事项了') {
          return respond({ kind: 'answer', message: '当前事项（1 项）\n1. 交电费 · 2026-12-11 截止', candidates: [] })
        }
        if (data.action === 'ask' && data.text === '地铁9.6改成4.8，小电驴1.98改成0.99') {
          return respond({ kind: 'choose_action', credential: 'edit-choice', options: ['地铁9.6改成4.8', '小电驴1.98改成0.99'] })
        }
        if (data.action === 'choose' && data.credential === 'edit-choice' && data.index === 0) {
          return respond({ kind: 'clarify', question: '请补充这笔账的日期。', credential: 'edit-date', remainingActions: { count: 1, credential: 'edit-remaining' } })
        }
        if (data.action === 'ask' && data.text === '今天的' && data.continuation === 'edit-date') {
          return respond({ kind: 'confirm', action: 'update', title: '修改账目', label: '地铁',
            fields: [{ label: '金额', before: '¥9.60', after: '¥4.80' }], credential: 'edit-confirm',
            operationId: 'd72201d3-3ce0-4459-9e96-84c0a82cc042' })
        }
        if (data.action === 'ask' && data.text === '是的') return respond({ kind: 'clarify', question: '请在卡片上点击确认。' })
        if (data.action === 'confirm' && data.credential === 'edit-confirm') {
          fixture.writes++
          return respond({ kind: 'saved', domain: 'ledger', action: 'update', id: 'fictional-subway-entry' })
        }
        if (data.action === 'ask' && data.text.includes('32'))
          return respond({
            kind: 'confirm',
            action: 'update',
            title: '修改账目',
            label: '昨天打车',
            fields: [{ label: '金额', before: '¥28.00', after: '¥32.00' }],
            operationId: '30cb8afb-3acd-4528-bc90-93e724c23832',
            credential: 'fixture-card',
          })
        if (data.action === 'ask' && data.text.includes('可以'))
          return respond({ kind: 'clarify', question: '请在卡片上点击确认。' })
        if (data.action === 'ask')
          return respond({
            kind: 'answer',
            message: '找到 1 笔账目。',
            candidates: [
              {
                ref: 'R1',
                amountCents: 2800,
                categoryName: '交通',
                note: '打车',
                occurredAt: '2026-11-15T06:00:00Z',
                payerName: '我',
              },
            ],
            referenceVersion: 1,
          })
        if (data.action === 'confirm' && data.credential === 'fixture-card') {
          fixture.writes++
          return respond({ kind: 'unknown' })
        }
        if (data.action === 'recover' && fixture.writes === 1)
          return respond({ kind: 'saved', domain: 'ledger', action: 'update', id: 'fictional-ledger-entry' })
        return respond({ kind: 'closed' })
      }
      cloud.callFunction = call
      cloud.init = () => {}
      if (cloud.callFunction !== call) return false
      const state = { household, profile, phase: 'loaded', authoritativeRevision: 0, draft: {} }
      if (store) store.$patch(state)
      else pinia.state.value.household = state
      auth?.$patch({ hasCompletedLogin: true, pendingInviteToken: undefined, navigationIntent: undefined })
      app.__lifeChatFixture = fixture
      return true
    })
    expect(installed).toBe(true)
  }, 20_000)

  // 每个场景从空记录开始，避免上一个页面的状态查询混入本次断言。
  beforeEach(async () => {
    await program.evaluate(() => {
      const fixture = getApp().__lifeChatFixture
      fixture.actions.length = 0
      fixture.calls.length = 0
      fixture.writes = 0
    })
  })

  // 恢复当前模拟器的方法与内存状态，退出聊天会撤回页面状态。
  afterAll(async () => {
    if (!program) return
    try {
      if (installed) {
        if ((await program.currentPage())?.path.includes('life-chat')) await program.navigateBack()
        await program.evaluate(() => getApp().__lifeChatFixture?.restore())
      }
    } finally {
      program.disconnect()
    }
  }, 20_000)

  // 从真实组件找到原生按钮，避免仅检查存在于模板中的节点。
  async function find(scope, selector, depth = 0) {
    const direct = await scope.$(selector)
    if (direct || depth >= 6) return direct
    for (const child of await scope.$$('component')) {
      const found = await find(child, selector, depth + 1)
      if (found) return found
    }
    return null
  }
  async function wait(page, selector) {
    const deadline = Date.now() + 9_000
    while (Date.now() < deadline) {
      const element = await find(page, selector)
      if (element) return element
      await page.waitFor(100)
    }
    const snapshot = await program.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0]
      const app = getApp()
      const tasks = app.$vm.$pinia._s.get('task')
      return { route: page?.route, taskPhase: tasks?.phase, calls: app.__lifeChatFixture?.calls }
    })
    if (process.env.MULU_LIFE_CHAT_FAILURE_SCREENSHOT)
      await program.screenshot({ path: process.env.MULU_LIFE_CHAT_FAILURE_SCREENSHOT })
    throw new Error(`真实页面未显示 ${selector}（${JSON.stringify(snapshot)}）`)
  }
  async function tap(page, id) {
    const node = await wait(page, `[data-testid="${id}"]`)
    await ((await node.$('button')) || node).tap()
  }
  // 点按钮先触发导航，再等待微信切换到新页面。
  async function waitForPath(path) {
    const deadline = Date.now() + 8_000
    let page = await program.currentPage()
    while (page?.path !== path && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 150))
      page = await program.currentPage()
    }
    expect(page?.path).toBe(path)
    return page
  }
  async function ask(page, text) {
    await (await wait(page, 'textarea')).input(text)
    await tap(page, 'smart-draft-send')
  }
  function state() {
    return program.evaluate(() => ({
      actions: getApp().__lifeChatFixture.actions,
      writes: getApp().__lifeChatFixture.writes,
    }))
  }

  // 从实际记账表单进入，避免入口再次把例句当成用户自己的话。
  test('一句话记多笔打开空白输入框，点选或手写的内容都能一键清空', async () => {
    // 保留原表单页面以便检查实际跳转。
    const form = await program.navigateTo('/subpackages/ledger/ledger-add/index')
    try {
      // 点击入口实际绑定事件的单元格。
      const entry = await wait(form, '[data-testid="ledger-add-smart"]')
      await (await entry.$('.wd-cell')).tap()
      // 等待账本助手就绪后检查首次显示的文字。
      const page = await waitForPath('subpackages/ledger/life-chat/index')
      // 同一输入框应在清空后继续接受手动输入。
      const input = await wait(page, 'textarea')
      expect(await input.property('value')).toBe('')
      await (await wait(page, '.life-chat-welcome__row')).tap()
      expect(await input.property('value')).toBe('本月餐饮花了多少')
      // 小程序的跨组件更新需要等待原生输入框完成回显。
      await (await wait(page, '.draft-composer__clear')).tap()
      await page.waitFor(350)
      expect(await input.property('value')).toBe('')
      await input.input('地铁 3 元')
      await (await wait(page, '.draft-composer__clear')).tap()
      await page.waitFor(350)
      expect(await input.property('value')).toBe('')
      expect(await state()).toEqual({ actions: ['status'], writes: 0 })
    } finally {
      if ((await program.currentPage())?.path.includes('life-chat')) await program.navigateBack()
      await program.navigateBack()
    }
  }, 30_000)

  test('开场例句在微信端完整显示，点按只填入输入框', async () => {
    const page = await program.navigateTo('/subpackages/ledger/life-chat/index?scope=all')
    try {
      const panel = await wait(page, '.life-chat-welcome__examples')
      const row = await wait(page, '.life-chat-welcome__row')
      const heading = await wait(page, '.life-chat-welcome__example-title')
      const example = await wait(page, '.life-chat-welcome__example-text')
      const [panelSize, rowSize, headingSize, exampleSize, headingOffset, exampleOffset] =
        await Promise.all([
          panel.size(),
          row.size(),
          heading.size(),
          example.size(),
          heading.offset(),
          example.offset(),
        ])
      // 原发布版按钮只有一行的高度，三行容器盖不住实际内容。
      if (process.env.MULU_LIFE_CHAT_WELCOME_SCREENSHOT)
        await program.screenshot({ path: process.env.MULU_LIFE_CHAT_WELCOME_SCREENSHOT })
      expect(panelSize.height + 2).toBeGreaterThanOrEqual(rowSize.height * 3)
      expect(exampleOffset.top + 1).toBeGreaterThanOrEqual(headingOffset.top + headingSize.height)
      expect(exampleSize.height).toBeGreaterThan(0)
      const before = await state()
      await row.tap()
      expect(await (await wait(page, 'textarea')).property('value')).toBe('本月餐饮花了多少')
      expect(await state()).toEqual(before)
    } finally {
      await program.navigateBack()
    }
  }, 30_000)

  test('从真实聊天输入，打开同意卡，查账修改并查回原保存结果', async () => {
    const page = await program.navigateTo('/subpackages/ledger/life-chat/index?scope=all')
    await ask(page, '查一下昨天的打车账')
    expect((await state()).actions).toEqual(['status'])
    await tap(page, 'life-chat-consent')
    await wait(page, '[data-testid="life-chat-answer"]')
    await ask(page, '把它改成32元')
    const card = await wait(page, '[data-testid="life-chat-confirm-card"]')
    expect(await card.text()).toContain('32.00')
    await ask(page, '可以')
    expect((await state()).writes).toBe(0)
    await tap(page, 'life-chat-confirm')
    await tap(page, 'life-chat-recover')
    await wait(page, '[data-testid="life-chat-saved"]')
    expect(await state()).toEqual({
      actions: ['status', 'open', 'ask', 'ask', 'ask', 'confirm', 'recover'],
      writes: 1,
    })
    if (process.env.MULU_LIFE_CHAT_SCREENSHOT)
      await program.screenshot({ path: process.env.MULU_LIFE_CHAT_SCREENSHOT })
    await program.navigateBack()
  }, 45_000)

  // 比较实际布局，防止取消按钮再次出现在整理提示上方。
  test('取消整理紧跟在进度下方，取消后不再显示待确认账单', async () => {
    // 用独立页面隔开其他场景的记账草稿。
    const page = await program.navigateTo('/subpackages/ledger/life-chat/index?scope=ledger')
    try {
      // 保留恢复入口，让取消后仍能收到原回复。
      await program.evaluate(() => {
        // 只暂停本场景的整理操作。
        const fixture = getApp().__lifeChatFixture
        fixture.holdDraft = new Promise((resolve) => {
          fixture.releaseDraft = resolve
        })
      })
      await ask(page, '小电驴花了1.88，地铁花了3')
      await tap(page, 'life-chat-consent')
      // 用实际按钮和提示的边界检查上下关系。
      const cancel = await (await wait(page, '[data-testid="life-chat-cancel-draft"]')).$('button')
      const progress = await wait(page, '[data-testid="life-chat-progress"]')
      expect((await cancel.offset()).top + 1).toBeGreaterThanOrEqual(
        (await progress.offset()).top + (await progress.size()).height,
      )
      await cancel.tap()
      // 微信先派发组件点击事件，等页面实际发出取消后再让原回复到达。
      await page.waitFor(500)
      expect(await program.evaluate(() => getApp().__lifeChatFixture.calls)).toContain(
        'ledgerBookkeeping:cancelDraft',
      )
      await program.evaluate(() => getApp().__lifeChatFixture.releaseDraft())
      await page.waitFor(300)
      expect(await page.$('.life-chat__progress')).toBeNull()
      expect(Boolean(await find(page, '[data-testid="smart-draft-confirm"]'))).toBe(false)
      expect((await state()).writes).toBe(0)
    } finally {
      // 检查中断时也解除暂停，避免影响后续页面。
      await program.evaluate(() => {
        const fixture = getApp().__lifeChatFixture
        fixture.releaseDraft?.()
        delete fixture.releaseDraft
        delete fixture.holdDraft
      })
      await program.navigateBack()
    }
  }, 30_000)

  test('记账首句只显示一次，可以直接核对两笔消费', async () => {
    const page = await program.navigateTo('/subpackages/ledger/life-chat/index?scope=all')
    try {
      const text = '小电驴花了1.88，地铁花了3'
      await ask(page, text)
      await tap(page, 'life-chat-consent')
      await wait(page, '[data-testid="smart-draft-confirm"]')
      const bubbles = await page.$$('.life-chat__bubble--mine')
      expect(await Promise.all(bubbles.map((bubble) => bubble.text()))).toEqual([text])
      expect(await (await wait(page, '[data-testid="smart-draft-entry-0"]')).text()).toContain('小电驴')
      expect(await (await wait(page, '[data-testid="smart-draft-entry-1"]')).text()).toContain('地铁')
      expect((await state()).writes).toBe(0)
    } finally {
      await program.navigateBack()
    }
  })

  test('从事项助手发送列表问题后直接显示事项名称和截止日', async () => {
    const page = await program.navigateTo('/subpackages/ledger/life-chat/index?scope=task')
    try {
      await ask(page, '我现在记录了什么事项了')
      await tap(page, 'life-chat-consent')
      const answer = await wait(page, '[data-testid="life-chat-answer"]')
      expect(await answer.text()).toContain('交电费 · 2026-12-11 截止')
      expect((await state()).actions).toEqual(['status', 'open', 'ask'])
    } finally {
      await program.navigateBack()
    }
  })

  test('选中待改账目后补一句日期，仍能核对金额并继续处理剩余账目', async () => {
    const page = await program.navigateTo('/subpackages/ledger/life-chat/index?scope=all')
    try {
      await ask(page, '地铁9.6改成4.8，小电驴1.98改成0.99')
      await tap(page, 'life-chat-consent')
      // 微信模拟器需要点 Wot 选项内部绑定点击事件的实际行。
      const choice = await wait(page, '[data-testid="life-chat-choice-0"]')
      const row = await choice.$('.wd-cell')
      expect(row).toBeTruthy()
      await row.tap()
      expect(await (await wait(page, '.life-card--message')).text()).toContain('请补充这笔账的日期')
      await ask(page, '今天的')
      const card = await wait(page, '[data-testid="life-chat-confirm-card"]')
      expect(await card.text()).toContain('9.60')
      expect(await card.text()).toContain('4.80')
      expect((await state()).writes).toBe(0)
      await tap(page, 'life-chat-confirm')
      await wait(page, '[data-testid="life-chat-saved"]')
      await wait(page, '[data-testid="life-chat-resume"]')
      expect((await state()).writes).toBe(1)
    } finally {
      await program.navigateBack()
    }
  })

  test('逐一点击三个栏目入口，打开对应聊天并返回原页', async () => {
    await program.navigateTo('/pages/index/index')
    const entries = [
      ['/pages/index/index', 'task-life-chat', 'task', '记下一件小事'],
      ['/pages/ledger/index', 'ledger-home-ai-entry', 'ledger', '聊聊家里的账'],
      ['/pages/footprint/index', 'footprint-life-chat', 'footprint', '最近去了哪里？'],
    ]
    for (const [path, button, scope, introduction] of entries) {
      const original =
        path === '/pages/index/index' ? await program.currentPage() : await program.navigateTo(path)
      await tap(original, button)
      const chat = await waitForPath('subpackages/ledger/life-chat/index')
      expect(chat.query.scope).toBe(scope)
      expect(await (await wait(chat, '.life-chat-welcome__title')).text()).toBe(introduction)
      await program.navigateBack()
      await waitForPath(original.path)
      if (path !== '/pages/index/index') await program.navigateBack()
    }
  }, 60_000)
})
