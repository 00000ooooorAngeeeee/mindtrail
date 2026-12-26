//go:build !windows

package main

type trayManager struct{}

func startTray(onShow func(), onQuit func()) (*trayManager, error) {
	return nil, nil
}

func (m *trayManager) Stop() {}

func tryWakeExistingTrayInstance() bool {
	return false
}

func bringWailsWindowToFront() {}
