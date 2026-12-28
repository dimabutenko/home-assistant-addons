package main

import "encoding/binary"

// The functions here are pure: they read H.264 RTP payloads (RFC 6184) and convert audio.

const (
	nalSlice = 1
	nalIDR   = 5
	nalSPS   = 7
	nalPPS   = 8
	nalSTAPA = 24
	nalFUA   = 28
)

// parameterSets returns the SPS and PPS a payload carries whole, alone or in a STAP-A.
func parameterSets(p []byte) (sps, pps []byte) {
	take := func(nal []byte) {
		if len(nal) == 0 {
			return
		}
		switch nal[0] & 0x1f {
		case nalSPS:
			sps = append([]byte(nil), nal...)
		case nalPPS:
			pps = append([]byte(nil), nal...)
		}
	}
	if len(p) == 0 {
		return
	}
	if p[0]&0x1f != nalSTAPA {
		take(p)
		return
	}
	for i := 1; i+2 <= len(p); {
		n := int(binary.BigEndian.Uint16(p[i:]))
		i += 2
		if i+n > len(p) {
			break
		}
		take(p[i : i+n])
		i += n
	}
	return
}

// endsPicture reports whether a payload is the last one of a picture (the RTP marker).
func endsPicture(p []byte) bool {
	if len(p) < 2 {
		return false
	}
	switch p[0] & 0x1f {
	case nalSlice, nalIDR:
		return true
	case nalFUA:
		t := p[1] & 0x1f
		return p[1]&0x40 != 0 && (t == nalSlice || t == nalIDR)
	}
	return false
}

// mulaw8k turns 16 kHz signed 16-bit little-endian PCM into 8 kHz G.711 mu-law.
func mulaw8k(pcm []byte) []byte {
	out := make([]byte, 0, len(pcm)/4)
	for i := 0; i+4 <= len(pcm); i += 4 {
		a := int(int16(binary.LittleEndian.Uint16(pcm[i:])))
		b := int(int16(binary.LittleEndian.Uint16(pcm[i+2:])))
		out = append(out, mulaw((a+b)/2))
	}
	return out
}

func mulaw(sample int) byte {
	sign := 0
	if sample < 0 {
		sample, sign = -sample, 0x80
	}
	sample = min(sample, 32635) + 0x84
	exponent := 7
	for mask := 0x4000; sample&mask == 0 && exponent > 0; mask >>= 1 {
		exponent--
	}
	return byte(^(sign | exponent<<4 | sample>>(exponent+3)&0x0f))
}
