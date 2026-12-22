package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"path/filepath"
	"strconv"
	"strings"
)

const (
	envDataDir      = "FW_APP_DATA_DIR"
	envSessionToken = "FW_APP_SESSION_TOKEN"
	envPort         = "FW_APP_PORT"
	minUsablePort   = 1024
	maxUsablePort   = 65535
)

type runtimeConfig struct {
	DataDir string
	Token   string
	Port    int
}

func parseRuntimeConfig(args []string, lookupEnv func(string) (string, bool)) (runtimeConfig, error) {
	fs := flag.NewFlagSet("hypercortex-backend", flag.ContinueOnError)
	fs.SetOutput(io.Discard)

	var flagDataDir string
	var flagToken string
	var flagPort string

	fs.StringVar(&flagDataDir, "data-dir", "", "isolated data directory path")
	fs.StringVar(&flagToken, "token", "", "session token for local websocket auth")
	fs.StringVar(&flagPort, "port", "", "loopback port (0 for ephemeral, or 1024-65535)")

	if err := fs.Parse(args); err != nil {
		return runtimeConfig{}, fmt.Errorf("invalid cli arguments: %w", err)
	}
	if fs.NArg() > 0 {
		return runtimeConfig{}, fmt.Errorf("unexpected positional arguments: %v", fs.Args())
	}

	visited := map[string]bool{}
	fs.Visit(func(f *flag.Flag) {
		visited[f.Name] = true
	})

	rawDataDir := resolveStringConfig(visited["data-dir"], flagDataDir, envDataDir, lookupEnv)
	if rawDataDir == "" {
		return runtimeConfig{}, errors.New("hypercortex-backend missing data dir (-data-dir or FW_APP_DATA_DIR)")
	}
	absDataDir, err := filepath.Abs(rawDataDir)
	if err != nil {
		return runtimeConfig{}, fmt.Errorf("resolve data dir failed: %w", err)
	}

	rawToken := resolveStringConfig(visited["token"], flagToken, envSessionToken, lookupEnv)
	if rawToken == "" {
		return runtimeConfig{}, errors.New("hypercortex-backend missing session token (-token or FW_APP_SESSION_TOKEN)")
	}

	port, err := resolvePortConfig(visited["port"], flagPort, lookupEnv)
	if err != nil {
		return runtimeConfig{}, err
	}

	return runtimeConfig{
		DataDir: absDataDir,
		Token:   rawToken,
		Port:    port,
	}, nil
}

func resolveStringConfig(hasFlag bool, flagVal string, envKey string, lookupEnv func(string) (string, bool)) string {
	if hasFlag {
		return strings.TrimSpace(flagVal)
	}
	if v, ok := lookupEnv(envKey); ok {
		return strings.TrimSpace(v)
	}
	return ""
}

func resolvePortConfig(hasFlag bool, flagVal string, lookupEnv func(string) (string, bool)) (int, error) {
	if hasFlag {
		return parsePortSpec(flagVal, "-port")
	}
	if v, ok := lookupEnv(envPort); ok && strings.TrimSpace(v) != "" {
		return parsePortSpec(v, envPort)
	}
	return 0, nil
}

func parsePortSpec(raw string, source string) (int, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0, fmt.Errorf("%s cannot be empty", source)
	}
	port, err := strconv.Atoi(trimmed)
	if err != nil {
		return 0, fmt.Errorf("invalid %s %q: must be an integer", source, raw)
	}
	if port != 0 && (port < minUsablePort || port > maxUsablePort) {
		return 0, fmt.Errorf("invalid %s %d: must be 0 or %d-%d", source, port, minUsablePort, maxUsablePort)
	}
	return port, nil
}
