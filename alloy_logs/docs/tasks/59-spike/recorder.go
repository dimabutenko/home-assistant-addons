// Spike of task 59: record the live debugging streams of Alloy into a ring buffer of messages. Not part of the add-on.
// SPIKE_COOKIE is sent as the Cookie header (ingress). Prints counts and sizes only, never a line.
//
//	go run recorder.go -base http://127.0.0.1:12345/ -components loki.process.a,loki.process.b -seconds 30
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"runtime"
	"strings"
	"sync"
	"time"
)

type message struct {
	Component string    `json:"component"`
	At        time.Time `json:"at"`
	Text      string    `json:"text"`
}

// ring keeps the newest messages up to max bytes of text.
type ring struct {
	sync.Mutex
	items      []message
	bytes, max int
	evicted    int
}

func (r *ring) add(m message) {
	r.Lock()
	defer r.Unlock()
	r.items = append(r.items, m)
	r.bytes += len(m.Text)
	for r.bytes > r.max {
		r.bytes -= len(r.items[0].Text)
		r.items[0] = message{}
		r.items, r.evicted = r.items[1:], r.evicted+1
	}
}

const end = "|;|"

func split(data []byte, atEOF bool) (int, []byte, error) {
	if i := bytes.Index(data, []byte(end)); i >= 0 {
		return i + len(end), data[:i], nil
	}
	return 0, nil, nil
}

func main() {
	base := flag.String("base", "http://127.0.0.1:12346/", "URL with a trailing slash")
	components := flag.String("components", "", "component ids, comma separated")
	seconds := flag.Float64("seconds", 30, "how long")
	max := flag.Int("ring", 8<<20, "bytes of text the ring keeps")
	dump := flag.String("dump", "", "write the ring to this file (holds real lines: keep it out of the repository)")
	flag.Parse()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	r := &ring{max: *max}
	var wg sync.WaitGroup
	var mu sync.Mutex
	counts := map[string]map[string]int{}
	ready := make(chan string, 100)
	ids := strings.Split(*components, ",")
	for _, id := range ids {
		counts[id] = map[string]int{}
		wg.Add(1)
		go func() {
			defer wg.Done()
			req, _ := http.NewRequestWithContext(ctx, "GET", *base+"api/v0/web/debug/"+id+"?sampleProb=1", nil)
			if c := os.Getenv("SPIKE_COOKIE"); c != "" {
				req.Header.Set("Cookie", c)
			}
			res, err := http.DefaultClient.Do(req)
			if err != nil || res.StatusCode != 200 {
				ready <- id + " failed"
				return
			}
			defer res.Body.Close()
			ready <- ""
			s := bufio.NewScanner(res.Body)
			s.Buffer(make([]byte, 64<<10), 4<<20)
			s.Split(split)
			for s.Scan() {
				text := s.Text()
				kind := "other"
				if strings.HasPrefix(text, "[IN]") {
					kind = "in"
				} else if strings.HasPrefix(text, "[OUT]") {
					kind = "out"
				}
				mu.Lock()
				counts[id][kind]++
				mu.Unlock()
				r.add(message{id, time.Now(), text})
			}
			if err := s.Err(); err != nil && ctx.Err() == nil {
				mu.Lock()
				counts[id]["streamError"]++
				mu.Unlock()
			}
		}()
	}
	for range ids {
		if e := <-ready; e != "" {
			fmt.Fprintln(os.Stderr, e)
		}
	}
	fmt.Fprintln(os.Stderr, "subscribed")
	started := time.Now()
	var peak uint64
	for time.Since(started).Seconds() < *seconds {
		time.Sleep(200 * time.Millisecond)
		var m runtime.MemStats
		runtime.ReadMemStats(&m)
		peak = max_(peak, m.HeapInuse)
	}
	cancel()
	wg.Wait()
	if *dump != "" {
		f, err := os.Create(*dump)
		if err == nil {
			_ = json.NewEncoder(io.Writer(f)).Encode(r.items)
			f.Close()
		}
	}
	_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"counts": counts, "kept": len(r.items), "keptBytes": r.bytes,
		"evicted": r.evicted, "peakHeap": peak, "cpuSeconds": cpuSeconds()})
}

func max_(a, b uint64) uint64 {
	if a > b {
		return a
	}
	return b
}
