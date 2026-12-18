package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/x/ansi"
)

func physicalTemp(t *testing.T) string {
	t.Helper()
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return dir
}

// privateHome points the engine's automatic receipts at a fresh private folder.
func privateHome(t *testing.T) string {
	t.Helper()
	home := physicalTemp(t)
	if err := os.Chmod(home, 0700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", home)
	return home
}

func key(s string) tea.KeyMsg { return tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune(s)} }

func TestEngine(t *testing.T) {
	privateHome(t)
	target := physicalTemp(t)
	for _, tc := range []struct{ description, want string }{{"", "Foundation"}, {"user accounts", "Moderate"}, {"payments", "Advanced"}} {
		o := options{target: target, description: tc.description}
		p, err := o.run("", "")
		if err != nil || p.Selected != tc.want {
			t.Fatalf("%s: %s %v", tc.description, p.Selected, err)
		}
	}
	vault := physicalTemp(t)
	if err := os.Chmod(vault, 0755); err != nil {
		t.Fatal(err)
	}
	o := options{target: target, description: "payments", github: true, receipt: filepath.Join(vault, "receipt.json")}
	if _, err := o.run("Advanced", ""); err == nil || !strings.Contains(err.Error(), "0700") {
		t.Fatal("expected refusal for non-private receipt directory", err)
	}
	o.receipt = ""
	if _, err := o.run("Foundation", ""); err == nil {
		t.Fatal("accepted unsafe downgrade")
	}
	p, err := o.run("Advanced", "")
	if err != nil || p.CI != "github-actions" {
		t.Fatal(err, p.CI)
	}
	if _, err = o.run("Advanced", strings.Repeat("f", 64)); err == nil {
		t.Fatal("accepted a plan the user never saw")
	}
	if entries, err := os.ReadDir(target); err != nil || len(entries) != 0 {
		t.Fatal("unexpected write", entries, err)
	}
}

func TestInstall(t *testing.T) {
	home := privateHome(t)
	target := physicalTemp(t)
	o := options{target: target, github: true}
	p, err := o.run("Moderate", "")
	if err != nil || p.Receipt == "" || len(p.Preview) == 0 {
		t.Fatal("preview", err, p.Receipt)
	}
	m := model{state: review, width: 80, height: 24, o: o, p: p, choice: 1}
	press := func(msg tea.KeyMsg) tea.Cmd { next, cmd := m.Update(msg); m = next.(model); return cmd }
	if !m.ready() || !strings.Contains(ansi.Strip(m.View()), "i  Install   v  Review files   Esc  Cancel") {
		t.Fatal("install choices missing", m.View())
	}
	press(key("v"))
	if !m.viewing || !strings.Contains(m.View(), "Generated files") || press(key("i")) != nil {
		t.Fatal("file viewer")
	}
	press(key("v"))
	if press(key("i")) == nil || m.state != install {
		t.Fatal("install did not start")
	}
	done, err := o.run("Moderate", p.Approval)
	if err != nil || !done.Applied {
		t.Fatal("install", err)
	}
	if info, err := os.Stat(p.Receipt); err != nil || info.Mode().Perm() != 0600 || !strings.HasPrefix(p.Receipt, home) {
		t.Fatal("receipt", err)
	}
	if _, err := o.run("Moderate", p.Approval); err == nil {
		t.Fatal("accepted a stale plan after install")
	}
}

func TestBlockedPlan(t *testing.T) {
	m := model{state: review, width: 80, height: 17}
	if _, cmd := m.Update(key("i")); cmd != nil {
		t.Fatal("installed an empty plan")
	}
	if !strings.Contains(m.View(), "Blocked") {
		t.Fatal("blocked state not shown")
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

func TestInteractive(t *testing.T) {
	for _, tc := range []struct {
		args []string
		tty  bool
		want bool
	}{
		{[]string{"init"}, true, true},
		{[]string{"init", "/p", "--github", "--description", "x y", "--receipt=/r"}, true, true},
		{[]string{"init", "--description=accounts"}, true, true},
		{[]string{"init"}, false, false},
		{[]string{"init", "--json"}, true, false},
		{[]string{"init", "--approve", "abc"}, true, false},
		{[]string{"init", "--tier", "advanced"}, true, false},
		{[]string{"init", "--github=yes"}, true, false},
		{[]string{"status"}, true, false},
		{[]string{}, true, false},
	} {
		if got := interactive(tc.args, tc.tty); got != tc.want {
			t.Errorf("%v tty=%v: got %v", tc.args, tc.tty, got)
		}
	}
}

func TestEngineCache(t *testing.T) {
	home := privateHome(t)
	t.Setenv("XDG_CACHE_HOME", filepath.Join(home, "cache"))
	first, err := enginePath()
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(first, []byte("tampered"), 0o700); err != nil {
		t.Fatal(err)
	}
	again, err := enginePath()
	if err != nil || again != first {
		t.Fatal("cache path", err)
	}
	if data, _ := os.ReadFile(again); string(data) == "tampered" {
		t.Fatal("ran a modified engine")
	}
	if err = os.Chmod(filepath.Dir(first), 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err = enginePath(); err == nil {
		t.Fatal("accepted a shared engine folder")
	}
}

func TestReceiptAdvice(t *testing.T) {
	m := model{state: failed, width: 126, height: 44, p: plan{Receipt: filepath.Join(t.TempDir(), "receipt.json")}}
	if strings.Contains(m.View(), "Inspect the recovery receipt") {
		t.Fatal("phantom receipt")
	}
	if err := os.WriteFile(m.p.Receipt, []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(m.View(), "Inspect the recovery receipt") {
		t.Fatal("missing recovery advice")
	}
}
