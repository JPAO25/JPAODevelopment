package main

import (
	"bufio"
	"bytes"
	"encoding/base64"
	"fmt"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/charmbracelet/x/term"
)

var planID = regexp.MustCompile("^[a-f0-9]{64}$")

func homeDir() (string, error) {
	u, err := user.Current()
	if err != nil {
		return "", err
	}
	return filepath.EvalSymlinks(u.HomeDir)
}

// Do not create anything until the owner explicitly requests a private review.
func sessionDir(home, target string) (string, error) {
	resolved, err := filepath.EvalSymlinks(target)
	if err != nil {
		return "", err
	}
	rel, err := filepath.Rel(resolved, home)
	if err != nil || (rel != ".." && !strings.HasPrefix(rel, "../")) {
		return "", fmt.Errorf("choose a project outside the runner's home root or use an external receipt")
	}
	if err = protectedHome(home); err != nil {
		return "", err
	}
	return os.MkdirTemp(home, ".jpao-install-")
}

func protectedHome(home string) error {
	if home == "/" || !filepath.IsAbs(home) || filepath.Clean(home) != home {
		return fmt.Errorf("expected an absolute home path")
	}
	for path := home; path != "/"; path = filepath.Dir(path) {
		info, err := os.Lstat(path)
		if err != nil || !info.IsDir() {
			return fmt.Errorf("unsafe home directory")
		}
		uid := int(info.Sys().(*syscall.Stat_t).Uid)
		if path == home && uid != os.Getuid() || info.Mode()&os.ModeSticky == 0 && ((uid != 0 && uid != os.Getuid()) || info.Mode().Perm()&0022 != 0) {
			return fmt.Errorf("use an owner-controlled home directory")
		}
	}
	return nil
}

// managedMode reports whether an administrator provisioned an owner key on this
// computer (ADR-0007 Managed). Without one, the installer runs in Individual
// mode: the user confirms the exact plan and the engine keeps a private receipt.
// Any error other than "not found" keeps Managed, the stricter mode.
var managedMode = func() bool {
	_, err := os.Lstat(anchor())
	return !os.IsNotExist(err)
}

func anchor() string {
	if runtime.GOOS == "darwin" {
		return "/private/etc/jpao/owner.pub"
	}
	return "/etc/jpao/owner.pub"
}

func privateFile(path string, data []byte) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	closeErr := f.Close()
	if err != nil {
		return err
	}
	return closeErr
}

func decision(id string, issued int64) []byte {
	return []byte(fmt.Sprintf(`{"plan":"%s","issued":%d,"expires":%d}`, id, issued, issued+600))
}

// Only the engine can authenticate this signature. Never accept a plan,
// expiry, key, filename or operation chosen by the pasted input.
func unpack(code, id string, now int64) ([]byte, []byte, error) {
	invalid := fmt.Errorf("use a fresh approval from the owner for this exact plan")
	if len(code) > 1024 || !planID.MatchString(id) {
		return nil, nil, invalid
	}
	fields := strings.Split(code, ".")
	if len(fields) != 4 || fields[0] != "jpao1" || fields[1] != id {
		return nil, nil, invalid
	}
	issued, err := strconv.ParseInt(fields[2], 10, 64)
	if err != nil || issued > now || issued <= now-600 {
		return nil, nil, invalid
	}
	sig, err := base64.RawURLEncoding.DecodeString(fields[3])
	if err != nil || !bytes.HasPrefix(sig, []byte("-----BEGIN SSH SIGNATURE-----\n")) {
		return nil, nil, invalid
	}
	return decision(id, issued), sig, nil
}

func (o options) submit(code, id string) error {
	doc, sig, err := unpack(code, id, time.Now().Unix())
	if err != nil {
		return err
	}
	if err = privateFile(o.authorization, doc); err != nil {
		return err
	}
	return privateFile(o.authorization+".sig", sig)
}

// Separate signing workstation only. Never run a signer from the install UI.
func owner(args []string) error {
	if !term.IsTerminal(os.Stdin.Fd()) || !term.IsTerminal(os.Stdout.Fd()) {
		return fmt.Errorf("use an interactive owner terminal")
	}
	home, err := homeDir()
	if err != nil {
		return err
	}
	if err = protectedHome(home); err != nil {
		return err
	}
	dir := filepath.Join(home, ".jpao-owner")
	key := filepath.Join(dir, "owner")
	if len(args) == 1 && args[0] == "setup" {
		if err = os.Mkdir(dir, 0700); err != nil {
			return err
		}
		fmt.Println("Choose a strong passphrase. Keep the private key on this signing machine.")
		cmd := exec.Command("/usr/bin/ssh-keygen", "-t", "ed25519", "-C", "JPAO owner", "-f", key)
		cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
		cmd.Env = []string{"PATH=/usr/bin:/bin"}
		if err = cmd.Run(); err != nil {
			return err
		}
		fmt.Println("Give only", clean(key+".pub"), "to the runner administrator. Compare fingerprints independently.")
		return nil
	}
	if len(args) < 1 || len(args) > 2 || args[0] != "sign" {
		return fmt.Errorf("usage: jpao owner setup | jpao owner sign [existing-key-path]")
	}
	if len(args) == 2 {
		key = args[1]
	}
	st, err := os.Lstat(key)
	if err != nil || !filepath.IsAbs(key) || !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 || int(st.Sys().(*syscall.Stat_t).Uid) != os.Getuid() {
		return fmt.Errorf("use jpao owner setup on your signing machine or supply an absolute private owner key path")
	}
	fmt.Print("On the trusted runner, review the local init files, modes, target and receipt.\nPaste the reviewed 64-character plan ID (never a token): ")
	input := bufio.NewScanner(os.Stdin)
	if !input.Scan() || !planID.MatchString(input.Text()) {
		return fmt.Errorf("invalid plan ID")
	}
	id := input.Text()
	fmt.Printf("Plan %s\nSign only if this matches the runner. Valid for 10 minutes.\nType SIGN to approve: ", id)
	if !input.Scan() || input.Text() != "SIGN" {
		return fmt.Errorf("cancelled")
	}
	issued := time.Now().Unix()
	sig, err := signDecision(key, id, issued)
	if err != nil {
		return err
	}
	fmt.Printf("Return this private approval only to the runner.\n%s\n", sig)
	return nil
}

func signDecision(key, id string, issued int64) (string, error) {
	cmd := exec.Command("/usr/bin/ssh-keygen", "-Y", "sign", "-f", key, "-n", "jpao-approve")
	cmd.Env = []string{"PATH=/usr/bin:/bin"}
	cmd.Stdin = bytes.NewReader(decision(id, issued))
	cmd.Stderr = os.Stderr
	sig, err := cmd.Output()
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("jpao1.%s.%d.%s", id, issued, base64.RawURLEncoding.EncodeToString(sig)), nil
}

func (o options) guided() bool { return o.guideDir != "" }
func (o options) prepare(home string) (options, error) {
	if o.receipt != "" || o.authorization != "" {
		return o, fmt.Errorf("use either guided or explicit paths")
	}
	dir, err := sessionDir(home, o.target)
	if err != nil {
		return o, err
	}
	o.guideDir = dir
	o.receipt = filepath.Join(dir, "receipt.json")
	o.authorization = filepath.Join(dir, "approval.json")
	return o, nil
}
