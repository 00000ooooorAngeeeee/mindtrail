package main

import (
	"os"
	"path/filepath"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"

	"trailmind-shell/internal/orchestrator"
)

// appDir 返回壳 exe 所在目录（%APPDIR%）。release 组装后 mysql/ 与 trailmind-backend/ 与之同级（设计 §4.6 步骤 7）。
func appDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	return filepath.Dir(exe)
}

// runWindow 打开壳窗口：Frameless + 同源反代（ui-spec §3-D）。
//
// 窗口加载的是 http://wails.localhost/（Wails 固定 startURL），AssetServer 只有一个
// newBackendProxy 反代 handler：页面 HTML、静态资源、/api/v1/** 全部经同一 origin 转发到后端
// app-image（127.0.0.1:17860），无 CORS；Wails 在 HTML <head> 注入 /wails/runtime.js，
// 前端因此可用 window.runtime.WindowMinimise/WindowToggleMaximise/Quit/WindowIsMaximised。
// 窗口不内嵌任何前端资源（已删除 //go:embed），desktop/wails/frontend/ 仅作为 wails build
// 所需的 frontend 目录占位（构建流程要求该目录存在，内容不参与运行）。
func runWindow(app *App) error {
	return wails.Run(&options.App{
		Title:     "思迹 TrailMind",
		Width:     1440,
		Height:    900,
		MinWidth:  1080,
		MinHeight: 640,
		Frameless: true,
		AssetServer: &assetserver.Options{
			// 后端默认端口 17860（orchestrator.DefaultBackendPort，127.0.0.1 仅回环）。
			Handler: newBackendProxy("http://127.0.0.1:17860"),
		},
		// 原生窗口边框由产品自绘顶栏取代；主题跟随系统（Frameless 下主要影响 WebView2 的深色偏好）。
		Windows: &windows.Options{Theme: windows.SystemDefault},
		// 浅色纸面背景，避免 WebView 首帧前黑闪（与产品 --bg: #F1EFE9 一致）。
		BackgroundColour: &options.RGBA{R: 241, G: 239, B: 233, A: 255},
		OnStartup:        app.startup,
	})
}

func main() {
	app := NewApp()

	if bindingsMode {
		// 绑定生成模式：不起进程、不开窗（App.Run 生成绑定后退出）。
		if err := runWindow(app); err != nil {
			println("Error:", err.Error())
		}
		return
	}

	shell := orchestrator.New(orchestrator.DefaultDeps())
	// 完整编排（设计 §3、§6）：初始化并起便携 MySQL（13306）→ 起 backend（注入 DB env）→ 开窗（同源反代到后端）→
	// 关窗后反序停 backend（优雅 shutdown + kill 兜底）→ 停 MySQL（mysqladmin shutdown + kill 兜底）。
	err := shell.Run(os.Getenv("APPDATA"), appDir(), func() error {
		return runWindow(app)
	})
	if err != nil {
		println("Error:", err.Error())
	}
}
