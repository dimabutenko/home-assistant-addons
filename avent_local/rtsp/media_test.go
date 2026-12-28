package main

import (
	"bytes"
	"testing"
)

func TestParameterSets(t *testing.T) {
	stap := []byte{nalSTAPA, 0, 2, 0x67, 1, 0, 2, 0x68, 2}
	sps, pps := parameterSets(stap)
	if !bytes.Equal(sps, []byte{0x67, 1}) || !bytes.Equal(pps, []byte{0x68, 2}) {
		t.Fatalf("got %x %x", sps, pps)
	}
	if sps, pps := parameterSets([]byte{0x67, 9}); sps == nil || pps != nil {
		t.Fatal("single SPS not read")
	}
	parameterSets([]byte{nalSTAPA, 0xff, 0xff}) // truncated, must not panic
}

func TestEndsPicture(t *testing.T) {
	for _, c := range []struct {
		payload []byte
		want    bool
	}{
		{[]byte{0x65, 0}, true},
		{[]byte{0x67, 0}, false},
		{[]byte{0x7c, 0x45}, true},  // FU-A end of an IDR
		{[]byte{0x7c, 0x85}, false}, // FU-A start
		{nil, false},
	} {
		if got := endsPicture(c.payload); got != c.want {
			t.Errorf("%x: got %v", c.payload, got)
		}
	}
}

func TestMulaw(t *testing.T) {
	// G.711 reference points: silence, positive and negative full scale.
	for sample, want := range map[int]byte{0: 0xff, 32767: 0x80, -32768: 0x00} {
		if got := mulaw(sample); got != want {
			t.Errorf("%d: got %#x, want %#x", sample, got, want)
		}
	}
	if n := len(mulaw8k(make([]byte, 640))); n != 160 {
		t.Errorf("20 ms must give 160 samples, got %d", n)
	}
}
