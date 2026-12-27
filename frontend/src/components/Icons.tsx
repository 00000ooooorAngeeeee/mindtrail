// 全站统一 1.5px 线性 SVG 图标集（替换零散 Emoji，保持界面原型 02「办公静音版」克制质感）。
import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function baseProps(size: number, props: IconProps): SVGProps<SVGSVGElement> {
  const { size: _ignore, ...rest } = props
  return {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    ...rest,
  }
}

export function IconMindmap({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="1.8" y="6" width="4" height="4" rx="1" />
      <rect x="10.2" y="2.2" width="4" height="3.6" rx="1" />
      <rect x="10.2" y="10.2" width="4" height="3.6" rx="1" />
      <path d="M5.8 8H8M8 8V4h2.2M8 8v4h2.2" />
    </svg>
  )
}

export function IconSession({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M2.5 3.5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5v-2.5H2.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z" />
      <path d="M5 6.8h6M5 9h3.5" />
    </svg>
  )
}

export function IconLink({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M6.8 9.2a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5L7.6 4.9" />
      <path d="M9.2 6.8a2.5 2.5 0 0 0-3.5 0l-2 2a2.5 2.5 0 0 0 3.5 3.5l1.2-1.2" />
    </svg>
  )
}

export function IconNode({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M2.2 8h3.6M10.2 8h3.6" />
    </svg>
  )
}

export function IconGrip({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)} fill="currentColor" stroke="none">
      <circle cx="5.5" cy="3.8" r="1.15" />
      <circle cx="10.5" cy="3.8" r="1.15" />
      <circle cx="5.5" cy="8" r="1.15" />
      <circle cx="10.5" cy="8" r="1.15" />
      <circle cx="5.5" cy="12.2" r="1.15" />
      <circle cx="10.5" cy="12.2" r="1.15" />
    </svg>
  )
}

export function IconPlus({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  )
}

export function IconChevronDown({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4.2 6.2 8 10l3.8-3.8" />
    </svg>
  )
}

export function IconTag({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M2.4 7.8V3.4a1 1 0 0 1 1-1h4.4l5.8 5.8a1 1 0 0 1 0 1.4l-4 4a1 1 0 0 1-1.4 0L2.4 7.8Z" />
      <circle cx="5.5" cy="5.5" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconCommit({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="8" cy="8" r="2.4" />
      <path d="M1.8 8h3.8M10.4 8h3.8" />
    </svg>
  )
}

export function IconSidebarToggle({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.6" />
      <path d="M6.2 2.8v10.4" />
    </svg>
  )
}

export function IconArrowLeft({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M12.5 8H3.5M7 4.2 3.2 8 7 11.8" />
    </svg>
  )
}

export function IconArrowRight({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3.5 8h9M9 4.2 12.8 8 9 11.8" />
    </svg>
  )
}

export function IconSearch({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="7.2" cy="7.2" r="4.2" />
      <path d="m10.5 10.5 3 3" />
    </svg>
  )
}

export function IconTimeline({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M8 4.8V8l2.2 1.4" />
    </svg>
  )
}

export function IconMcp({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.6" y="2.6" width="4.4" height="4.4" rx="1" />
      <rect x="9" y="2.6" width="4.4" height="4.4" rx="1" />
      <rect x="2.6" y="9" width="4.4" height="4.4" rx="1" />
      <circle cx="11.2" cy="11.2" r="2.2" />
    </svg>
  )
}

export function IconSettings({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M6.8 1.9h2.4l.4 1.8a4.7 4.7 0 0 1 1.3.7l1.7-.6 1.2 2.1-1.3 1.2a5 5 0 0 1 0 1.8l1.3 1.2-1.2 2.1-1.7-.6a4.7 4.7 0 0 1-1.3.7l-.4 1.8H6.8l-.4-1.8a4.7 4.7 0 0 1-1.3-.7l-1.7.6-1.2-2.1 1.3-1.2a5 5 0 0 1 0-1.8L2.2 5.9l1.2-2.1 1.7.6a4.7 4.7 0 0 1 1.3-.7l.4-1.8Z" />
      <circle cx="8" cy="8" r="2.1" />
    </svg>
  )
}

export function IconSun({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="8" cy="8" r="2.8" />
      <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1" />
    </svg>
  )
}

export function IconMoon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M12.9 9.8A5.2 5.2 0 1 1 6.2 3.1a4.2 4.2 0 0 0 6.7 6.7Z" />
    </svg>
  )
}

export function IconSort({ size = 13, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M2.5 4.8h11M2.5 8h7M2.5 11.2h4" />
    </svg>
  )
}

export function IconMore({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)} fill="currentColor" stroke="none">
      <circle cx="3.8" cy="8" r="1.25" />
      <circle cx="8" cy="8" r="1.25" />
      <circle cx="12.2" cy="8" r="1.25" />
    </svg>
  )
}

export function IconActiveGrid({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)} fill="currentColor" stroke="none">
      <circle cx="5.2" cy="5.2" r="1.5" />
      <circle cx="10.8" cy="5.2" r="1.5" />
      <circle cx="5.2" cy="10.8" r="1.5" />
      <circle cx="10.8" cy="10.8" r="1.5" />
    </svg>
  )
}

export function IconPalette({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M8 2.2a5.8 5.8 0 1 0 0 11.6c.9 0 1.4-.6 1.4-1.3 0-.4-.2-.8-.4-1.1-.3-.4-.1-.9.4-.9h1.2a3.2 3.2 0 0 0 3.2-3.2c0-2.9-2.6-5.1-5.8-5.1Z" />
      <circle cx="5.4" cy="7.2" r=".7" fill="currentColor" stroke="none" />
      <circle cx="7.9" cy="5.2" r=".7" fill="currentColor" stroke="none" />
      <circle cx="10.6" cy="6.6" r=".7" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconArchive({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.2" y="2.8" width="11.6" height="2.8" rx=".8" />
      <path d="M3.4 5.6v6.6a1.1 1.1 0 0 0 1.1 1.1h7a1.1 1.1 0 0 0 1.1-1.1V5.6" />
      <path d="M6.4 8.6h3.2" />
    </svg>
  )
}

export function IconGitCommit({ size = 12, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="8" cy="8" r="2.7" />
      <path d="M1.8 8h3.5M10.7 8h3.5" />
    </svg>
  )
}

export function IconMonitor({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.2" y="2.8" width="11.6" height="8" rx="1.2" />
      <path d="M6 13.2h4M8 10.8v2.4" />
    </svg>
  )
}

export function IconClose({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8" />
    </svg>
  )
}

export function IconPencil({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M11.4 2.4a1.6 1.6 0 0 1 2.2 2.2L5.8 12.4 2.4 13.6l1.2-3.4 7.8-7.8Z" />
      <path d="m9.8 4 2.2 2.2" />
    </svg>
  )
}

export function IconTrash({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M2.6 4.4h10.8" />
      <path d="M5.8 4.4V3a1 1 0 0 1 1-1h2.4a1 1 0 0 1 1 1v1.4" />
      <path d="M4 4.4l.7 8.4a1.2 1.2 0 0 0 1.2 1.1h4.2a1.2 1.2 0 0 0 1.2-1.1l.7-8.4" />
      <path d="M6.6 7.2v4M9.4 7.2v4" />
    </svg>
  )
}

export function IconCheck({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="m3 8.4 3.2 3.2L13 4.8" />
    </svg>
  )
}

export function IconCopy({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="5.4" y="5.4" width="8" height="8" rx="1.4" />
      <path d="M10.6 5.4V3.8a1.4 1.4 0 0 0-1.4-1.4H3.8a1.4 1.4 0 0 0-1.4 1.4v5.4a1.4 1.4 0 0 0 1.4 1.4h1.6" />
    </svg>
  )
}

export function IconDownload({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M8 2.6v7.8M4.8 7.6 8 10.8l3.2-3.2" />
      <path d="M2.6 12.6h10.8" />
    </svg>
  )
}

export function IconUpload({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M8 10.6V2.8M4.8 5.8 8 2.6l3.2 3.2" />
      <path d="M2.6 12.6h10.8" />
    </svg>
  )
}

export function IconPin({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="m9.6 2.4 4 4-1.8 1.8-.9-.2-2.6 2.6.2 1.8-1.4 1.4-2.5-2.5-2.2 2.2M4.4 6.6 2.6 4.8 4 3.4l1.8.2 2.6-2.6-.2-1.8" transform="translate(0.5 0.5) scale(0.92)" />
    </svg>
  )
}

export function IconLayout({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.2" y="2.4" width="4.4" height="4.4" rx="1" />
      <rect x="9.4" y="2.4" width="4.4" height="4.4" rx="1" />
      <rect x="2.2" y="9.2" width="4.4" height="4.4" rx="1" />
      <rect x="9.4" y="9.2" width="4.4" height="4.4" rx="1" />
    </svg>
  )
}

export function IconCrosshair({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="8" cy="8" r="4.4" />
      <path d="M8 1.8v2.4M8 11.8v2.4M1.8 8h2.4M11.8 8h2.4" />
      <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconUnlink({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="m6.4 9.6-1.2 1.2a2.4 2.4 0 0 1-3.4-3.4l1.8-1.8a2.4 2.4 0 0 1 3.4 0" />
      <path d="m9.6 6.4 1.2-1.2a2.4 2.4 0 0 1 3.4 3.4l-1.8 1.8a2.4 2.4 0 0 1-3.4 0" />
      <path d="m2.4 2.4 11.2 11.2" />
    </svg>
  )
}

export function IconUndo({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M5.4 3.2 2.4 6.2l3 3" />
      <path d="M2.6 6.2h6.8a4 4 0 1 1 0 8H6.8" />
    </svg>
  )
}

export function IconRedo({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="m10.6 3.2 3 3-3 3" />
      <path d="M13.4 6.2H6.6a4 4 0 1 0 0 8h2.6" />
    </svg>
  )
}

export function IconFitView({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M2.4 5.8V3.6a1.2 1.2 0 0 1 1.2-1.2h2.2M10.2 2.4h2.2a1.2 1.2 0 0 1 1.2 1.2v2.2M13.6 10.2v2.2a1.2 1.2 0 0 1-1.2 1.2h-2.2M5.8 13.6H3.6a1.2 1.2 0 0 1-1.2-1.2v-2.2" />
      <rect x="5.6" y="5.6" width="4.8" height="4.8" rx=".8" />
    </svg>
  )
}

export function IconCornerUpLeft({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M6.4 3.4 2.8 7l3.6 3.6" />
      <path d="M3 7h7.2a3 3 0 0 1 3 3v3" />
    </svg>
  )
}

export function IconBookmark({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4 2.6h8a1 1 0 0 1 1 1v10l-5-3-5 3v-10a1 1 0 0 1 1-1Z" />
    </svg>
  )
}
