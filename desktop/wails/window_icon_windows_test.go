//go:build windows

package main

import "testing"

func TestTaskbarIconConstantsAndMetrics(t *testing.T) {
	big := gclpHicon
	small := gclpHiconSm
	if int64(big) != -14 {
		t.Fatalf("gclpHicon expected -14, got %d", int64(big))
	}
	if int64(small) != -34 {
		t.Fatalf("gclpHiconSm expected -34, got %d", int64(small))
	}
	if got := resolveIconMetric(0, 32); got != 32 {
		t.Fatalf("expected fallback 32, got %d", got)
	}
	if got := resolveIconMetric(-1, 16); got != 16 {
		t.Fatalf("expected fallback 16, got %d", got)
	}
	if got := resolveIconMetric(48, 32); got != 48 {
		t.Fatalf("expected 48, got %d", got)
	}
}

func TestApplyWindowTaskbarIconWithoutWindow(t *testing.T) {
	if got := applyWindowTaskbarIcon(); got {
		t.Fatalf("expected false when test process has no wailsWindow")
	}
}
