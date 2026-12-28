// The alert stream: ffmpeg reads /camera, draws a blinking frame while the monitor reports motion or
// sound, and publishes the result back to this server, which serves it on /camera_alert.
package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/url"
	"os"
	"os/exec"
	"strconv"
	"sync"
	"time"

	"github.com/bluenviron/gortsplib/v5"
	"github.com/bluenviron/gortsplib/v5/pkg/base"
	"github.com/bluenviron/gortsplib/v5/pkg/description"
	"github.com/bluenviron/gortsplib/v5/pkg/format"
	"github.com/pion/rtp"
)

const (
	alertPath = "/camera_alert"
	alertWait = 15 * time.Second
	// Both filters are invisible until a command gives them a colour; "enable" makes them blink.
	alertFilter = "drawbox@motion=x=0:y=0:w=iw:h=ih:t=80:color=red@0:enable='lt(mod(t,0.8),0.4)'," +
		"drawbox@sound=x=0:y=0:w=iw:h=ih:t=80:color=yellow@0:enable='lt(mod(t,0.8),0.4)'"
)

// alertState is what the bridge sends on stdin, one JSON object per change.
type alertState struct {
	Motion bool `json:"motion"`
	Sound  bool `json:"sound"`
}

// commands turns the state into ffmpeg's interactive filter commands ("c" and then one line).
// Sound alone takes the edge of the picture; together with motion it moves inside the red frame.
func (a alertState) commands() string {
	colour := func(on bool, name string) string {
		if on {
			return name + "@1"
		}
		return name + "@0"
	}
	inset, thickness := 0, 80
	if a.Motion {
		inset, thickness = 80, 60
	}
	out := ""
	for _, c := range []string{
		"drawbox@motion -1 color " + colour(a.Motion, "red"),
		fmt.Sprintf("drawbox@sound -1 x %d", inset),
		fmt.Sprintf("drawbox@sound -1 y %d", inset),
		fmt.Sprintf("drawbox@sound -1 w iw-%d", 2*inset),
		fmt.Sprintf("drawbox@sound -1 h ih-%d", 2*inset),
		fmt.Sprintf("drawbox@sound -1 t %d", thickness),
		"drawbox@sound -1 color " + colour(a.Sound, "yellow"),
	} {
		out += "c" + c + "\n"
	}
	return out
}

// quietLog passes ffmpeg's messages on, without the prompt and reply it prints for every command.
type quietLog struct {
	out  io.Writer
	rest []byte
}

func (q *quietLog) Write(p []byte) (int, error) {
	q.rest = append(q.rest, p...)
	for {
		i := bytes.IndexByte(q.rest, '\n')
		if i < 0 {
			return len(p), nil
		}
		line := q.rest[:i+1]
		q.rest = q.rest[i+1:]
		text := bytes.TrimSpace(line)
		if len(text) == 0 || bytes.HasPrefix(text, []byte("Enter command:")) || bytes.HasPrefix(text, []byte("Command reply")) {
			continue
		}
		if _, err := q.out.Write(line); err != nil {
			return len(p), err
		}
	}
}

// alert is one running ffmpeg and the stream it publishes.
type alert struct {
	cmd    *exec.Cmd
	stdin  io.WriteCloser
	ready  chan struct{} // closed once ffmpeg started recording, or gave up
	once   sync.Once
	stream *gortsplib.ServerStream // nil until announced; guarded by handler.mu

	writeMu sync.Mutex
}

func (a *alert) show(state alertState) {
	a.writeMu.Lock()
	defer a.writeMu.Unlock()
	_, _ = io.WriteString(a.stdin, state.commands())
}

func (a *alert) release() { a.once.Do(func() { close(a.ready) }) }

func secretPath() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		log.Fatalf("random: %v", err)
	}
	return "/publish-" + hex.EncodeToString(b)
}

func (h *handler) localURL(path string, withPassword bool) string {
	host := h.cfg.Address
	if ip := net.ParseIP(host); ip != nil && ip.IsUnspecified() {
		host = "127.0.0.1"
	}
	u := url.URL{Scheme: "rtsp", Host: net.JoinHostPort(host, strconv.Itoa(h.cfg.Port)), Path: path}
	if withPassword && h.cfg.RTSPPassword != "" {
		u.User = url.UserPassword(user, h.cfg.RTSPPassword)
	}
	return u.String()
}

// startAlert starts ffmpeg when it is not running. Callers hold h.mu.
func (h *handler) startAlert() (*alert, error) {
	if h.alert != nil {
		return h.alert, nil
	}
	cmd := exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error",
		"-rtsp_transport", "tcp", "-fflags", "nobuffer", "-flags", "low_delay",
		"-analyzeduration", "1000000", "-probesize", "500000", "-i", h.localURL("/camera", true),
		"-vf", alertFilter,
		"-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-pix_fmt", "yuv420p",
		"-g", "20", "-crf", "26", "-maxrate", "3M", "-bufsize", "3M",
		"-c:a", "copy",
		"-f", "rtsp", "-rtsp_transport", "tcp", h.localURL(h.publishPath, false))
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	cmd.Stderr = &quietLog{out: os.Stderr}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	a := &alert{cmd: cmd, stdin: stdin, ready: make(chan struct{})}
	h.alert = a
	log.Print("alert stream starting")
	go func() {
		err := cmd.Wait()
		h.mu.Lock()
		defer h.mu.Unlock()
		if h.alert == a {
			log.Printf("ffmpeg ended: %v", err)
			h.stopAlert()
		}
	}()
	return a, nil
}

// stopAlert ends ffmpeg and its stream. Callers hold h.mu.
func (h *handler) stopAlert() {
	a := h.alert
	if a == nil {
		return
	}
	h.alert = nil
	_ = a.cmd.Process.Kill()
	if a.stream != nil {
		a.stream.Close()
	}
	a.release()
}

// armAlertIdle stops ffmpeg when nobody reads the alert stream for idleTimeout. Callers hold h.mu.
func (h *handler) armAlertIdle() {
	if h.alertIdle != nil {
		h.alertIdle.Stop()
	}
	h.alertIdle = time.AfterFunc(idleTimeout, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		if h.alertViewers == 0 && h.alert != nil {
			log.Print("no viewers, stopping the alert stream")
			h.stopAlert()
		}
	})
}

// setState records the alert state and passes it to a running ffmpeg.
func (h *handler) setState(state alertState) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.state = state
	if h.alert != nil && h.alert.stream != nil {
		h.alert.show(state)
	}
}

// serveAlert answers a reader of the alert stream, waiting for ffmpeg without holding h.mu.
func (h *handler) serveAlert() (*base.Response, *gortsplib.ServerStream, error) {
	unavailable := &base.Response{StatusCode: base.StatusServiceUnavailable}
	h.mu.Lock()
	a, err := h.startAlert()
	if h.alertViewers == 0 {
		h.armAlertIdle()
	}
	h.mu.Unlock()
	if err != nil {
		log.Printf("cannot start ffmpeg: %v", err)
		return unavailable, nil, nil
	}
	select {
	case <-a.ready:
	case <-time.After(alertWait):
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.alert != a || a.stream == nil {
		return unavailable, nil, nil
	}
	select {
	case <-a.ready:
		return &base.Response{StatusCode: base.StatusOK}, a.stream, nil
	default:
		return unavailable, nil, nil
	}
}

// OnAnnounce accepts the one publisher: our ffmpeg, which alone knows the path.
func (h *handler) OnAnnounce(ctx *gortsplib.ServerHandlerOnAnnounceCtx) (*base.Response, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if ctx.Path != h.publishPath || h.alert == nil || h.alert.stream != nil {
		return &base.Response{StatusCode: base.StatusForbidden}, errors.New("publishing is not allowed")
	}
	stream := &gortsplib.ServerStream{Server: h.server, Desc: ctx.Description}
	if err := stream.Initialize(); err != nil {
		return &base.Response{StatusCode: base.StatusInternalServerError}, err
	}
	h.alert.stream = stream
	ctx.Session.SetUserData(h.alert)
	return &base.Response{StatusCode: base.StatusOK}, nil
}

func (h *handler) OnRecord(ctx *gortsplib.ServerHandlerOnRecordCtx) (*base.Response, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	a, ok := ctx.Session.UserData().(*alert)
	if !ok || h.alert != a || a.stream == nil {
		return &base.Response{StatusCode: base.StatusForbidden}, errors.New("publishing is not allowed")
	}
	stream := a.stream
	// The filters exist once ffmpeg sends packets, so the current state is sent on the first one.
	var first sync.Once
	ctx.Session.OnPacketRTPAny(func(m *description.Media, _ format.Format, p *rtp.Packet) {
		first.Do(func() {
			go func() {
				h.mu.Lock()
				defer h.mu.Unlock()
				if h.alert == a {
					a.show(h.state)
				}
			}()
		})
		_ = stream.WritePacketRTP(m, p)
	})
	a.release()
	log.Print("alert stream started")
	return &base.Response{StatusCode: base.StatusOK}, nil
}
