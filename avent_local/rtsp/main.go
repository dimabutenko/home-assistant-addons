// Command rtsp serves the monitor's LAN stream over RTSP, starting it only while somebody watches.
// The configuration, credentials included, comes as JSON on stdin. It uses nothing but package lan,
// so it makes no cloud call.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/bluenviron/gortsplib/v5"
	"github.com/bluenviron/gortsplib/v5/pkg/base"
	"github.com/bluenviron/gortsplib/v5/pkg/description"
	"github.com/bluenviron/gortsplib/v5/pkg/format"
	"github.com/pion/rtp"

	"avent_local/rtsp/lan"
)

const (
	user        = "avent"
	idleTimeout = 20 * time.Second
	paramWait   = 8 * time.Second
)

type config struct {
	DeviceID, LocalKey, Password, UID, IP string
	Address                               string
	Port                                  int
	RTSPPassword                          string
}

// source is one running LAN session and the RTSP stream it feeds.
type source struct {
	client *lan.Client
	ready  chan struct{} // closed once SPS and PPS were seen
	cancel context.CancelFunc

	mu       sync.Mutex
	sps, pps []byte
	stream   *gortsplib.ServerStream
	video    *description.Media
	audio    *description.Media
	videoRTP rtpState
	audioRTP rtpState
	lastTS   uint64
	begin    time.Time
}

type rtpState struct {
	seq  uint16
	time uint32
}

type handler struct {
	cfg    config
	server *gortsplib.Server

	mu       sync.Mutex
	current  *source
	sessions int
	idle     *time.Timer

	publishPath  string
	state        alertState
	alert        *alert
	alertViewers int
	alertIdle    *time.Timer
}

func (s *source) onVideo(f *lan.VideoFrame) {
	if len(f.NAL) == 0 {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.sps == nil || s.pps == nil {
		sps, pps := parameterSets(f.NAL)
		if sps != nil {
			s.sps = sps
		}
		if pps != nil {
			s.pps = pps
		}
		if s.sps != nil && s.pps != nil {
			close(s.ready)
		}
	}
	if s.stream == nil {
		return
	}
	// The packets of one picture share a timestamp.
	if f.Timestamp != s.lastTS {
		s.lastTS = f.Timestamp
		s.videoRTP.time = uint32(time.Since(s.begin).Microseconds() * 9 / 100)
	}
	s.videoRTP.seq++
	_ = s.stream.WritePacketRTP(s.video, &rtp.Packet{
		Header: rtp.Header{
			Version: 2, PayloadType: 96, Marker: endsPicture(f.NAL),
			SequenceNumber: s.videoRTP.seq, Timestamp: s.videoRTP.time,
		},
		Payload: append([]byte(nil), f.NAL...),
	})
}

func (s *source) onAudio(f *lan.AudioFrame) {
	if f.SampleRate != 16000 {
		return
	}
	payload := mulaw8k(f.Samples)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stream == nil {
		return
	}
	for len(payload) > 0 {
		n := min(len(payload), 1000)
		s.audioRTP.seq++
		_ = s.stream.WritePacketRTP(s.audio, &rtp.Packet{
			Header:  rtp.Header{Version: 2, PayloadType: 0, SequenceNumber: s.audioRTP.seq, Timestamp: s.audioRTP.time},
			Payload: payload[:n],
		})
		s.audioRTP.time += uint32(n)
		payload = payload[n:]
	}
}

// get returns the running source, starting one when there is none. Callers hold h.mu.
func (h *handler) get() (*source, error) {
	if h.current != nil {
		return h.current, nil
	}
	ctx, cancel := context.WithCancel(context.Background())
	s := &source{ready: make(chan struct{}), cancel: cancel, begin: time.Now()}
	s.client = lan.NewClient(lan.ClientConfig{
		DeviceID: h.cfg.DeviceID, LocalKey: h.cfg.LocalKey, Password: h.cfg.Password, UID: h.cfg.UID, IP: h.cfg.IP,
		OnVideo: s.onVideo,
		OnAudio: s.onAudio,
		OnClosed: func(err error) {
			log.Printf("camera stream closed: %v", err)
			go h.drop(s)
		},
	})
	fail := func(err error) (*source, error) {
		cancel()
		_ = s.client.Close()
		return nil, err
	}
	if err := s.client.Start(ctx); err != nil {
		return fail(err)
	}
	select {
	case <-s.ready:
	case <-time.After(paramWait):
		return fail(errors.New("no video parameter sets from the camera"))
	}
	video := &description.Media{Type: description.MediaTypeVideo, Formats: []format.Format{
		&format.H264{PayloadTyp: 96, PacketizationMode: 1, SPS: s.sps, PPS: s.pps},
	}}
	audio := &description.Media{Type: description.MediaTypeAudio, Formats: []format.Format{
		&format.G711{PayloadTyp: 0, MULaw: true, SampleRate: 8000, ChannelCount: 1},
	}}
	stream := &gortsplib.ServerStream{Server: h.server, Desc: &description.Session{Medias: []*description.Media{video, audio}}}
	if err := stream.Initialize(); err != nil {
		return fail(err)
	}
	s.mu.Lock()
	s.stream, s.video, s.audio = stream, video, audio
	s.mu.Unlock()
	h.current = s
	log.Printf("camera stream started in %s", time.Since(s.begin).Round(time.Millisecond))
	return s, nil
}

func (s *source) close() {
	s.mu.Lock()
	stream := s.stream
	s.stream = nil
	s.mu.Unlock()
	if stream != nil {
		stream.Close()
	}
	s.cancel()
	_ = s.client.Close()
}

// drop closes s if it is still the running source.
func (h *handler) drop(s *source) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.current != s {
		return
	}
	h.current = nil
	s.close()
}

// armIdle stops the camera stream when nobody holds a session for idleTimeout. Callers hold h.mu.
func (h *handler) armIdle() {
	if h.idle != nil {
		h.idle.Stop()
	}
	h.idle = time.AfterFunc(idleTimeout, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		if h.sessions == 0 && h.current != nil {
			log.Print("no viewers, stopping the camera stream")
			s := h.current
			h.current = nil
			s.close()
		}
	})
}

func (h *handler) OnSessionClose(ctx *gortsplib.ServerHandlerOnSessionCloseCtx) {
	h.mu.Lock()
	defer h.mu.Unlock()
	switch v := ctx.Session.UserData().(type) {
	case *alert: // our publisher left
		if h.alert == v {
			h.stopAlert()
		}
	case string:
		if v == alertPath {
			h.alertViewers--
			if h.alertViewers == 0 {
				h.armAlertIdle()
			}
			return
		}
		h.sessions--
		if h.sessions == 0 {
			h.armIdle()
		}
	}
}

func (h *handler) serve(conn *gortsplib.ServerConn, req *base.Request, path string) (*base.Response, *gortsplib.ServerStream, error) {
	if h.cfg.RTSPPassword != "" && !conn.VerifyCredentials(req, user, h.cfg.RTSPPassword) {
		return &base.Response{StatusCode: base.StatusUnauthorized}, nil, errors.New("authentication failed")
	}
	if path == alertPath {
		return h.serveAlert()
	}
	if path != "/camera" {
		return &base.Response{StatusCode: base.StatusNotFound}, nil, nil
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	s, err := h.get()
	if err != nil {
		log.Printf("cannot open the camera stream: %v", err)
		return &base.Response{StatusCode: base.StatusServiceUnavailable}, nil, nil
	}
	if h.sessions == 0 {
		h.armIdle()
	}
	return &base.Response{StatusCode: base.StatusOK}, s.stream, nil
}

func (h *handler) OnDescribe(ctx *gortsplib.ServerHandlerOnDescribeCtx) (*base.Response, *gortsplib.ServerStream, error) {
	return h.serve(ctx.Conn, ctx.Request, ctx.Path)
}

func (h *handler) OnSetup(ctx *gortsplib.ServerHandlerOnSetupCtx) (*base.Response, *gortsplib.ServerStream, error) {
	// The publisher announced its path already; it has no stream to read.
	if ctx.Path == h.publishPath {
		return &base.Response{StatusCode: base.StatusOK}, nil, nil
	}
	res, stream, err := h.serve(ctx.Conn, ctx.Request, ctx.Path)
	if stream != nil && ctx.Session.UserData() == nil {
		ctx.Session.SetUserData(ctx.Path)
		h.mu.Lock()
		defer h.mu.Unlock()
		if ctx.Path == alertPath {
			h.alertViewers++
		} else {
			h.sessions++
		}
	}
	return res, stream, err
}

func (h *handler) OnPlay(*gortsplib.ServerHandlerOnPlayCtx) (*base.Response, error) {
	return &base.Response{StatusCode: base.StatusOK}, nil
}

func loopback(address string) bool {
	ip := net.ParseIP(address)
	return address == "localhost" || (ip != nil && ip.IsLoopback())
}

func main() {
	var cfg config
	input := json.NewDecoder(os.Stdin)
	if err := input.Decode(&cfg); err != nil {
		log.Fatalf("configuration: %v", err)
	}
	if !loopback(cfg.Address) && cfg.RTSPPassword == "" {
		log.Fatal("an RTSP address other than 127.0.0.1 needs rtsp_password: the camera watches a child")
	}
	h := &handler{cfg: cfg, publishPath: secretPath()}
	h.server = &gortsplib.Server{Handler: h, RTSPAddress: net.JoinHostPort(cfg.Address, strconv.Itoa(cfg.Port))}
	log.Printf("RTSP on %s, paths /camera and %s", h.server.RTSPAddress, alertPath)
	go func() {
		for {
			var state alertState
			if err := input.Decode(&state); err != nil {
				return
			}
			h.setState(state)
		}
	}()
	log.Fatal(h.server.StartAndWait())
}
