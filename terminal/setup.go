package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"syscall"

	tea "github.com/charmbracelet/bubbletea"
	lip "github.com/charmbracelet/lipgloss"
)

// This check only steers onboarding. The engine independently validates
// ownership, trust and the signature again before any project write.
func registrationIssue() string {
	const unsafe = "Ask an admin to check owner registration."
	path := anchor()
	for dir := filepath.Dir(path); ; dir = filepath.Dir(dir) {
		st, err := os.Lstat(dir)
		if os.IsNotExist(err) {
			return "Owner key not registered yet."
		}
		if err != nil || !st.IsDir() || st.Sys().(*syscall.Stat_t).Uid != 0 || st.Mode().Perm()&0022 != 0 {
			return unsafe
		}
		if dir == "/" {
			break
		}
	}
	st, err := os.Lstat(path)
	if os.IsNotExist(err) {
		return "Owner key not registered yet."
	}
	if err != nil || !st.Mode().IsRegular() || st.Size() > 4096 || st.Mode().Perm()&0022 != 0 {
		return unsafe
	}
	stat := st.Sys().(*syscall.Stat_t)
	if stat.Uid != 0 || stat.Nlink != 1 {
		return unsafe
	}
	data, err := os.ReadFile(path)
	if err != nil || !publicKey(data) {
		return unsafe
	}
	return ""
}

func publicKey(data []byte) bool {
	fields := bytes.Fields(bytes.TrimSpace(data))
	if len(fields) < 2 || string(fields[0]) != "ssh-ed25519" || bytes.ContainsAny(bytes.TrimSpace(data), "\r\n\x00") {
		return false
	}
	wire, err := base64.StdEncoding.DecodeString(string(fields[1]))
	const prefix = "\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20"
	return err == nil && len(wire) == len(prefix)+32 && bytes.HasPrefix(wire, []byte(prefix))
}

var setupChoices = []string{"Set up owner verification", "Use an existing owner key", "View registration instructions", "Using one computer?", "Check registration again", "Return to preview"}

func (m model) prepareReview(issue string) (tea.Model, tea.Cmd) {
	if issue != "" {
		m.state = setup
		m.problem = issue
		return m, nil
	}
	home, err := homeDir()
	if err == nil {
		m.o, err = m.o.prepare(home)
	}
	if err != nil {
		m.problem = clean(err.Error())
		m.state = failed
		return m, nil
	}
	m.problem = ""
	m.state = preview
	return m, m.Init()
}

func (m model) setupKey(key string) (tea.Model, tea.Cmd) {
	if key == "esc" {
		if m.state == instructions {
			m.state = setup
		} else {
			m.state = review
			m.problem = ""
		}
		return m, nil
	}
	if m.width < 52 || m.height < 17 {
		return m, nil
	}
	if key == "r" || key == "enter" && m.state == setup && m.menu == len(setupChoices)-2 {
		issue := registrationIssue()
		if issue != "" {
			issue = "Retry: " + issue
		}
		return m.prepareReview(issue)
	}
	if m.state == instructions {
		if key == "enter" {
			m.state = setup
		}
		return m, nil
	}
	switch key {
	case "up":
		m.menu = max(0, m.menu-1)
	case "down":
		m.menu = min(len(setupChoices)-1, m.menu+1)
	case "enter":
		if m.menu == len(setupChoices)-1 {
			m.state = review
			m.problem = ""
		} else {
			m.state = instructions
		}
	}
	return m, nil
}

func (m model) setupView() string {
	title := lip.NewStyle().Bold(true)
	if m.state == instructions {
		pages := []string{
			"On a separate signing computer, run\n\n  jpao owner setup\n\nChoose a strong passphrase. Keep the private key there. Give only owner.pub to the administrator of the installation computer.",
			"Keep your private key on the signing computer. Give only its .pub file to the administrator. Compare fingerprints independently.\n\nAfter review, sign on that computer with\n  jpao owner sign /absolute/path/to/key",
			"An administrator on the installation computer registers the public key here\n\n  " + anchor() + "\n\nUse root ownership, directory mode 0755 and file mode 0644. Verify the fingerprint first. Never replace an unfamiliar key.",
			"You can preview on this computer. Installation requires a separate trusted environment, such as an isolated VM. Keep the signing key here. Register only the public key there and repeat the preview there. Never share passwords or keys in chat.",
		}
		return title.Render(setupChoices[m.menu]) + "\n\n" + lip.NewStyle().Width(m.width-2).Render(pages[m.menu]) + "\n\nEsc back   r check again   q quit"
	}
	var b strings.Builder
	fmt.Fprintln(&b, title.Render("Owner verification required"))
	fmt.Fprintln(&b, "✓ Plan ready   ○ Verify owner   ○ Install")
	fmt.Fprintln(&b, "\n"+m.problem)
	for i, label := range setupChoices {
		if i == m.menu {
			fmt.Fprintln(&b, lip.NewStyle().Reverse(true).Bold(true).Render(" › "+label+" "))
		} else {
			fmt.Fprintln(&b, "   "+label)
		}
	}
	fmt.Fprint(&b, "\nNo project files changed. No receipt created.\n↑ ↓ choose   Enter open   Esc preview   q quit")
	return b.String()
}

func (m model) failureHint() string {
	if m.o.receipt != "" {
		if _, err := os.Lstat(m.o.receipt); err == nil {
			return "\nInspect the recovery receipt before retrying.\n" + clean(m.o.receipt)
		}
	}
	if m.attempted {
		return "\nCheck the project before retrying."
	}
	return ""
}
