package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode"

	tea "github.com/charmbracelet/bubbletea"
	lip "github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"
)

var names = []string{"Foundation", "Moderate", "Advanced"}
var accents = []string{"#52F5CE", "#86BDFF", "#FF9967"}
var details = []string{"Baseline checks", "Tests + risk review", "Threats + supply chain"}

func index(s string) int { return slices.Index(names, s) }

type step int

const (
	scan step = iota
	choose
	edit
	preview
	review
	install
	finish
	failed
)

type model struct {
	attempted                            bool
	viewing                              bool
	saved                                int
	o                                    options
	p                                    plan
	state                                step
	choice, width, height, frame, offset int
	draft, problem                       string
}
type result struct {
	p   plan
	err error
}
type pulse time.Time

func tick() tea.Cmd {
	return tea.Tick(90*time.Millisecond, func(t time.Time) tea.Msg { return pulse(t) })
}
func (m model) busy() bool { return m.state == scan || m.state == preview || m.state == install }
func (m model) Init() tea.Cmd {
	return tea.Batch(tick(), func() tea.Msg {
		tier, id := "", ""
		if m.state != scan {
			tier = names[m.choice]
		}
		if m.state == install {
			id = m.p.Approval
		}
		p, e := m.o.run(tier, id)
		return result{p, e}
	})
}
func (m model) ready() bool { return !m.p.blocked() && m.p.Approval != "" }
func (m model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch v := msg.(type) {
	case tea.WindowSizeMsg:
		if m.viewing {
			m.saved = 0
		}
		m.width = v.Width
		m.height = v.Height
		m.offset = 0
	case pulse:
		if m.busy() {
			m.frame++
			return m, tick()
		}
	case result:
		m.p = v.p
		m.offset = 0
		if v.err != nil {
			m.problem = clean(v.err.Error())
			m.state = failed
			return m, nil
		}
		switch m.state {
		case scan:
			m.choice = index(m.p.Selected)
			m.state = choose
		case preview:
			m.state = review
		case install:
			m.state = finish
		}
	case tea.KeyMsg:
		k := v.String()
		if m.state == install {
			return m, nil
		}
		if k == "ctrl+c" || k == "q" && m.state != edit {
			return m, tea.Quit
		}
		if m.busy() {
			return m, nil
		}
		switch m.state {
		case edit:
			switch v.Type {
			case tea.KeyEsc:
				m.state = choose
			case tea.KeyEnter:
				m.o.description = m.draft
				m.state = scan
				return m, m.Init()
			case tea.KeyBackspace:
				if r := []rune(m.draft); len(r) > 0 {
					m.draft = string(r[:len(r)-1])
				}
			case tea.KeyRunes, tea.KeySpace:
				for _, r := range v.Runes {
					if unicode.IsPrint(r) && len(m.draft) < 512 {
						m.draft += string(r)
					}
				}
			}
		case choose:
			switch k {
			case "left", "up":
				m.choice = max(index(m.p.Selected), m.choice-1)
			case "right", "down":
				m.choice = min(2, m.choice+1)
			case "d":
				m.draft = m.o.description
				m.state = edit
			case "g":
				m.o.github = !m.o.github
			case "enter":
				m.state = preview
				return m, m.Init()
			case "esc":
				return m, tea.Quit
			}
		case review:
			if m.viewing {
				if k == "esc" || k == "v" {
					m.viewing = false
					m.offset = min(m.saved, m.last())
				} else {
					m.scroll(k)
				}
				return m, nil
			}
			switch k {
			case "v":
				if len(m.p.Preview) > 0 {
					m.saved, m.offset = m.offset, 0
					m.viewing = true
				}
			case "i", "enter":
				if m.width >= 52 && m.height >= 17 && m.ready() {
					m.attempted = true
					m.state = install
					return m, m.Init()
				}
			case "esc":
				m.state = scan
				return m, m.Init()
			default:
				m.scroll(k)
			}
		case finish, failed:
			if k == "enter" || k == "esc" {
				return m, tea.Quit
			}
		}
	}
	return m, nil
}
func (m *model) scroll(k string) {
	switch k {
	case "up":
		m.offset = max(0, m.offset-1)
	case "down":
		m.offset = min(m.last(), m.offset+1)
	case "pgdown":
		m.offset = min(m.last(), m.offset+m.page())
	case "pgup":
		m.offset = max(0, m.offset-m.page())
	}
}
func color(hex, s string) string {
	return lip.NewStyle().Foreground(lip.Color(hex)).Background(lip.Color("#090E18")).Bold(true).Render(s)
}
func (m model) cards() string {
	var cards []string
	for i, name := range names {
		label := "  Optional"
		if i < index(m.p.Selected) {
			label = "  Below minimum"
		} else if i == index(m.p.Selected) {
			label = "  Recommended"
		}
		edge := "#454851"
		mark := "  "
		if i == m.choice {
			edge = accents[i]
			mark = "◆ "
		}
		title := color(accents[i], mark+strings.ToUpper(name))
		if m.width < 81 || m.height < 23 {
			cards = append(cards, title+label)
			continue
		}
		bar := "  "
		for j, shade := range [3][4]string{
			{"#11504F", "#138A82", "#29BCAB", accents[0]},
			{"#222C75", "#354DC2", "#4988FF", accents[1]},
			{"#682339", "#B63F38", "#EB672C", accents[2]},
		}[i] {
			bar += color(shade, []string{"░░", "▒▒", "▓▓", "██"}[j])
		}
		cards = append(cards, lip.NewStyle().Border(lip.RoundedBorder()).BorderForeground(lip.Color(edge)).Width(min(34, m.width/3-3)).Render(bar+"\n"+title+"\n  "+details[i]+"\n"+label))
	}
	if m.width < 81 || m.height < 23 {
		return strings.Join(cards, "\n")
	}
	return lip.JoinHorizontal(lip.Top, cards...)
}
func (m model) page() int { return max(1, m.height-9) }
func (m model) lines() []string {
	p := m.p
	if m.viewing {
		var content strings.Builder
		for _, c := range p.Changes {
			fmt.Fprintf(&content, "%s  %04o\n", clean(c.Path), c.AfterMode)
			if body, ok := p.Preview[c.Path]; ok {
				for _, line := range strings.Split(body, "\n") {
					content.WriteString("  " + clean(line) + "\n")
				}
			} else {
				content.WriteString("Installation metadata or baseline copy · SHA-256 " + c.After + "\n")
			}
			content.WriteString("\n")
		}
		return strings.Split(ansi.Hardwrap(content.String(), max(1, m.width-3), true), "\n")
	}
	text := fmt.Sprintf("Target  %s\nTier    %s   /   %s\n", clean(p.Target), p.Selected, p.CI)
	if p.Receipt != "" {
		text += "Undo    " + clean(p.Receipt) + "\n"
	}
	text += fmt.Sprintf("%d local files · no GitHub changes\n", len(p.Changes))
	for _, c := range p.Changes {
		op := "+ "
		if c.Before != nil {
			op = "~ "
		}
		text += fmt.Sprintf("%s%s  %04o\n", op, clean(c.Path), c.AfterMode)
	}
	return strings.Split(ansi.Hardwrap(strings.TrimSpace(text), max(1, m.width-3), true), "\n")
}
func (m model) last() int { return max(0, len(m.lines())-m.page()) }
func (m model) failureHint() string {
	if m.p.Receipt != "" {
		if _, err := os.Lstat(m.p.Receipt); err == nil {
			return "\nInspect the recovery receipt before retrying.\n" + clean(m.p.Receipt)
		}
	}
	if m.attempted {
		return "\nCheck the project before retrying."
	}
	return ""
}
func (m model) View() string {
	if m.width < 52 || m.height < 17 {
		return "Resize to 52 × 17 or larger."
	}
	accent := func(s string) string { return color(accents[m.choice], s) }
	head := accent("▰▰▰  JPAO") + "   PLAYBOOK     /     init\n" + color("#555962", strings.Repeat("─", min(103, m.width-2))) + "\n\n"
	wrap := func(s string) string { return ansi.Hardwrap(s, m.width-2, true) }
	switch m.state {
	case choose:
		stacks := []string{}
		for _, c := range m.p.Components {
			for _, s := range c.Stacks {
				if !slices.Contains(stacks, s) {
					stacks = append(stacks, s)
				}
			}
		}
		slices.Sort(stacks)
		if len(stacks) == 0 {
			stacks = append(stacks, "Unknown stack")
		}
		ci := "Local only"
		if m.o.github {
			ci = "GitHub Actions"
		}
		reason := strings.Join(append(m.p.Reasons, m.p.Questions...), ", ")
		return head + "01   Choose your playbook\n" + ansi.Truncate(clean(strings.Join(stacks, " + ")), m.width-21, "…") + "   /   " + ci + "\n\n" + m.cards() + "\n\n" + accent("Why  ") + ansi.Truncate(clean(reason), m.width-8, "…") + "\n" + ansi.Truncate("Project  "+clean(m.o.description), m.width-2, "…") + "\n\n" + accent("← → tier   d describe   g CI   Enter review   q quit")
	case edit:
		return head + "What are you building?  Keep secrets out.\n\n" + wrap(clean(m.draft)+"▏") + "\n\n" + accent("Enter recommend   Esc cancel")
	case review:
		lines := m.lines()
		help := "i  Install   v  Review files   Esc  Cancel"
		title := "02   Install " + m.p.Selected + " playbook?      ↑ ↓ scroll"
		if m.viewing {
			help = "v  Return to plan"
			title = "Generated files    ↑ ↓ scroll   Esc back"
		} else if m.p.blocked() {
			help = "Blocked · inspect conflicts, discovery and current installation with jpao init --json"
		}
		return head + title + "\n\n" + strings.Join(lines[m.offset:min(len(lines), m.offset+m.page())], "\n") + "\n\n" + accent(wrap(help)) + "\nq quit"
	case finish:
		return head + accent("✓  "+m.p.Selected+" installed and verified") + "\n" + wrap(fmt.Sprintf("%d files · %d deferred checks\nUndo receipt %s\nReview the diff and open a pull request.\nEnter close", len(m.p.Changes), len(m.p.Deferred), clean(m.p.Receipt)))
	case failed:
		return head + wrap("Stopped · "+m.problem+m.failureHint()+"\nEnter close")
	}
	return head + accent(string([]rune("⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏")[m.frame%10])) + "  " + map[step]string{scan: "Inspecting project", preview: "Preparing exact plan", install: "Installing and verifying"}[m.state]
}
func main() {
	// One program: `jpao init` at a terminal opens these screens; every other use
	// (agents, scripts, --json, --approve, status, rollback, host) runs the engine.
	if !interactive(os.Args[1:], isTerminal(os.Stdin) && isTerminal(os.Stdout)) {
		if err := passthrough(os.Args[1:]); err != nil {
			fmt.Fprintln(os.Stderr, "jpao:", clean(err.Error()))
			os.Exit(2)
		}
		return
	}
	var o options
	args := os.Args[2:]
	o.target = "."
	if len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		o.target = args[0]
		args = args[1:]
	}
	f := flag.NewFlagSet("jpao init", flag.ExitOnError)
	f.StringVar(&o.description, "description", "", "Project purpose")
	f.BoolVar(&o.github, "github", false, "Include GitHub Actions")
	f.StringVar(&o.receipt, "receipt", "", "Recovery receipt path outside the target (default ~/.jpao/receipts)")
	f.Parse(args)
	if f.NArg() != 0 {
		f.Usage()
		os.Exit(2)
	}
	target, err := filepath.Abs(o.target)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	o.target = target
	final, err := tea.NewProgram(model{o: o}, tea.WithAltScreen()).Run()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	done := final.(model)
	if done.state == finish {
		fmt.Println("Installed and verified", done.p.Selected, "in", clean(done.p.Target))
		fmt.Println("Undo with: jpao rollback", clean(done.p.Target), "--receipt", clean(done.p.Receipt))
	}
	if done.state == failed {
		fmt.Fprintln(os.Stderr, done.problem)
		os.Exit(1)
	}
}
