package main

import "syscall"

func cpuSeconds() float64 {
	h, _ := syscall.GetCurrentProcess()
	var c, e, k, u syscall.Filetime
	if syscall.GetProcessTimes(h, &c, &e, &k, &u) != nil {
		return 0
	}
	// Durations in 100 ns units, not times since 1601.
	d := func(f syscall.Filetime) float64 { return float64(uint64(f.HighDateTime)<<32|uint64(f.LowDateTime)) / 1e7 }
	return d(k) + d(u)
}
