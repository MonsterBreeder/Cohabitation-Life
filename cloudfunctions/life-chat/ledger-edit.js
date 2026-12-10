// 文件用途：从明确的改金额原话中区分查找条件和新金额，支持继续补充原账日期。
const { beijingDay } = require('./chat-store')

const RELATIVE_DAYS = { 今天: 0, 昨天: -1, 前天: -2 }
const DATE_QUESTION = '请补充这笔账的日期，例如「今天的」或「昨天的」。'
const LEDGER_DATE_REPLY = /^(今天|昨天|前天|\d{4}-\d{2}-\d{2})(?:的)?[。！!\s]*$/u
const AMOUNT_EDIT = /^把?\s*(?:(今天|昨天|前天)\s*的?\s*)?把?\s*([\p{Script=Han}]{1,20}?)\s*的?\s*(\d{1,7}(?:\.\d{1,2})?)\s*元?\s*(?:改成|改为|改到)\s*(\d{1,7}(?:\.\d{1,2})?)\s*元?$/u

// 相对日期始终沿用当前会话的北京时间；绝对日期必须是有效的一天。
function ledgerDate(text, day) {
  const match = LEDGER_DATE_REPLY.exec(text)
  if (!match) return null
  const value = match[1]
  if (Object.hasOwn(RELATIVE_DAYS, value)) {
    return beijingDay(Date.parse(`${day}T00:00:00+08:00`) + RELATIVE_DAYS[value] * 86_400_000)
  }
  const time = Date.parse(`${value}T00:00:00+08:00`)
  return Number.isFinite(time) && beijingDay(time) === value ? value : null
}

// 只接手整句话都符合明确改金额写法的输入，其他表达继续交给原理解入口。
function explicitLedgerEdits(text, day) {
  const parts = text.replace(/[。！!]+$/u, '').split(/[，,；;]/u).map((part) => part.trim())
  if (parts.length > 3) return null
  const edits = []
  let targetDay
  for (const part of parts) {
    const match = AMOUNT_EDIT.exec(part)
    if (!match) return null
    const [, relativeDay, term, before, after] = match
    if (/^(?:不|别|没|未|请勿|如果|假如|假设|比如|要是|能否|能不能|想|请问|查|看|今天|昨天|前天|明天|上周|上月|上次|上个|最近)|(?:是否|不要|改账)/u.test(term)) return null
    const originalAmount = Math.round(Number(before) * 100)
    const newAmount = Math.round(Number(after) * 100)
    if (!originalAmount || !newAmount) return null
    // 后一笔没再提日期时沿用前面明确说过的日期；整句话没有日期就先用其他线索查。
    if (relativeDay) targetDay = ledgerDate(relativeDay, day)
    edits.push({ action: 'ledger_update', evidence: part, target: { term, amountCents: originalAmount, ...(targetDay ? { day: targetDay } : {}) }, changes: { amountCents: newAmount } })
  }
  return edits
}

// 原建议只随签封留在页面，账号与会话核对后才允许补日期。
function askLedgerDate(item, question = DATE_QUESTION) {
  return { response: { kind: 'clarify', question }, payload: { purpose: 'ledger_date', item } }
}

module.exports = { LEDGER_DATE_REPLY, ledgerDate, explicitLedgerEdits, askLedgerDate }
