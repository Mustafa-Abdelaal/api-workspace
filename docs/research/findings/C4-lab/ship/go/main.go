// Minimal helper for size/start-up comparison: WS on 127.0.0.1, {"n","url","concurrency"} in, {"ok","wallMs"} out.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

type batch struct {
	N           int    `json:"n"`
	URL         string `json:"url"`
	Concurrency int    `json:"concurrency"`
}

func main() {
	tr := &http.Transport{MaxConnsPerHost: 0, MaxIdleConnsPerHost: 1000}
	client := &http.Client{Transport: tr}
	http.HandleFunc("/v0", func(w http.ResponseWriter, r *http.Request) {
		if r.Host != "127.0.0.1:47300" || r.Header.Get("Origin") != "https://postboy.example.com" {
			http.Error(w, "no", 403)
			return
		}
		c, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: []string{"postboy.example.com"}})
		if err != nil {
			return
		}
		defer c.CloseNow()
		for {
			_, data, err := c.Read(context.Background())
			if err != nil {
				return
			}
			var b batch
			json.Unmarshal(data, &b)
			t0 := time.Now()
			var ok int64
			var wg sync.WaitGroup
			sem := make(chan struct{}, b.Concurrency)
			for i := 0; i < b.N; i++ {
				wg.Add(1)
				sem <- struct{}{}
				go func() {
					defer wg.Done()
					defer func() { <-sem }()
					res, err := client.Get(b.URL)
					if err == nil {
						io.Copy(io.Discard, res.Body)
						res.Body.Close()
						atomic.AddInt64(&ok, 1)
					}
				}()
			}
			wg.Wait()
			out, _ := json.Marshal(map[string]any{"ok": ok, "wallMs": time.Since(t0).Milliseconds()})
			c.Write(context.Background(), websocket.MessageText, out)
		}
	})
	srv := &http.Server{Addr: "127.0.0.1:47300"}
	fmt.Println("listening")
	srv.ListenAndServe()
}
