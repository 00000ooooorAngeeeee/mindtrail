//go:build windows

package main

import (
	"fmt"
	"log"
	"runtime"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

const (
	trayWindowClass = "TrailMindTrayMsgWindow"
	trayTooltip     = "思迹 TrailMind"

	trayIconUID    = 1
	wmTrayCallback = 0x8000 + 1 // WM_APP + 1
	wmTrayWakeMain = 0x8000 + 2 // WM_APP + 2（二次启动唤醒已运行实例）

	trayMenuShow = 1001
	trayMenuQuit = 1002

	nimAdd    = 0x00000000
	nimDelete = 0x00000002

	nifMessage = 0x00000001
	nifIcon    = 0x00000002
	nifTip     = 0x00000004

	wmNull          = 0x0000
	wmDestroy       = 0x0002
	wmClose         = 0x0010
	wmLButtonUp     = 0x0202
	wmLButtonDblClk = 0x0203
	wmRButtonUp     = 0x0205

	mfString    = 0x00000000
	mfSeparator = 0x00000800

	tpmLeftAlign   = 0x0000
	tpmRightButton = 0x0002
	tpmBottomAlign = 0x0020
	tpmReturnCmd   = 0x0100

	idiApplication = 32512
	swShow         = 5
	swRestore      = 9

	errClassAlreadyExists syscall.Errno = 1410
)

type winGUID struct {
	Data1 uint32
	Data2 uint16
	Data3 uint16
	Data4 [8]byte
}

// notifyIconDataW 对齐 64 位 Windows NOTIFYICONDATAW（976 字节）。
type notifyIconDataW struct {
	CbSize           uint32
	_                uint32
	HWnd             uintptr
	UID              uint32
	UFlags           uint32
	UCallbackMessage uint32
	_                uint32
	HIcon            uintptr
	SzTip            [128]uint16
	DwState          uint32
	DwStateMask      uint32
	SzInfo           [256]uint16
	UVersion         uint32
	SzInfoTitle      [64]uint16
	DwInfoFlags      uint32
	GuidItem         winGUID
	HBalloonIcon     uintptr
}

// wndClassExW 对齐 64 位 Windows WNDCLASSEXW（80 字节）。
type wndClassExW struct {
	CbSize        uint32
	Style         uint32
	LpfnWndProc   uintptr
	CbClsExtra    int32
	CbWndExtra    int32
	HInstance     uintptr
	HIcon         uintptr
	HCursor       uintptr
	HbrBackground uintptr
	LpszMenuName  *uint16
	LpszClassName *uint16
	HIconSm       uintptr
}

type winPoint struct {
	X int32
	Y int32
}

type winMsg struct {
	HWnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      winPoint
}

var (
	trayShell32          = syscall.NewLazyDLL("shell32.dll")
	procShellNotifyIconW = trayShell32.NewProc("Shell_NotifyIconW")

	procRegisterClassExW       = iconUser32.NewProc("RegisterClassExW")
	procCreateWindowExW        = iconUser32.NewProc("CreateWindowExW")
	procDefWindowProcW         = iconUser32.NewProc("DefWindowProcW")
	procDestroyWindow          = iconUser32.NewProc("DestroyWindow")
	procGetMessageW            = iconUser32.NewProc("GetMessageW")
	procTranslateMessage       = iconUser32.NewProc("TranslateMessage")
	procDispatchMessageW       = iconUser32.NewProc("DispatchMessageW")
	procPostQuitMessage        = iconUser32.NewProc("PostQuitMessage")
	procPostMessageW           = iconUser32.NewProc("PostMessageW")
	procFindWindowW            = iconUser32.NewProc("FindWindowW")
	procRegisterWindowMessageW = iconUser32.NewProc("RegisterWindowMessageW")
	procLoadIconW              = iconUser32.NewProc("LoadIconW")
	procCreatePopupMenu        = iconUser32.NewProc("CreatePopupMenu")
	procAppendMenuW            = iconUser32.NewProc("AppendMenuW")
	procSetMenuDefaultItem     = iconUser32.NewProc("SetMenuDefaultItem")
	procGetCursorPos           = iconUser32.NewProc("GetCursorPos")
	procSetForegroundWindow    = iconUser32.NewProc("SetForegroundWindow")
	procTrackPopupMenu         = iconUser32.NewProc("TrackPopupMenu")
	procDestroyMenu            = iconUser32.NewProc("DestroyMenu")
	procIsIconic               = iconUser32.NewProc("IsIconic")
	procShowWindow             = iconUser32.NewProc("ShowWindow")

	activeTrayMu        sync.RWMutex
	activeTray          *trayManager
	trayWndProcCallback = syscall.NewCallback(trayWndProc)

	bringFrontMu       sync.Mutex
	bringFrontPID      uint32
	bringFrontCallback = syscall.NewCallback(bringFrontEnumProc)
)

type trayManager struct {
	hwnd              uintptr
	icon              uintptr
	ownsIcon          bool
	taskbarCreatedMsg uint32
	onShow            func()
	onQuit            func()
	stopOnce          sync.Once
	done              chan struct{}
}

// copyUTF16 将 Go 字符串按 UTF-16 写入固定长度缓冲并确保末尾 NUL 终止。
func copyUTF16(dst []uint16, s string) {
	if len(dst) == 0 {
		return
	}
	clear(dst)
	u16, err := syscall.UTF16FromString(s)
	if err != nil {
		return
	}
	if len(u16) >= len(dst) {
		copy(dst[:len(dst)-1], u16[:len(dst)-1])
		dst[len(dst)-1] = 0
		return
	}
	copy(dst, u16)
}

func loadTrayIcon(hInst uintptr) (icon uintptr, owns bool) {
	cxSmall, _, _ := procGetSystemMetrics.Call(smCxSmIcon)
	cySmall, _, _ := procGetSystemMetrics.Call(smCySmIcon)
	w := resolveIconMetric(int(cxSmall), 16)
	h := resolveIconMetric(int(cySmall), 16)
	hIcon, _, _ := procLoadImageW.Call(hInst, uintptr(appIconResourceID), imageIcon, uintptr(w), uintptr(h), lrDefaultColor)
	if hIcon != 0 {
		return hIcon, true
	}
	// 无 #3 内嵌资源时兜底系统默认应用图标（如单测二进制）。
	fallback, _, _ := procLoadIconW.Call(0, uintptr(idiApplication))
	return fallback, false
}

func (m *trayManager) addNotifyIcon() bool {
	var nid notifyIconDataW
	nid.CbSize = uint32(unsafe.Sizeof(nid))
	nid.HWnd = m.hwnd
	nid.UID = trayIconUID
	nid.UFlags = nifMessage | nifIcon | nifTip
	nid.UCallbackMessage = wmTrayCallback
	nid.HIcon = m.icon
	copyUTF16(nid.SzTip[:], trayTooltip)
	ret, _, _ := procShellNotifyIconW.Call(nimAdd, uintptr(unsafe.Pointer(&nid)))
	return ret != 0
}

func (m *trayManager) deleteNotifyIcon() {
	var nid notifyIconDataW
	nid.CbSize = uint32(unsafe.Sizeof(nid))
	nid.HWnd = m.hwnd
	nid.UID = trayIconUID
	procShellNotifyIconW.Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
}

func (m *trayManager) showContextMenu() {
	menu, _, _ := procCreatePopupMenu.Call()
	if menu == 0 {
		return
	}
	defer procDestroyMenu.Call(menu)

	showText, _ := syscall.UTF16PtrFromString("打开主窗口")
	quitText, _ := syscall.UTF16PtrFromString("退出思迹")
	procAppendMenuW.Call(menu, mfString, trayMenuShow, uintptr(unsafe.Pointer(showText)))
	procSetMenuDefaultItem.Call(menu, trayMenuShow, 0)
	procAppendMenuW.Call(menu, mfSeparator, 0, 0)
	procAppendMenuW.Call(menu, mfString, trayMenuQuit, uintptr(unsafe.Pointer(quitText)))

	var pt winPoint
	procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	procSetForegroundWindow.Call(m.hwnd)
	cmd, _, _ := procTrackPopupMenu.Call(
		menu,
		tpmRightButton|tpmBottomAlign|tpmLeftAlign|tpmReturnCmd,
		uintptr(pt.X),
		uintptr(pt.Y),
		0,
		m.hwnd,
		0,
	)
	procPostMessageW.Call(m.hwnd, wmNull, 0, 0)

	switch cmd {
	case trayMenuShow:
		if m.onShow != nil {
			go m.onShow()
		}
	case trayMenuQuit:
		if m.onQuit != nil {
			go m.onQuit()
		}
	}
}

func trayWndProc(hwnd, msg, wparam, lparam uintptr) uintptr {
	activeTrayMu.RLock()
	m := activeTray
	activeTrayMu.RUnlock()

	if m != nil && uint32(msg) == m.taskbarCreatedMsg && m.taskbarCreatedMsg != 0 {
		m.addNotifyIcon()
		return 0
	}

	switch uint32(msg) {
	case wmTrayCallback:
		if m == nil {
			return 0
		}
		switch uint32(lparam) {
		case wmLButtonUp, wmLButtonDblClk:
			if m.onShow != nil {
				go m.onShow()
			}
		case wmRButtonUp:
			m.showContextMenu()
		}
		return 0
	case wmTrayWakeMain:
		if m != nil && m.onShow != nil {
			go m.onShow()
		}
		return 0
	case wmClose:
		procDestroyWindow.Call(hwnd)
		return 0
	case wmDestroy:
		if m != nil {
			m.deleteNotifyIcon()
			if m.ownsIcon && m.icon != 0 {
				procDestroyIcon.Call(m.icon)
				m.icon = 0
			}
		}
		procPostQuitMessage.Call(0)
		return 0
	}

	ret, _, _ := procDefWindowProcW.Call(hwnd, msg, wparam, lparam)
	return ret
}

// startTray 在独立锁线程 goroutine 中启动隐藏托盘消息窗口并挂载右下角通知区域图标。
func startTray(onShow func(), onQuit func()) (*trayManager, error) {
	m := &trayManager{
		onShow: onShow,
		onQuit: onQuit,
		done:   make(chan struct{}),
	}
	ready := make(chan error, 1)

	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		defer close(m.done)

		hInst, _, _ := procGetModuleHandleW.Call(0)
		if hInst == 0 {
			ready <- fmt.Errorf("GetModuleHandleW 失败")
			return
		}
		clsPtr, err := syscall.UTF16PtrFromString(trayWindowClass)
		if err != nil {
			ready <- err
			return
		}
		var wc wndClassExW
		wc.CbSize = uint32(unsafe.Sizeof(wc))
		wc.LpfnWndProc = trayWndProcCallback
		wc.HInstance = hInst
		wc.LpszClassName = clsPtr
		if ret, _, errno := procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc))); ret == 0 && errno != errClassAlreadyExists {
			ready <- fmt.Errorf("RegisterClassExW 失败: %v", errno)
			return
		}

		// 注册 TaskbarCreated 广播：Explorer 重启后自动重挂托盘图标。
		tbName, _ := syscall.UTF16PtrFromString("TaskbarCreated")
		tbMsg, _, _ := procRegisterWindowMessageW.Call(uintptr(unsafe.Pointer(tbName)))
		m.taskbarCreatedMsg = uint32(tbMsg)

		winTitle, _ := syscall.UTF16PtrFromString(trayTooltip)
		// 隐藏顶层窗口（parent=0, style=0）：既不出现在任务栏/Alt+Tab，又能接收系统广播消息。
		hwnd, _, errno := procCreateWindowExW.Call(
			0,
			uintptr(unsafe.Pointer(clsPtr)),
			uintptr(unsafe.Pointer(winTitle)),
			0,
			0, 0, 0, 0,
			0, 0, hInst, 0,
		)
		if hwnd == 0 {
			ready <- fmt.Errorf("CreateWindowExW 失败: %v", errno)
			return
		}
		m.hwnd = hwnd
		m.icon, m.ownsIcon = loadTrayIcon(hInst)

		activeTrayMu.Lock()
		activeTray = m
		activeTrayMu.Unlock()

		if !m.addNotifyIcon() {
			log.Printf("[wails-shell] Shell_NotifyIconW(NIM_ADD) 失败，托盘图标可能未挂载")
		}
		ready <- nil

		var msg winMsg
		for {
			r, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
			if int32(r) <= 0 {
				break
			}
			procTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
			procDispatchMessageW.Call(uintptr(unsafe.Pointer(&msg)))
		}

		activeTrayMu.Lock()
		if activeTray == m {
			activeTray = nil
		}
		activeTrayMu.Unlock()
	}()

	if err := <-ready; err != nil {
		return nil, err
	}
	return m, nil
}

// Stop 关闭托盘消息窗口并移除右下角图标（幂等）。
func (m *trayManager) Stop() {
	if m == nil {
		return
	}
	m.stopOnce.Do(func() {
		if m.hwnd != 0 {
			procPostMessageW.Call(m.hwnd, wmClose, 0, 0)
		}
		select {
		case <-m.done:
		case <-time.After(1 * time.Second):
		}
	})
}

// tryWakeExistingTrayInstance 若已有带托盘的思迹实例在运行，发消息唤醒其主窗口并返回 true。
func tryWakeExistingTrayInstance() bool {
	clsPtr, err := syscall.UTF16PtrFromString(trayWindowClass)
	if err != nil {
		return false
	}
	hwnd, _, _ := procFindWindowW.Call(uintptr(unsafe.Pointer(clsPtr)), 0)
	if hwnd == 0 {
		return false
	}
	procPostMessageW.Call(hwnd, wmTrayWakeMain, 0, 0)
	return true
}

func bringFrontEnumProc(hwnd, _ uintptr) uintptr {
	var pid uint32
	procGetWindowThreadProcess.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid != bringFrontPID {
		return 1
	}
	var classBuf [64]uint16
	n, _, _ := procGetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&classBuf[0])), uintptr(len(classBuf)))
	if n == 0 || syscall.UTF16ToString(classBuf[:n]) != wailsWindowClass {
		return 1
	}
	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		procShowWindow.Call(hwnd, swRestore)
	} else {
		procShowWindow.Call(hwnd, swShow)
	}
	procSetForegroundWindow.Call(hwnd)
	return 1
}

// bringWailsWindowToFront 将当前进程的主窗口还原并置于前台。
func bringWailsWindowToFront() {
	selfPID, _, _ := procGetCurrentProcessId.Call()
	bringFrontMu.Lock()
	bringFrontPID = uint32(selfPID)
	procEnumWindows.Call(bringFrontCallback, 0)
	bringFrontMu.Unlock()
}
