// Wails v2 runtime 类型（仅 Wails 壳内可用；vite dev / 浏览器验收环境无 window.runtime）。
// 壳以 wails.localhost 同源反代后端页面，Wails 自动注入 /wails/runtime.js。
// 参考 desktop/wails/frontend/wailsjs/runtime/runtime.d.ts（壳构建时由 wails 生成）。

export interface WailsRuntime {
  WindowMinimise(): void
  WindowMaximise(): void
  WindowUnmaximise(): void
  WindowToggleMaximise(): void
  WindowIsMaximised(): Promise<boolean>
  Quit(): void
}

declare global {
  interface Window {
    runtime?: WailsRuntime
  }
}

export {}
