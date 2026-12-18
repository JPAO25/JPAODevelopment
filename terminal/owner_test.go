package main

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	tea "github.com/charmbracelet/bubbletea"
)

func physicalTemp(t *testing.T) string {
	t.Helper()
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestPrivateSession(t *testing.T) {
	home := physicalTemp(t)
	target := filepath.Join(home, "project")
	if err := os.Mkdir(target, 0700); err != nil {
		t.Fatal(err)
	}
	if _, err := sessionDir(home, home); err == nil {
		t.Fatal("receipt in target")
	}
	if _, err := sessionDir(target, home); err == nil {
		t.Fatal("nested receipt")
	}
	o := options{target: target, github: true}
	initial, err := o.run("Moderate", "")
	if err != nil {
		t.Fatal(err)
	}
	o, err = o.prepare(home)
	if err != nil {
		t.Fatal(err)
	}
	p, err := o.run("Moderate", "")
	if err != nil {
		t.Fatal(err)
	}
	if p.Approval == initial.Approval || p.Receipt != o.receipt || p.Preview[".playbook/check.py"] == "" {
		t.Fatal("review not bound")
	}
	for name, mode := range map[string]os.FileMode{o.guideDir: 0700, filepath.Join(o.guideDir, "review.json"): 0600} {
		info, err := os.Stat(name)
		if err != nil || info.Mode().Perm() != mode {
			t.Fatal("private permissions", err)
		}
	}
	m := model{o: o, p: p, state: review, width: 90, height: 22}
	press := func(msg tea.KeyMsg) tea.Cmd { next, cmd := m.Update(msg); m = next.(model); return cmd }
	key := func(s string) tea.KeyMsg { return tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune(s)} }
	press(key("a"))
	if m.state != review {
		t.Fatal("skipped review")
	}
	m.offset = m.last()
	press(key("v"))
	if !m.viewing || !strings.Contains(m.View(), "Generated files") || press(key("i")) != nil {
		t.Fatal("file viewer")
	}
	press(key("v"))
	press(key("a"))
	if m.state != approvalEntry {
		t.Fatal("approval prompt unavailable")
	}
	press(key("DUMMY_PRIVATE_INPUT"))
	if strings.Contains(m.View(), "DUMMY_PRIVATE_INPUT") {
		t.Fatal("echoed code")
	}
	press(tea.KeyMsg{Type: tea.KeyEnter})
	if m.ready() || m.state != approvalEntry {
		t.Fatal("accepted malformed approval")
	}
	code, pubKey := testSignature(t, p.Approval)
	press(tea.KeyMsg{Type: tea.KeyRunes, Paste: true, Runes: []rune(code)})
	press(tea.KeyMsg{Type: tea.KeyEnter})
	if !m.ready() || m.state != review || strings.Contains(m.View(), code) {
		t.Fatal("confirmation missing")
	}
	if press(key("i")) == nil || m.state != install {
		t.Fatal("explicit install required")
	}
	if err = o.submit(code, p.Approval); err != nil {
		t.Fatal(err)
	}
	if err = o.submit(code, p.Approval); err == nil {
		t.Fatal("overwrote authorization")
	}
	if _, err = o.run("Moderate", p.Approval); err == nil {
		t.Fatal("trusted test signer")
	}
	if _, err = os.Stat(o.receipt); !os.IsNotExist(err) {
		t.Fatal("unverified receipt")
	}
	if entries, err := os.ReadDir(target); err != nil || len(entries) != 0 {
		t.Fatal("target modified")
	}
	// Match scripts/test_portable.py. Only the test process substitutes a
	// fixture trust anchor. Exercise actual OpenSSH, plan and receipt checks.
	const fixture = `import pathlib, runpy, sys
sys.path.insert(0, str(pathlib.Path("../scripts/portable").resolve()))
import authority
key = pathlib.Path(sys.argv.pop(1)).read_bytes()
authority.trusted_key = lambda role: key if role == "owner" else b""
runpy.run_path(sys.path[0] + "/__main__.py", run_name="__main__")
`
	apply := func() error {
		cmd := exec.Command("python3", "-I", "-B", "-c", fixture, pubKey, "init", target, "--github", "--tier", "moderate", "--receipt", o.receipt, "--authorization", o.authorization, "--approve", p.Approval)
		return cmd.Run()
	}
	changed := filepath.Join(target, "README.md")
	if err = os.WriteFile(changed, []byte("changed"), 0600); err != nil {
		t.Fatal(err)
	}
	if apply() == nil {
		t.Fatal("accepted stale plan")
	}
	if err = os.Remove(changed); err != nil {
		t.Fatal(err)
	}
	if err = apply(); err != nil {
		t.Fatal("signed install", err)
	}
	if info, err := os.Stat(o.receipt); err != nil || info.Mode().Perm() != 0600 {
		t.Fatal("missing private receipt", err)
	}
	if apply() == nil {
		t.Fatal("accepted replay")
	}

}

func testSignature(t *testing.T, id string) (string, string) {
	t.Helper()
	key := filepath.Join(physicalTemp(t), "owner")
	if err := exec.Command("/usr/bin/ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", key).Run(); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Unix()
	code, err := signDecision(key, id, now)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		id string
		at int64
	}{{id, now - 1}, {id, now + 600}, {strings.Repeat("0", 64), now}} {
		if _, _, err = unpack(code, tc.id, tc.at); err == nil {
			t.Fatal("invalid approval accepted")
		}
	}
	doc, sig, err := unpack(code, id, now)
	if err != nil {
		t.Fatal(err)
	}
	pub, err := os.ReadFile(key + ".pub")
	if err != nil {
		t.Fatal(err)
	}
	if err = privateFile(key+".allowed", append([]byte("owner "), pub...)); err != nil {
		t.Fatal(err)
	}
	if err = privateFile(key+".sig", sig); err != nil {
		t.Fatal(err)
	}
	verify := exec.Command("/usr/bin/ssh-keygen", "-Y", "verify", "-f", key+".allowed", "-I", "owner", "-n", "jpao-approve", "-s", key+".sig")
	verify.Stdin = bytes.NewReader(doc)
	if err = verify.Run(); err != nil {
		t.Fatal(err)
	}
	return code, key + ".pub"
}
