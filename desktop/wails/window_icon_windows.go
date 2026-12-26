//go:build windows

package main

import (
	"sync"
	"syscall"
	"unsafe"
)

const (
	appIconResourceID = 3
	imageIcon         = 1
	lrDefaultColor    = 0
	wmSetIcon         = 0x0080
	iconSmall         = 0
	iconBig           = 1
	smCxIcon          = 11
	smCyIcon          = 12
	smCxSmIcon        = 49
	smCySmIcon        = 50
	gclpHicon         = ^uintptr(13) // -14 (GCLP_HICON)
	gclpHiconSm       = ^uintptr(33) // -34 (GCLP_HICONSM)
	wailsWindowClass  = "wailsWindow"
)

var (
	iconKernel32                = syscall.NewLazyDLL("kernel32.dll")
	iconUser32                  = syscall.NewLazyDLL("user32.dll")
	procGetModuleHandleW        = iconKernel32.NewProc("GetModuleHandleW")
	procGetCurrentProcessId     = iconKernel32.NewProc("GetCurrentProcessId")
	procGetSystemMetrics        = iconUser32.NewProc("GetSystemMetrics")
	procLoadImageW              = iconUser32.NewProc("LoadImageW")
	procDestroyIcon             = iconUser32.NewProc("DestroyIcon")
	procEnumWindows             = iconUser32.NewProc("EnumWindows")
	procGetWindowThreadProcess  = iconUser32.NewProc("GetWindowThreadProcessId")
	procGetClassNameW           = iconUser32.NewProc("GetClassNameW")
	procSendMessageW            = iconUser32.NewProc("SendMessageW")
	procSetClassLongPtrW        = iconUser32.NewProc("SetClassLongPtrW")

	enumIconMu       sync.Mutex
	enumIconState    struct {
		selfPID uint32
		hBig    uintptr
		hSmall  uintptr
		applied bool
	}
	enumIconCallback = syscall.NewCallback(enumWailsWindowIconProc)
)

func resolveIconMetric(val, fallback int) int {
	if val <= 0 {
		return fallback
	}
	return val
}

func enumWailsWindowIconProc(hwnd, _ uintptr) uintptr {
	var pid uint32
	procGetWindowThreadProcess.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid != enumIconState.selfPID {
		return 1
	}
	var classBuf [64]uint16
	n, _, _ := procGetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&classBuf[0])), uintptr(len(classBuf)))
	if n == 0 || syscall.UTF16ToString(classBuf[:n]) != wailsWindowClass {
		return 1
	}
	if enumIconState.hBig != 0 {
		procSendMessageW.Call(hwnd, wmSetIcon, iconBig, enumIconState.hBig)
		procSetClassLongPtrW.Call(hwnd, gclpHicon, enumIconState.hBig)
	}
	if enumIconState.hSmall != 0 {
		procSendMessageW.Call(hwnd, wmSetIcon, iconSmall, enumIconState.hSmall)
		procSetClassLongPtrW.Call(hwnd, gclpHiconSm, enumIconState.hSmall)
	}
	enumIconState.applied = true
	return 1
}

// applyWindowTaskbarIcon 给当前进程所有 wailsWindow 补齐 ICON_BIG/ICON_SMALL 与窗口类图标。
// Wails v2 内置只设 WM_SETICON(ICON_SMALL) 且 RegisterClass 加载 IDI_APPLICATION 失败，
// 导致任务栏与 Alt+Tab 读取不到大图标。
func applyWindowTaskbarIcon() bool {
	hInst, _, _ := procGetModuleHandleW.Call(0)
	if hInst == 0 {
		return false
	}
	cxBig, _, _ := procGetSystemMetrics.Call(smCxIcon)
	cyBig, _, _ := procGetSystemMetrics.Call(smCyIcon)
	cxSmall, _, _ := procGetSystemMetrics.Call(smCxSmIcon)
	cySmall, _, _ := procGetSystemMetrics.Call(smCySmIcon)

	bigW := resolveIconMetric(int(cxBig), 32)
	bigH := resolveIconMetric(int(cyBig), 32)
	smallW := resolveIconMetric(int(cxSmall), 16)
	smallH := resolveIconMetric(int(cySmall), 16)

	hBig, _, _ := procLoadImageW.Call(hInst, uintptr(appIconResourceID), imageIcon, uintptr(bigW), uintptr(bigH), lrDefaultColor)
	hSmall, _, _ := procLoadImageW.Call(hInst, uintptr(appIconResourceID), imageIcon, uintptr(smallW), uintptr(smallH), lrDefaultColor)
	if hBig == 0 && hSmall == 0 {
		return false
	}

	selfPID, _, _ := procGetCurrentProcessId.Call()

	enumIconMu.Lock()
	enumIconState.selfPID = uint32(selfPID)
	enumIconState.hBig = hBig
	enumIconState.hSmall = hSmall
	enumIconState.applied = false
	procEnumWindows.Call(enumIconCallback, 0)
	applied := enumIconState.applied
	enumIconMu.Unlock()

	if !applied {
		if hBig != 0 {
			procDestroyIcon.Call(hBig)
		}
		if hSmall != 0 {
			procDestroyIcon.Call(hSmall)
		}
	}
	return applied
}
