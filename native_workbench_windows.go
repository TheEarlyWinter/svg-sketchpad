//go:build windows

package main

import (
	"syscall"
	"unsafe"
)

var wbDriveType = syscall.NewLazyDLL("kernel32.dll").NewProc("GetDriveTypeW")

func wbLocalVolume(volume string) bool {
	u, err := syscall.UTF16PtrFromString(volume + "\\")
	if err != nil {
		return false
	}
	kind, _, _ := wbDriveType.Call(uintptr(unsafe.Pointer(u)))
	return kind == 2 || kind == 3 || kind == 6 // removable, local fixed, RAM disk
}
