package main

import (
	"context"
	"log"
	"sync"
	"sync/atomic"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// App 壳应用：极薄，无 Go↔JS 绑定（业务前端由后端同源服务，壳只负责进程编排 + 开窗 + 系统托盘）。
type App struct {
	ctx         context.Context
	iconApplied atomic.Bool
	quitting    atomic.Bool

	trayMu sync.Mutex
	tray   *trayManager
}

func NewApp() *App {
	return &App{}
}

func (a *App) ensureTaskbarIcon() {
	if a.iconApplied.Load() {
		return
	}
	if applyWindowTaskbarIcon() {
		a.iconApplied.Store(true)
	}
}

func (a *App) hasTray() bool {
	a.trayMu.Lock()
	defer a.trayMu.Unlock()
	return a.tray != nil
}

func (a *App) stopTray() {
	a.trayMu.Lock()
	tm := a.tray
	a.tray = nil
	a.trayMu.Unlock()
	if tm != nil {
		tm.Stop()
	}
}

func (a *App) showMainWindow() {
	if a.ctx == nil {
		return
	}
	wailsRuntime.WindowShow(a.ctx)
	wailsRuntime.WindowUnminimise(a.ctx)
	bringWailsWindowToFront()
	a.ensureTaskbarIcon()
}

func (a *App) quitFromTray() {
	a.quitting.Store(true)
	a.stopTray()
	if a.ctx != nil {
		wailsRuntime.Quit(a.ctx)
	}
}

// startup is called when the app starts.
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.ensureTaskbarIcon()

	tm, err := startTray(a.showMainWindow, a.quitFromTray)
	if err != nil {
		log.Printf("[wails-shell] 初始化系统托盘失败（降级为关闭直接退出）: %v", err)
		return
	}
	a.trayMu.Lock()
	a.tray = tm
	a.trayMu.Unlock()
}

// domReady is called after the frontend DOM is loaded; retries icon binding to avoid window creation races.
func (a *App) domReady(ctx context.Context) {
	a.ensureTaskbarIcon()
}

// beforeClose 拦截关闭按钮：若非托盘显式退出且托盘已就绪，则隐藏到系统托盘保持后端与 MCP 常驻。
func (a *App) beforeClose(ctx context.Context) bool {
	if a.quitting.Load() || !a.hasTray() {
		return false
	}
	wailsRuntime.WindowHide(ctx)
	return true
}

// shutdown 应用退出时清理托盘图标，避免残留幽灵图标。
func (a *App) shutdown(ctx context.Context) {
	a.stopTray()
}
