package main

import (
	"context"
	"sync/atomic"
)

// App 壳应用：极薄，无 Go↔JS 绑定（业务前端由后端同源服务，壳只负责进程编排 + 开窗）。
type App struct {
	ctx         context.Context
	iconApplied atomic.Bool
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

// startup is called when the app starts.
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.ensureTaskbarIcon()
}

// domReady is called after the frontend DOM is loaded; retries icon binding to avoid window creation races.
func (a *App) domReady(ctx context.Context) {
	a.ensureTaskbarIcon()
}
