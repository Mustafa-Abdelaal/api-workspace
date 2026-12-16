// gosend: the release engine a Go sidecar would run. Sends N copies of one request and reports how
// long its own release took. Modes:
//   fresh    each goroutine dials, handshakes and sends; all start on one barrier
//   warm     all connections dialed and TLS-handshaked first, then every full request written on a barrier
//   lastbyte warm, plus every request written except its last byte; the last bytes go on the barrier
//   h2       net/http with HTTP/2: all N as streams on one shared connection
// Prints JSON: mode, n, wall_ms, release_spread_ms (first to last write of the final bytes, sender clock).
package main

import (
	"bufio"
	"crypto/tls"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

func main() {
	mode := flag.String("mode", "fresh", "")
	target := flag.String("url", "https://127.0.0.1:9444/race", "")
	n := flag.Int("n", 50, "")
	b := flag.String("b", "x", "batch id")
	body := flag.String("body", `{"code":"SAVE10"}`, "")
	flag.Parse()
	u, _ := url.Parse(*target)
	q := u.Query()
	q.Set("b", *b)
	u.RawQuery = q.Encode()
	tlsCfg := &tls.Config{InsecureSkipVerify: true, ServerName: "target.test"} // lab only

	t0 := time.Now()
	sent := make([]time.Time, *n)
	var wg sync.WaitGroup
	gate := make(chan struct{})
	switch *mode {
	case "fresh", "h2":
		tr := &http.Transport{TLSClientConfig: tlsCfg, MaxIdleConnsPerHost: *n, ForceAttemptHTTP2: *mode == "h2"}
		if *mode == "fresh" {
			tr.TLSNextProto = map[string]func(string, *tls.Conn) http.RoundTripper{} // HTTP/1.1 only
		}
		c := &http.Client{Transport: tr, Timeout: 30 * time.Second}
		if *mode == "h2" { // open the one connection first, as a warmed h2 client would
			r, err := c.Get(u.Scheme + "://" + u.Host + "/warm")
			if err == nil {
				io.Copy(io.Discard, r.Body)
				r.Body.Close()
			}
		}
		for i := 0; i < *n; i++ {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				<-gate
				req, _ := http.NewRequest("POST", u.String(), strings.NewReader(*body))
				req.Header.Set("Content-Type", "application/json")
				sent[i] = time.Now()
				r, err := c.Do(req)
				if err != nil {
					fmt.Fprintln(os.Stderr, err)
					return
				}
				io.Copy(io.Discard, r.Body)
				r.Body.Close()
			}(i)
		}
		time.Sleep(50 * time.Millisecond)
		close(gate)
		wg.Wait()
	case "warm", "lastbyte":
		raw := fmt.Sprintf("POST %s HTTP/1.1\r\nHost: %s\r\nContent-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n%s",
			u.RequestURI(), u.Host, len(*body), *body)
		conns := make([]net.Conn, *n)
		var dial sync.WaitGroup
		for i := 0; i < *n; i++ {
			dial.Add(1)
			go func(i int) {
				defer dial.Done()
				var c net.Conn
				var err error
				if u.Scheme == "https" {
					c, err = tls.Dial("tcp", u.Host, tlsCfg)
				} else {
					c, err = net.Dial("tcp", u.Host)
				}
				if err != nil {
					fmt.Fprintln(os.Stderr, err)
					return
				}
				if *mode == "lastbyte" {
					c.Write([]byte(raw[:len(raw)-1]))
				}
				conns[i] = c
			}(i)
		}
		dial.Wait()
		if *mode == "lastbyte" {
			time.Sleep(100 * time.Millisecond) // let the partial requests reach the target
		}
		for i := 0; i < *n; i++ {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				c := conns[i]
				if c == nil {
					return
				}
				<-gate
				payload := raw
				if *mode == "lastbyte" {
					payload = raw[len(raw)-1:]
				}
				sent[i] = time.Now()
				c.Write([]byte(payload))
				bufio.NewReader(c).ReadString('\n')
				c.Close()
			}(i)
		}
		time.Sleep(20 * time.Millisecond)
		close(gate)
		wg.Wait()
	}
	var lo, hi time.Time
	for _, s := range sent {
		if s.IsZero() {
			continue
		}
		if lo.IsZero() || s.Before(lo) {
			lo = s
		}
		if s.After(hi) {
			hi = s
		}
	}
	json.NewEncoder(os.Stdout).Encode(map[string]any{"mode": *mode, "n": *n,
		"wall_ms": float64(time.Since(t0).Microseconds()) / 1000, "release_spread_ms": float64(hi.Sub(lo).Microseconds()) / 1000})
}
