package repository

import (
	"bytes"
	"errors"
	"io"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"golang.org/x/net/html"
)

var guideMarkdown = goldmark.New(goldmark.WithExtensions(extension.GFM))

// Project Markdown to text before cropping: a snippet can start inside a link or a code block.
func guideSnippet(body []byte, needle *regexp.Regexp) (string, error) {
	var rendered bytes.Buffer
	if err := guideMarkdown.Convert(body, &rendered); err != nil {
		return "", err
	}
	var visible strings.Builder
	tokens := html.NewTokenizer(&rendered)
	for {
		token := tokens.Next()
		if token == html.ErrorToken {
			if err := tokens.Err(); !errors.Is(err, io.EOF) {
				return "", err
			}
			break
		}
		if token == html.TextToken {
			visible.Write(tokens.Text())
		}
	}
	text := strings.Join(strings.Fields(visible.String()), " ")
	// Keep the original case and measure context in characters, not bytes.
	if match := needle.FindStringIndex(text); match != nil {
		start := match[0]
		for i := 0; start > 0 && i < 36; i++ {
			_, size := utf8.DecodeLastRuneInString(text[:start])
			start -= size
		}
		text = text[start:]
	}
	count := 0
	for i := range text {
		if count == 160 {
			return strings.TrimSpace(text[:i]), nil
		}
		count++
	}
	return strings.TrimSpace(text), nil
}
