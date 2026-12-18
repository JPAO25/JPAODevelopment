package main

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/x/ansi"
)

func TestOwnerOnboarding(t *testing.T) {
	for _, size := range [][2]int{{52, 17}, {126, 44}} {
		m := model{width: size[0], height: size[1], choice: 1, state: review, offset: 2, p: plan{Selected: "Moderate", Approval: strings.Repeat("b", 64)}}
		next, cmd := m.prepareReview("Owner key not registered yet.")
		m = next.(model)
		if cmd != nil || m.state != setup || m.o.guided() || m.o.receipt != "" || m.ready() {
			t.Fatal("missing key advanced install")
		}
		press := func(k tea.KeyType) {
			next, cmd := m.Update(tea.KeyMsg{Type: k})
			if cmd != nil {
				t.Fatal("unexpected command")
			}
			m = next.(model)
		}
		check := func(want string) {
			s := ansi.Strip(m.View())
			if !strings.Contains(s, want) || strings.Contains(s, "Inspect any receipt") || strings.Count(s, "\n") >= m.height {
				t.Fatal(s)
			}
			for _, line := range strings.Split(s, "\n") {
				if ansi.StringWidth(line) > m.width {
					t.Fatal(line)
				}
			}
		}
		check("No receipt created")
		for _, label := range setupChoices[:len(setupChoices)-2] {
			press(tea.KeyEnter)
			if m.state != instructions {
				t.Fatal("missing instructions")
			}
			check(label)
			press(tea.KeyEsc)
			press(tea.KeyDown)
		}
		press(tea.KeyDown)
		press(tea.KeyEnter)
		if m.state != review || m.choice != 1 || m.offset != 2 || m.problem != "" {
			t.Fatal("lost review")
		}
		check("Preview only")
	}
}

func TestSetupKeyShape(t *testing.T) {
	fields := "ssh-ed25519 " + base64.StdEncoding.EncodeToString([]byte("\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20"+strings.Repeat("a", 32)))
	if !publicKey([]byte(fields + " owner\n")) {
		t.Fatal("missing public key")
	}
	for _, s := range []string{"", "ssh-ed25519 !!!", fields + "\n" + fields, "ssh-rsa bad", fields + "\x00"} {
		if publicKey([]byte(s)) {
			t.Fatal("invalid public key")
		}
	}
}

func TestReceiptAdvice(t *testing.T) {
	m := model{state: failed, width: 126, height: 44, o: options{receipt: filepath.Join(t.TempDir(), "receipt.json")}}
	if strings.Contains(m.View(), "receipt") {
		t.Fatal("phantom receipt")
	}
	if err := os.WriteFile(m.o.receipt, []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(m.View(), "Inspect the recovery receipt") {
		t.Fatal("missing recovery advice")
	}
}
