//go:build !windows

package main

func wbLocalVolume(_ string) bool { return true }
