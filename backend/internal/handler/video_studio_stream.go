package handler

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// Only metadata is retained. The upstream copy buffer supplies video bytes
// directly to the browser, which owns persistence in its per-user IndexedDB.
type videoStudioStream struct {
	target        http.ResponseWriter
	header        http.Header
	status        int
	limit         int64
	expected      int64
	written       int64
	started       bool
	err           error
	errorBody     bytes.Buffer
	errorOverflow bool
}

func (w *videoStudioStream) Header() http.Header { return w.header }

func (w *videoStudioStream) WriteHeader(status int) {
	if w.status == 0 {
		w.status = status
	}
}

func (w *videoStudioStream) Write(b []byte) (int, error) {
	if w.err != nil {
		return 0, w.err
	}
	if w.status == 0 {
		w.status = http.StatusOK
	}
	if !w.started && w.status >= 400 && w.status <= 599 && strings.HasPrefix(w.header.Get("Content-Type"), "application/json") {
		if len(b) > (64<<10)-w.errorBody.Len() {
			w.errorOverflow = true
			return len(b), nil
		}
		return w.errorBody.Write(b)
	}
	if !w.started {
		w.err = w.prepare()
		if w.err != nil {
			return 0, w.err
		}
	}
	if int64(len(b)) > w.limit-w.written || w.expected >= 0 && int64(len(b)) > w.expected-w.written {
		w.err = errors.New("video response exceeds declared size or download limit")
		return 0, w.err
	}
	if len(b) == 0 {
		return 0, nil
	}
	if !w.started {
		w.started = true
		w.target.WriteHeader(http.StatusOK)
	}
	n, err := w.target.Write(b)
	w.written += int64(n)
	if err == nil && n != len(b) {
		err = io.ErrShortWrite
	}
	w.err = err
	w.Flush()
	return n, err
}

func (w *videoStudioStream) prepare() error {
	if w.status != http.StatusOK || w.header.Get("Content-Range") != "" || w.header.Get("X-Sub2API-Content-Read-Error") != "" {
		return errors.New("video content is incomplete")
	}
	kind := strings.TrimSpace(strings.Split(w.header.Get("Content-Type"), ";")[0])
	if kind != "video/mp4" && kind != "video/webm" && kind != "application/octet-stream" {
		return errors.New("video content is unavailable")
	}
	if kind == "application/octet-stream" {
		kind = "video/mp4"
	}
	w.expected = -1
	if declared := w.header.Get("Content-Length"); declared != "" {
		n, err := strconv.ParseInt(declared, 10, 64)
		if err != nil || n <= 0 || n > w.limit {
			return errors.New("invalid video content length")
		}
		w.expected = n
	}
	w.target.Header().Set("Content-Type", kind)
	w.target.Header().Set("Cache-Control", "no-store")
	w.target.Header().Set("X-Content-Type-Options", "nosniff")
	w.target.Header().Set("X-Accel-Buffering", "no")
	// Keep the browser waiting for a clean end-of-stream even if the provider
	// understates Content-Length or fails after the declared bytes were sent.
	w.target.Header().Del("Content-Length")
	return nil
}

func (w *videoStudioStream) Flush() {
	if w.started {
		if f, ok := w.target.(http.Flusher); ok {
			f.Flush()
		}
	}
}

func (w *videoStudioStream) finish(c *gin.Context) {
	if w.err == nil && w.written > 0 && (w.expected < 0 || w.written == w.expected) && w.header.Get("X-Sub2API-Content-Read-Error") == "" {
		return
	}
	if w.started {
		// A JSON error after video bytes would still look like a successful Blob.
		// net/http resets the stream; the browser keeps the original task to retry.
		panic(http.ErrAbortHandler)
	}
	c.Writer.Header().Del("Content-Length")
	status := w.status
	if status < 400 || status > 599 {
		status = http.StatusBadGateway
	}
	message := "Video download failed; retry fetching the original task"
	if !w.errorOverflow {
		if detail := service.VideoPublicMessage(w.errorBody.Bytes()); detail != "" {
			message = detail
		}
	}
	response.Error(c, status, message)
}
