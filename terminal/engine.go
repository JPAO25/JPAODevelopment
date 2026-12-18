package main

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"unicode"
)

// The Rust Playbook Engine for this platform (ADR-0006). Releases copy the
// matching build here; locally, go generate builds it with cargo.
//
//go:generate sh -c "cd ../engine && cargo build --locked --release && cp target/release/jpao ../terminal/engine.bin"
//go:embed engine.bin
var engineBinary []byte

var planID = regexp.MustCompile("^[a-f0-9]{64}$")

type plan struct {
	Preview                                                                     map[string]string
	Recommended, Selected, Approval, Target, Receipt, CI, Current, Installation string
	Reasons, Questions, Errors, Deferred                                        []string
	Limits, Sensitive, Conflicts                                                []json.RawMessage
	Changes                                                                     []struct {
		Path, After string
		AfterMode   int
		Before      *string
	}
	Components map[string]struct{ Stacks []string }
	Applied    bool
}

// options are what the user chose. The engine decides everything else.
type options struct {
	target, description, receipt string
	github                       bool
}

func clean(s string) string {
	return strings.Map(func(r rune) rune {
		if !unicode.IsPrint(r) {
			return '�'
		}
		return r
	}, s)
}

func private(dir string) error {
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() || info.Mode().Perm()&0o077 != 0 {
		return fmt.Errorf("engine folder %s must be a private directory", dir)
	}
	if st, ok := info.Sys().(*syscall.Stat_t); ok && int(st.Uid) != os.Getuid() {
		return fmt.Errorf("engine folder %s must belong to you", dir)
	}
	return nil
}

// enginePath unpacks the embedded engine once into a private cache folder named
// after its digest, and checks the copy's digest before every use.
func enginePath() (string, error) {
	sum := sha256.Sum256(engineBinary)
	digest := hex.EncodeToString(sum[:])
	base, err := os.UserCacheDir()
	if err != nil {
		return "", fmt.Errorf("no cache folder for the engine: %v", err)
	}
	dir := filepath.Join(base, "jpao", "engine-"+digest[:16])
	if err = os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	for _, d := range []string{filepath.Join(base, "jpao"), dir} {
		if err = private(d); err != nil {
			return "", err
		}
	}
	path := filepath.Join(dir, "jpao")
	if data, err := os.ReadFile(path); err == nil {
		check := sha256.Sum256(data)
		if bytes.Equal(check[:], sum[:]) {
			return path, nil
		}
	}
	tmp, err := os.CreateTemp(dir, ".jpao-")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name())
	if _, err = tmp.Write(engineBinary); err == nil {
		err = tmp.Chmod(0o700)
	}
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return "", err
	}
	return path, os.Rename(tmp.Name(), path)
}

// run previews (id == "") or installs the exact plan the user confirmed (ADR-0007).
func (o options) run(tier, id string) (plan, error) {
	var p plan
	engine, err := enginePath()
	if err != nil {
		return p, err
	}
	args := []string{"init", o.target, "--json", "--description=" + o.description}
	if o.github {
		args = append(args, "--github")
	}
	if tier != "" {
		args = append(args, "--tier", strings.ToLower(tier))
	}
	if o.receipt != "" {
		args = append(args, "--receipt="+o.receipt)
	}
	if id != "" {
		args = append(args, "--approve", id)
	} else {
		args = append(args, "--dry-run", "--show-files")
	}
	data, err := exec.Command(engine, args...).Output()
	if json.Unmarshal(data, &p) != nil {
		return p, fmt.Errorf("cannot read the engine's result: %v", err)
	}
	if len(p.Errors) > 0 {
		return p, fmt.Errorf("%s", strings.Join(p.Errors, ", "))
	}
	if err != nil {
		return p, err
	}
	if id != "" && (!p.Applied || p.Installation != "complete") {
		return p, fmt.Errorf("installation unconfirmed, inspect receipt")
	}
	if id == "" && (!planID.MatchString(p.Approval) || index(p.Selected) < 0) {
		return p, fmt.Errorf("invalid plan")
	}
	return p, nil
}

func (p plan) blocked() bool {
	return len(p.Conflicts)+len(p.Limits)+len(p.Sensitive) > 0 || p.Current != "" || len(p.Changes) == 0
}

// interactive reports whether `jpao init ARGS` should open the installer screens:
// a person at a terminal, using only the options the screens offer. Anything
// else (agents, scripts, --json, --approve, other commands) goes to the engine.
func interactive(args []string, terminal bool) bool {
	if !terminal || len(args) == 0 || args[0] != "init" {
		return false
	}
	rest := args[1:]
	if len(rest) > 0 && !strings.HasPrefix(rest[0], "-") {
		rest = rest[1:]
	}
	for i := 0; i < len(rest); i++ {
		flag, _, inline := strings.Cut(rest[i], "=")
		switch flag {
		case "--github":
			if inline {
				return false
			}
		case "--description", "--receipt":
			if !inline {
				i++
			}
		default:
			return false
		}
	}
	return true
}

func isTerminal(f *os.File) bool {
	info, err := f.Stat()
	return err == nil && info.Mode()&os.ModeCharDevice != 0
}

// passthrough replaces this process with the engine, same arguments and environment.
func passthrough(args []string) error {
	engine, err := enginePath()
	if err != nil {
		return err
	}
	return syscall.Exec(engine, append([]string{"jpao"}, args...), os.Environ())
}
