package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"unicode"
)

//go:generate python3 -I ../scripts/bundle.py engine.pyz
//go:embed engine.pyz
var bundle []byte

type plan struct {
	Recommended, Selected, Approval, Target, Receipt, CI, Current, Installation string
	Reasons, Questions, Errors, Deferred                                        []string
	Limits, Sensitive, Conflicts                                                []json.RawMessage
	Changes                                                                     []struct {
		Path   string
		Before *string
	}
	Components map[string]struct{ Stacks []string }
	Applied    bool
}
type options struct {
	target, description, receipt, authorization string
	github                                      bool
}

func clean(s string) string {
	return strings.Map(func(r rune) rune {
		if !unicode.IsPrint(r) {
			return '�'
		}
		return r
	}, s)
}
func (o options) run(tier, id string) (plan, error) {
	var p plan
	dir, err := os.MkdirTemp("", "jpao-")
	if err != nil {
		return p, err
	}
	defer os.RemoveAll(dir)
	path := filepath.Join(dir, "engine.pyz")
	if err = os.WriteFile(path, bundle, 0600); err != nil {
		return p, err
	}
	args := []string{"-I", "-B", path, "init", o.target, "--json", "--description=" + o.description}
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
		if o.receipt == "" || o.authorization == "" {
			return p, fmt.Errorf("receipt and authorization required")
		}
		args = append(args, "--approve", id, "--authorization="+o.authorization)
	} else {
		args = append(args, "--dry-run")
	}
	data, err := exec.Command("python3", args...).Output()
	if json.Unmarshal(data, &p) != nil {
		return p, fmt.Errorf("cannot read installer result (Python 3.11+ required): %v", err)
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
	if id == "" && (len(p.Approval) != 64 || index(p.Selected) < 0) {
		return p, fmt.Errorf("invalid plan")
	}
	return p, nil
}
func (p plan) blocked() bool {
	return len(p.Conflicts)+len(p.Limits)+len(p.Sensitive) > 0 || p.Current != "" || len(p.Changes) == 0
}
