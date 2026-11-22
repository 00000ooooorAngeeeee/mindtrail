import { describe, expect, it } from 'vitest'
import { entrySummaryText, entryToNodes, linkedNodeForEntry, tapeHeadCode } from './tapeMeta'

describe('entryToNodes（挂接关系反查）', () => {
  it('条目 → 节点列表，保持节点出现顺序', () => {
    expect(entryToNodes({ n1: [11, 12], n2: [12, 13] })).toEqual({
      11: ['n1'],
      12: ['n1', 'n2'],
      13: ['n2'],
    })
  })

  it('空挂接图返回空对象', () => {
    expect(entryToNodes(null)).toEqual({})
    expect(entryToNodes({})).toEqual({})
  })
})

describe('linkedNodeForEntry（纸张带点击条目跳节点）', () => {
  const links = { n1: [11, 12], n2: [13] }

  it('优先返回当前选中节点（该节点确实挂接该条目）', () => {
    expect(linkedNodeForEntry(12, links, 'n1')).toBe('n1')
  })

  it('当前选中节点未挂接该条目时回退首个挂接节点', () => {
    expect(linkedNodeForEntry(12, links, 'n2')).toBe('n1')
    expect(linkedNodeForEntry(12, links, 'n9')).toBe('n1')
  })

  it('未挂接返回 null', () => {
    expect(linkedNodeForEntry(99, links, 'n1')).toBeNull()
  })
})

describe('entrySummaryText（纸张带条目摘要）', () => {
  it('Markdown 标题/列表/引用与行内标记压成单行纯文本', () => {
    expect(entrySummaryText('## 决策\n- 用 **Wails** 打包\n> 引用行')).toBe('决策 用 Wails 打包 引用行')
  })

  it('行内代码反引号移除、折叠多余空白', () => {
    expect(entrySummaryText('运行 `npm run build`   然后  提交')).toBe('运行 npm run build 然后 提交')
  })

  it('超长截断加省略号', () => {
    expect(entrySummaryText('一二三四五六', 4)).toBe('一二三四…')
  })

  it('空内容返回空串', () => {
    expect(entrySummaryText(null)).toBe('')
    expect(entrySummaryText('   \n ')).toBe('')
  })
})

describe('tapeHeadCode（纸张带头部短码）', () => {
  it('短码 + 计数（88px 宽容不下会话标题）', () => {
    expect(tapeHeadCode(1, 5)).toBe('#1 · 5 条')
    expect(tapeHeadCode(27, 0)).toBe('#27 · 0 条')
  })

  it('无会话返回「尚无记录」，非法计数归 0', () => {
    expect(tapeHeadCode(null, 3)).toBe('尚无记录')
    expect(tapeHeadCode(undefined, 3)).toBe('尚无记录')
    expect(tapeHeadCode(2, Number.NaN)).toBe('#2 · 0 条')
  })
})
