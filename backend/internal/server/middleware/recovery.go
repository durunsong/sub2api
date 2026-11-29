package middleware

import (
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"runtime/debug"
	"strings"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// Recovery converts panics into the project's standard JSON error envelope.
//
// It preserves Gin's broken-pipe handling by not attempting to write a response
// when the client connection is already gone.
func Recovery() gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			recovered := recover()
			if recovered == nil {
				return
			}
			// Expected streaming aborts must reach net/http without Gin logging
			// a request dump (which can contain cookies or API keys).
			if recovered == http.ErrAbortHandler {
				panic(recovered)
			}
			recoveredErr, _ := recovered.(error)
			if isBrokenPipe(recoveredErr) {
				_ = c.Error(recoveredErr)
				c.Abort()
				return
			}
			if gin.DefaultErrorWriter != nil {
				_, _ = fmt.Fprintf(gin.DefaultErrorWriter, "[Recovery] panic: %v\n%s", recovered, debug.Stack())
			}
			if !c.Writer.Written() {
				response.ErrorWithDetails(c, http.StatusInternalServerError, infraerrors.UnknownMessage, infraerrors.UnknownReason, nil)
			}
			c.Abort()
		}()
		c.Next()
	}
}

func isBrokenPipe(err error) bool {
	if err == nil {
		return false
	}

	var opErr *net.OpError
	if !errors.As(err, &opErr) {
		return false
	}

	var syscallErr *os.SyscallError
	if !errors.As(opErr.Err, &syscallErr) {
		return false
	}

	msg := strings.ToLower(syscallErr.Error())
	return strings.Contains(msg, "broken pipe") || strings.Contains(msg, "connection reset by peer")
}
