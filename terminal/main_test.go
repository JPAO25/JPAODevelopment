package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
)

func TestEngine(t *testing.T) {
	target := physicalTemp(t)
	for _, tc := range []struct{ description, want string }{{"", "Foundation"}, {"user accounts", "Moderate"}, {"payments", "Advanced"}} {
		o := options{target: target, description: tc.description}
		p, err := o.run("", "")
		if err != nil || p.Selected != tc.want {
			t.Fatalf("%s: %s %v", tc.description, p.Selected, err)
		}
	}
	// TempDir permissions vary by Go version and runner umask.
	vault := physicalTemp(t)
	o := options{target: target, description: "payments", github: true, receipt: filepath.Join(vault, "receipt.json"), authorization: filepath.Join(vault, "absent.json")}
	if err := os.Chmod(vault, 0755); err != nil {
		t.Fatal(err)
	}
	if _, err := o.run("Advanced", ""); err == nil || !strings.Contains(err.Error(), "0700") {
		t.Fatal("expected refusal for non-private receipt directory", err)
	}
	if err := os.Chmod(vault, 0700); err != nil {
		t.Fatal(err)
	}
	if _, err := o.run("Foundation", ""); err == nil {
		t.Fatal("accepted unsafe downgrade")
	}
	p, err := o.run("Advanced", "")
	if err != nil || p.CI != "github-actions" {
		t.Fatal(err, p.CI)
	}
	if _, err = o.run("Advanced", p.Approval); err == nil {
		t.Fatal("accepted missing authorization")
	}
	if entries, err := os.ReadDir(target); err != nil || len(entries) != 0 {
		t.Fatal("unexpected write", entries, err)
	}
}
func TestReview(t *testing.T) {
	m := model{state: review, width: 80, height: 17, o: options{receipt: "r", authorization: "a"}}
	if _, cmd := m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune("i")}); cmd != nil {
		t.Fatal("empty plan")
	}
	p, err := (options{target: physicalTemp(t)}).run("", "")
	if err != nil {
		t.Fatal(err)
	}
	m.p = p
	if m.last() == 0 {
		t.Fatal("expected scrolling")
	}
	key := tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune("i")}
	if _, cmd := m.Update(key); cmd != nil {
		t.Fatal("unread plan")
	}
	m.offset = m.last()
	if _, cmd := m.Update(key); cmd == nil {
		t.Fatal("install unavailable")
	}
	m.o.authorization = ""
	if _, cmd := m.Update(key); cmd != nil {
		t.Fatal("missing authorization")
	}
	if strings.Contains(clean("a\x1b[2J\n"), "\x1b") {
		t.Fatal("unsafe terminal sequence")
	}
}

func TestSelection(t *testing.T) {
	m := model{state: choose, choice: 1, p: plan{Selected: "Moderate", Recommended: "Moderate"}, width: 110, height: 28}
	for _, key := range []tea.KeyType{tea.KeyLeft, tea.KeyRight} {
		next, _ := m.Update(tea.KeyMsg{Type: key})
		m = next.(model)
		if m.choice < 1 {
			t.Fatal("below recommendation")
		}
	}
	if m.choice != 2 || !strings.Contains(m.View(), "ADVANCED") {
		t.Fatal("advanced selection missing")
	}
	m.width = 52
	m.height = 17
	if !strings.Contains(m.View(), "Below minimum") {
		t.Fatal("compact layout lost minimum")
	}
}
