package main

import (
	"os/exec"
	"syscall"
)

// dieWithParent keeps a temporary Alloy from surviving a crash of alloy-graph.
func dieWithParent(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGKILL} }
