// 节点样式预设：低饱和 8 色文具色板（统一圆角卡片，已移除冗余节点形状切换）。
// CSS 侧经 --node-bg/--node-border 变量消费（mindmap.css），色值单源在此维护。

export interface NodeColorOption {
  id: string
  label: string
  bg: string
  border: string
}

/** 预设文具色板（低饱和纸面质感，契合办公静音版）；default 为主题白底，其余为浅底深边。 */
export const NODE_COLORS: NodeColorOption[] = [
  { id: 'default', label: '纸白', bg: '#ffffff', border: '#d8d6ce' },
  { id: 'indigo', label: '雾蓝', bg: '#edf2f6', border: '#6b849e' },
  { id: 'green', label: '苔绿', bg: '#eef3ec', border: '#6b8262' },
  { id: 'amber', label: '麦穗', bg: '#f7f1e3', border: '#b6975d' },
  { id: 'red', label: '陶土', bg: '#f6ece9', border: '#b26d5c' },
  { id: 'purple', label: '烟紫', bg: '#f1edf5', border: '#857396' },
  { id: 'cyan', label: '鸦青', bg: '#ebf3f2', border: '#5e8a87' },
  { id: 'pink', label: '藕粉', bg: '#f5eded', border: '#a57678' },
]

/** 按颜色名取色板，未知名回退默认（兼容旧数据/未知值）。 */
export function nodeColor(id: string | undefined): NodeColorOption {
  return NODE_COLORS.find((c) => c.id === id) ?? NODE_COLORS[0]
}
