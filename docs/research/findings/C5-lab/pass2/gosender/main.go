// C5 lab: a Go sidecar sender. Reads one JSON batch per stdin line {url, n}, sends n GETs at once
// with net/http, records phases with httptrace, writes one JSON summary line to stdout.
package main

import (
	"bufio"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptrace"
	"os"
	"runtime"
	"sort"
	"sync"
	"time"
)

type batch struct {
	URL string `json:"url"`
	N   int    `json:"n"`
}

func main() {
	tr := &http.Transport{MaxIdleConnsPerHost: 1000, MaxConnsPerHost: 0, TLSClientConfig: &tls.Config{InsecureSkipVerify: true}} // lab target is self-signed
	client := &http.Client{Transport: tr}
	in := bufio.NewScanner(os.Stdin)
	for in.Scan() {
		var b batch
		json.Unmarshal(in.Bytes(), &b)
		ttfb := make([]float64, b.N)
		connect := make([]float64, b.N)
		var wg sync.WaitGroup
		t0 := time.Now()
		for i := 0; i < b.N; i++ {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				var cs, ws time.Time
				trace := &httptrace.ClientTrace{
					ConnectStart:      func(string, string) { cs = time.Now() },
					ConnectDone:       func(string, string, error) { connect[i] = float64(time.Since(cs).Microseconds()) / 1000 },
					WroteRequest:      func(httptrace.WroteRequestInfo) { ws = time.Now() },
					GotFirstResponseByte: func() { ttfb[i] = float64(time.Since(ws).Microseconds()) / 1000 },
				}
				req, _ := http.NewRequest("GET", fmt.Sprintf("%s&i=%d", b.URL, i), nil)
				req = req.WithContext(httptrace.WithClientTrace(req.Context(), trace))
				res, err := client.Do(req)
				if err == nil {
					io.Copy(io.Discard, res.Body)
					res.Body.Close()
				}
			}(i)
		}
		wg.Wait()
		sort.Float64s(ttfb)
		var m runtime.MemStats
		runtime.ReadMemStats(&m)
		json.NewEncoder(os.Stdout).Encode(map[string]any{"wallMs": time.Since(t0).Milliseconds(), "waitP50": ttfb[b.N/2], "waitMax": ttfb[b.N-1], "goSysMB": m.Sys >> 20})
	}
}
