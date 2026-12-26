//go:build windows

package main

import (
	"syscall"
	"testing"
	"unsafe"
)

func TestTrayStructSizes(t *testing.T) {
	if got := unsafe.Sizeof(notifyIconDataW{}); got != 976 {
		t.Fatalf("notifyIconDataW size = %d, expected 976", got)
	}
	if got := unsafe.Sizeof(wndClassExW{}); got != 80 {
		t.Fatalf("wndClassExW size = %d, expected 80", got)
	}
}

func TestCopyUTF16(t *testing.T) {
	var buf [128]uint16
	copyUTF16(buf[:], trayTooltip)
	if got := syscall.UTF16ToString(buf[:]); got != trayTooltip {
		t.Fatalf("copyUTF16 = %q, expected %q", got, trayTooltip)
	}

	var small [4]uint16
	copyUTF16(small[:], "ABCDEFG")
	if small[3] != 0 {
		t.Fatalf("expected NUL terminator at last slot, got %d", small[3])
	}
	if got := syscall.UTF16ToString(small[:]); got != "ABC" {
		t.Fatalf("truncated copyUTF16 = %q, expected %q", got, "ABC")
	}
}

func TestTryWakeExistingTrayInstanceWhenAbsent(t *testing.T) {
	if got := tryWakeExistingTrayInstance(); got {
		t.Fatalf("expected false when no tray window exists")
	}
}
