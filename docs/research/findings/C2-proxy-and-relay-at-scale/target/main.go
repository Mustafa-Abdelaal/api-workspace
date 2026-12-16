// target: an HTTPS (HTTP/1.1 + HTTP/2) and plain HTTP server that records, for every request,
// the moment its headers were parsed and the moment its body was fully read, on one monotonic clock.
// GET /stats?b=<batch> returns the spread across that batch. ?hold=<ms> keeps the response open.
package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"flag"
	"io"
	"log"
	"math/big"
	"net"
	"net/http"
	"sort"
	"strconv"
	"sync"
	"sync/atomic"
	"time"
)

type rec struct {
	Hdr, Done float64 // ms since start
	Remote    string
	Proto     string
}

var (
	start     = time.Now()
	mu        sync.Mutex
	batches   = map[string][]rec{}
	cancelled = map[string]int{}
	inflight  atomic.Int64
	peak      atomic.Int64
)

func ms(t time.Time) float64 { return float64(t.Sub(start).Nanoseconds()) / 1e6 }

func handler(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/stats" {
		stats(w, r)
		return
	}
	hdr := time.Now()
	n := inflight.Add(1)
	for {
		p := peak.Load()
		if n <= p || peak.CompareAndSwap(p, n) {
			break
		}
	}
	io.Copy(io.Discard, r.Body)
	done := time.Now()
	b := r.URL.Query().Get("b")
	if b == "" {
		b = r.Header.Get("X-B")
	}
	mu.Lock()
	batches[b] = append(batches[b], rec{ms(hdr), ms(done), r.RemoteAddr, r.Proto})
	mu.Unlock()
	if h, _ := strconv.Atoi(r.URL.Query().Get("hold")); h > 0 {
		select {
		case <-time.After(time.Duration(h) * time.Millisecond):
		case <-r.Context().Done(): // the sender closed the connection before the reply
			mu.Lock()
			cancelled[b]++
			mu.Unlock()
		}
	}
	if sz, _ := strconv.Atoi(r.URL.Query().Get("size")); sz > 0 { // a large reply, in KB
		inflight.Add(-1)
		w.Header().Set("Content-Type", "application/octet-stream")
		chunk := make([]byte, 1024)
		for i := 0; i < sz; i++ {
			w.Write(chunk)
		}
		return
	}
	inflight.Add(-1)
	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"ok":true}`))
}

func stats(w http.ResponseWriter, r *http.Request) {
	b := r.URL.Query().Get("b")
	mu.Lock()
	rs := append([]rec(nil), batches[b]...)
	mu.Unlock()
	mu.Lock()
	out := map[string]any{"n": len(rs), "peak_inflight": peak.Load(), "cancelled": cancelled[b]}
	mu.Unlock()
	if len(rs) > 0 {
		done := make([]float64, len(rs))
		hdr := make([]float64, len(rs))
		conns := map[string]bool{}
		protos := map[string]int{}
		for i, x := range rs {
			done[i], hdr[i] = x.Done, x.Hdr
			conns[x.Remote] = true
			protos[x.Proto]++
		}
		sort.Float64s(done)
		sort.Float64s(hdr)
		out["spread_done_ms"] = done[len(done)-1] - done[0]
		out["spread_hdr_ms"] = hdr[len(hdr)-1] - hdr[0]
		// spread of the middle 90% (drops the 5% earliest and latest)
		lo, hi := len(done)*5/100, len(done)-1-len(done)*5/100
		out["spread_done_p90_ms"] = done[hi] - done[lo]
		out["conns"] = len(conns)
		out["protos"] = protos
	}
	peak.Store(0)
	json.NewEncoder(w).Encode(out)
}

func selfSigned() tls.Certificate {
	k, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	tpl := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "target.test"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(24 * time.Hour),
		DNSNames: []string{"target.test", "localhost"}, IPAddresses: []net.IP{net.ParseIP("127.0.0.1")}}
	der, _ := x509.CreateCertificate(rand.Reader, tpl, tpl, &k.PublicKey, k)
	return tls.Certificate{Certificate: [][]byte{der}, PrivateKey: k}
}

func main() {
	tlsAddr := flag.String("tls", "127.0.0.1:9443", "")
	plain := flag.String("plain", "127.0.0.1:9080", "")
	streams := flag.Uint("h2streams", 250, "")
	flag.Parse()
	h := http.HandlerFunc(handler)
	go func() { log.Fatal(http.ListenAndServe(*plain, h)) }()
	srv := &http.Server{Addr: *tlsAddr, Handler: h, TLSConfig: &tls.Config{Certificates: []tls.Certificate{selfSigned()}},
		HTTP2: &http.HTTP2Config{MaxConcurrentStreams: int(*streams)}}
	log.Printf("target on https://%s and http://%s", *tlsAddr, *plain)
	log.Fatal(srv.ListenAndServeTLS("", ""))
}
