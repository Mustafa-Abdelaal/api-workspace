// C5 lab target: Go HTTP server (h1 plain on :18090, h1+h2 TLS on :18453, h1-only TLS on :18454).
// Holds each request ?ms=, returns ?size= bytes, records arrival time (when headers were parsed),
// peak in flight, distinct connections, OPTIONS count, protocol. /stats, /reset.
package main

import (
	"crypto/tls"
	"encoding/json"
	"flag"
	"net"
	"net/http"
	"sort"
	"strconv"
	"sync"
	"time"

	"golang.org/x/net/http2"
)

var (
	mu       sync.Mutex
	inflight int
	peak     int
	arrivals []int64
	conns    = map[string]bool{}
	options  int
	protos   = map[string]int{}
)

func handler(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("access-control-allow-origin", "*")
	h.Set("timing-allow-origin", "*")
	switch r.URL.Path {
	case "/stats":
		mu.Lock()
		a := append([]int64(nil), arrivals...)
		sort.Slice(a, func(i, j int) bool { return a[i] < a[j] })
		spread := 0.0
		if len(a) > 0 {
			spread = float64(a[len(a)-1]-a[0]) / 1e6
		}
		json.NewEncoder(w).Encode(map[string]any{"count": len(a), "peak": peak, "spreadMs": spread, "conns": len(conns), "options": options, "protos": protos})
		mu.Unlock()
		return
	case "/reset":
		mu.Lock()
		inflight, peak, arrivals, conns, options, protos = 0, 0, nil, map[string]bool{}, 0, map[string]int{}
		mu.Unlock()
		w.Write([]byte("ok"))
		return
	}
	t := time.Now().UnixNano()
	mu.Lock()
	if r.Method == http.MethodOptions {
		options++
		mu.Unlock()
		h.Set("access-control-allow-headers", "*")
		h.Set("access-control-allow-methods", "*")
		w.WriteHeader(204)
		return
	}
	arrivals = append(arrivals, t)
	conns[r.RemoteAddr] = true
	protos[r.Proto]++
	inflight++
	if inflight > peak {
		peak = inflight
	}
	mu.Unlock()
	ms, _ := strconv.Atoi(r.URL.Query().Get("ms"))
	size, _ := strconv.Atoi(r.URL.Query().Get("size"))
	if size == 0 {
		size = 64
	}
	buf := make([]byte, 0, 1<<16)
	for {
		tmp := make([]byte, 1<<16)
		n, err := r.Body.Read(tmp)
		buf = append(buf[:0], tmp[:n]...)
		if err != nil {
			break
		}
	}
	time.Sleep(time.Duration(ms) * time.Millisecond)
	mu.Lock()
	inflight--
	mu.Unlock()
	h.Set("content-type", "application/octet-stream")
	h.Set("x-arrive-ns", strconv.FormatInt(t, 10))
	b := make([]byte, size)
	for i := range b {
		b[i] = 'a'
	}
	w.Write(b)
}

func main() {
	streams := flag.Int("streams", 250, "h2 max concurrent streams")
	flag.Parse()
	mux := http.HandlerFunc(handler)
	go func() {
		s := &http.Server{Addr: "127.0.0.1:18090", Handler: mux}
		ln, _ := net.Listen("tcp", s.Addr)
		s.Serve(ln)
	}()
	cert, err := tls.LoadX509KeyPair("cert.pem", "key.pem")
	if err != nil {
		panic(err)
	}
	go func() { // HTTP/1.1-only TLS listener (no h2 in ALPN)
		s1 := &http.Server{Addr: "127.0.0.1:18454", Handler: mux, TLSConfig: &tls.Config{Certificates: []tls.Certificate{cert}}, TLSNextProto: map[string]func(*http.Server, *tls.Conn, http.Handler){}}
		ln1, _ := net.Listen("tcp", s1.Addr)
		s1.ServeTLS(ln1, "", "")
	}()
	s := &http.Server{Addr: "127.0.0.1:18453", Handler: mux, TLSConfig: &tls.Config{Certificates: []tls.Certificate{cert}}}
	http2.ConfigureServer(s, &http2.Server{MaxConcurrentStreams: uint32(*streams)})
	ln, _ := net.Listen("tcp", s.Addr)
	if err := s.ServeTLS(ln, "", ""); err != nil {
		panic(err)
	}
}
