// delay: a TCP forwarder that adds a one-way delay (base ± jitter, uniform) to every chunk in each
// direction, keeping order within a connection. Stands in for a WAN between the relay and the target,
// since this sandbox has no netem. The TCP handshake itself is not delayed (it completes locally).
package main

import (
	"flag"
	"io"
	"log"
	"math/rand/v2"
	"net"
	"time"
)

var base, jitter time.Duration

func pipe(dst, src net.Conn) {
	type chunk struct {
		b  []byte
		at time.Time
	}
	q := make(chan chunk, 4096)
	flushed := make(chan struct{})
	defer func() { <-flushed }()
	go func() {
		defer close(flushed)
		for c := range q {
			if d := time.Until(c.at); d > 0 {
				time.Sleep(d)
			}
			if _, err := dst.Write(c.b); err != nil {
				break
			}
		}
		dst.(*net.TCPConn).CloseWrite()
	}()
	var last time.Time
	buf := make([]byte, 64*1024)
	for {
		n, err := src.Read(buf)
		if n > 0 {
			at := time.Now().Add(base + time.Duration((rand.Float64()*2-1)*float64(jitter)))
			if at.Before(last) {
				at = last
			}
			last = at
			q <- chunk{append([]byte(nil), buf[:n]...), at}
		}
		if err != nil {
			if err != io.EOF {
				_ = err
			}
			close(q)
			return
		}
	}
}

func main() {
	listen := flag.String("listen", "127.0.0.1:9444", "")
	to := flag.String("to", "127.0.0.1:9443", "")
	b := flag.Duration("base", 15*time.Millisecond, "one-way delay")
	j := flag.Duration("jitter", 3*time.Millisecond, "± uniform jitter")
	flag.Parse()
	base, jitter = *b, *j
	ln, err := net.Listen("tcp", *listen)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("delay %s -> %s, %v ± %v each way", *listen, *to, base, jitter)
	for {
		c, err := ln.Accept()
		if err != nil {
			continue
		}
		go func(c net.Conn) {
			u, err := net.Dial("tcp", *to)
			if err != nil {
				c.Close()
				return
			}
			done := make(chan struct{})
			go func() { pipe(u, c); done <- struct{}{} }()
			pipe(c, u)
			<-done
			c.Close()
			u.Close()
		}(c)
	}
}
