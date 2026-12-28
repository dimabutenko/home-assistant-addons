package main

import (
	"strings"
	"testing"
)

func TestAlertCommands(t *testing.T) {
	for _, c := range []struct {
		state alertState
		want  []string
	}{
		{alertState{}, []string{"motion -1 color red@0", "sound -1 color yellow@0"}},
		{alertState{Sound: true}, []string{"sound -1 x 0\n", "sound -1 t 80\n", "color yellow@1"}},
		{alertState{Motion: true, Sound: true}, []string{"color red@1", "sound -1 w iw-160\n", "color yellow@1"}},
	} {
		got := c.state.commands()
		for _, want := range c.want {
			if !strings.Contains(got, want) {
				t.Errorf("%+v: no %q in %q", c.state, want, got)
			}
		}
	}
}
