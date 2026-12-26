// Package orchestrator 实现壳的进程编排（C 档位：内嵌单文件 SQLite，彻底移除便携 MySQL）。
// 按序：清理上次崩溃遗留的后端孤儿进程 → 起 trailmind-backend.exe（注入 TRAILMIND_DB_PATH）→
// 开窗加载 17860 → 关窗后优雅关闭并强杀兜底。
//
// 关键动作经 Deps 注入，便于单测用 stub 进程覆盖启停顺序、端口冲突与超时分支。
package orchestrator

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

// —— 常量 ——
const (
	// DefaultBackendPort 后端 REST 端口。
	DefaultBackendPort = 17860
	// DefaultBindAddress 仅回环绑定（安全边界 N6）。
	DefaultBindAddress = "127.0.0.1"
	// AppDirName %APPDATA% 下的应用目录名。
	AppDirName = "TrailMind"
	// DbFileName 单文件 SQLite 数据库文件名（%APPDATA%\TrailMind\trailmind.db）。
	DbFileName = "trailmind.db"
	// TmpDirName 后端私有临时目录名（%APPDATA%\TrailMind\tmp，隔离系统 %TEMP% 权限异常）。
	TmpDirName = "tmp"
	// BackendLogName 后端启动日志文件（%APPDATA%\TrailMind\backend.log，便于诊断冷启失败）。
	BackendLogName = "backend.log"
	// BackendDirName 后端 app-image 在发布产物中的目录名。
	BackendDirName = "trailmind-backend"
	// BackendExeName 后端可执行文件名。
	BackendExeName = "trailmind-backend.exe"
	// RunStateName 运行态文件名（%APPDATA%\TrailMind\run.json）：记录本次拉起的后端 pid，供下次启动清理孤儿。
	RunStateName = "run.json"
)

// —— 纯函数：路径 ——

// ResolveDbPath SQLite 数据库文件路径 %APPDATA%\TrailMind\trailmind.db。
func ResolveDbPath(appDataRoot string) string {
	return filepath.Join(appDataRoot, AppDirName, DbFileName)
}

// ResolveTmpDir 后端私有临时目录 %APPDATA%\TrailMind\tmp。
func ResolveTmpDir(appDataRoot string) string {
	return filepath.Join(appDataRoot, AppDirName, TmpDirName)
}

// ResolveBackendLogPath 后端启动日志路径 %APPDATA%\TrailMind\backend.log。
func ResolveBackendLogPath(appDataRoot string) string {
	return filepath.Join(appDataRoot, AppDirName, BackendLogName)
}

// ResolveBackendExe 后端 app-image 可执行文件 %APPDIR%\trailmind-backend\trailmind-backend.exe。
func ResolveBackendExe(appDir string) string {
	return filepath.Join(appDir, BackendDirName, BackendExeName)
}

// ResolveRunStatePath 运行态文件路径 %APPDATA%\TrailMind\run.json。
func ResolveRunStatePath(appDataRoot string) string {
	return filepath.Join(appDataRoot, AppDirName, RunStateName)
}

// —— 运行态（孤儿进程清理）——

// RunState 上次运行记录的子进程 pid（0 = 未启动）。
type RunState struct {
	BackendPid int `json:"backendPid"`
}

// ParseRunState 解析运行态 JSON；空内容、非法 JSON 或 pid 为 0 返回零值 + false（不阻断启动）。
func ParseRunState(data string) (RunState, bool) {
	if strings.TrimSpace(data) == "" {
		return RunState{}, false
	}
	var st RunState
	if err := json.Unmarshal([]byte(data), &st); err != nil {
		return RunState{}, false
	}
	if st.BackendPid == 0 {
		return RunState{}, false
	}
	return st, true
}

// MarshalRunState 序列化运行态（写入 pidfile 用）。
func MarshalRunState(st RunState) string {
	b, err := json.Marshal(st)
	if err != nil {
		return "{}"
	}
	return string(b)
}

// CleanupStale 清理上次运行遗留的后端进程（壳被强杀/崩溃时 Run() 的正常收尾不会执行）。
// 安全要点：run.json 里的 pid 可能被系统复用，清理前核对映像名确为 trailmind-backend.exe，防止误杀无关进程。
func (s *Shell) CleanupStale(appDataRoot string) {
	path := ResolveRunStatePath(appDataRoot)
	if !s.d.Exists(path) {
		return
	}
	data, err := s.d.ReadFile(path)
	if err != nil {
		return
	}
	st, ok := ParseRunState(data)
	if !ok {
		_ = s.d.RemoveFile(path)
		return
	}
	if s.processMatches(st.BackendPid, BackendExeName) {
		s.StopBackend(st.BackendPid)
	}
	_ = s.d.RemoveFile(path)
}

// processMatches 判断 pid 是否仍是期望的进程。Deps.ProcessName 未注入时保持旧行为（按 pid 清理）。
func (s *Shell) processMatches(pid int, want string) bool {
	if pid == 0 {
		return false
	}
	if s.d.ProcessName == nil {
		return true
	}
	got := strings.TrimSpace(s.d.ProcessName(pid))
	return got != "" && strings.EqualFold(filepath.Base(got), want)
}

func (s *Shell) writeRunState(appDataRoot string, st RunState) {
	p := ResolveRunStatePath(appDataRoot)
	if err := s.d.MkdirAll(filepath.Dir(p)); err != nil {
		return
	}
	_ = s.d.WriteFile(p, MarshalRunState(st))
}

func (s *Shell) clearRunState(appDataRoot string) {
	_ = s.d.RemoveFile(ResolveRunStatePath(appDataRoot))
}

// —— 纯函数：环境与决策 ——

// MergeEnv 合并环境变量：按键名大小写不敏感覆盖同名项，避免 Windows 上出现重复 TEMP/TMP 键。
func MergeEnv(base, overrides []string) []string {
	out := make([]string, 0, len(base)+len(overrides))
	idx := make(map[string]int, len(base)+len(overrides))
	put := func(kv string) {
		k, _, ok := strings.Cut(kv, "=")
		if !ok || k == "" {
			return
		}
		lk := strings.ToLower(k)
		if i, exists := idx[lk]; exists {
			out[i] = kv
			return
		}
		idx[lk] = len(out)
		out = append(out, kv)
	}
	for _, kv := range base {
		put(kv)
	}
	for _, kv := range overrides {
		put(kv)
	}
	return out
}

// BuildBackendEnv 注入单文件 SQLite 路径、私有临时目录与应用安装根目录环境变量。
func BuildBackendEnv(appDataRoot, appDir string) []string {
	tmpDir := ResolveTmpDir(appDataRoot)
	env := []string{
		"TRAILMIND_DB_PATH=" + ResolveDbPath(appDataRoot),
		"TEMP=" + tmpDir,
		"TMP=" + tmpDir,
	}
	if strings.TrimSpace(appDir) != "" {
		env = append(env, "TRAILMIND_APP_DIR="+appDir)
	}
	return env
}

func envValue(env []string, key string) string {
	want := strings.ToLower(key)
	for _, kv := range env {
		k, v, ok := strings.Cut(kv, "=")
		if ok && strings.ToLower(k) == want {
			return v
		}
	}
	return ""
}

// PortDecision 端口占用决策结果。
type PortDecision struct {
	Action string // start | error
	Reason string
}

// DecidePort 端口被占则报错（不静默换端口，避免多实例）。
func DecidePort(portInUse bool, port int) PortDecision {
	if portInUse {
		return PortDecision{"error", fmt.Sprintf("端口 %d 被占用，请先关闭占用程序", port)}
	}
	return PortDecision{"start", ""}
}

// —— 依赖注入（关键动作可注入 stub，便于单测）——
type Deps struct {
	Exists       func(path string) bool
	MkdirAll     func(path string) error
	ReadFile     func(path string) (string, error)
	WriteFile    func(path string, data string) error
	RemoveFile   func(path string) error
	Start        func(name string, env []string, args ...string) (int, error)
	Kill         func(pid int)
	TcpProbe     func(port int) bool
	HttpHealth   func(url string) bool
	PostShutdown func(url string)
	ProcessName  func(pid int) string
	Sleep        func(time.Duration)
}

// DefaultDeps 返回真实实现。
func DefaultDeps() Deps {
	return Deps{
		Exists: func(p string) bool {
			_, err := os.Stat(p)
			return err == nil
		},
		MkdirAll: func(path string) error {
			return os.MkdirAll(path, 0755)
		},
		ReadFile: func(path string) (string, error) {
			b, err := os.ReadFile(path)
			return string(b), err
		},
		WriteFile: func(path, data string) error {
			return os.WriteFile(path, []byte(data), 0644)
		},
		RemoveFile: func(path string) error {
			err := os.Remove(path)
			if os.IsNotExist(err) {
				return nil
			}
			return err
		},
		Start: func(name string, env []string, args ...string) (int, error) {
			cmd := exec.Command(name, args...)
			cmd.Dir = filepath.Dir(name)
			cmd.Env = MergeEnv(os.Environ(), env)
			cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}

			// GUI 父进程（-H windowsgui）的 std 句柄为 NULL，jpackage 启动器继承管道/NULL 易引发 JVM 启动异常。
			// 改用真实 OS 文件句柄：stdin 指向 NUL，stdout/stderr 写入 %APPDATA%\TrailMind\backend.log 便于诊断。
			var toClose []*os.File
			if nul, err := os.Open(os.DevNull); err == nil {
				cmd.Stdin = nul
				toClose = append(toClose, nul)
			}
			var logFile *os.File
			if dbPath := envValue(env, "TRAILMIND_DB_PATH"); dbPath != "" {
				logPath := filepath.Join(filepath.Dir(dbPath), BackendLogName)
				_ = os.MkdirAll(filepath.Dir(logPath), 0755)
				if f, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0644); err == nil {
					logFile = f
				}
			}
			if logFile == nil {
				if f, err := os.OpenFile(os.DevNull, os.O_WRONLY, 0); err == nil {
					logFile = f
				}
			}
			if logFile != nil {
				cmd.Stdout = logFile
				cmd.Stderr = logFile
				toClose = append(toClose, logFile)
			}

			err := cmd.Start()
			for _, f := range toClose {
				_ = f.Close()
			}
			if err != nil {
				return 0, err
			}
			return cmd.Process.Pid, nil
		},
		Kill: func(pid int) {
			cmd := exec.Command("taskkill", "/PID", fmt.Sprint(pid), "/T", "/F")
			cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
			_ = cmd.Run()
		},
		TcpProbe: func(port int) bool {
			conn, err := net.DialTimeout("tcp", fmt.Sprintf("%s:%d", DefaultBindAddress, port), 500*time.Millisecond)
			if err != nil {
				return false
			}
			_ = conn.Close()
			return true
		},
		HttpHealth: func(url string) bool {
			client := http.Client{Timeout: time.Second}
			resp, err := client.Get(url)
			if err != nil {
				return false
			}
			_ = resp.Body.Close()
			return resp.StatusCode == 200
		},
		PostShutdown: func(url string) {
			_, _ = http.Post(url, "application/json", nil)
		},
		ProcessName: func(pid int) string {
			cmd := exec.Command("tasklist", "/FI", fmt.Sprintf("PID eq %d", pid), "/NH", "/FO", "CSV")
			cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
			out, err := cmd.Output()
			if err != nil {
				return ""
			}
			line := strings.TrimSpace(string(out))
			if !strings.HasPrefix(line, "\"") {
				return ""
			}
			rest := strings.TrimPrefix(line, "\"")
			name, _, found := strings.Cut(rest, "\"")
			if !found {
				return ""
			}
			return name
		},
		Sleep: time.Sleep,
	}
}

// —— 编排 ——

type Shell struct {
	d                   Deps
	BackendReadyTimeout time.Duration // 默认 60s
	PollInterval        time.Duration // 默认 500ms
}

func New(d Deps) *Shell {
	return &Shell{
		d:                   d,
		BackendReadyTimeout: 60 * time.Second,
		PollInterval:        500 * time.Millisecond,
	}
}

func (s *Shell) waitFor(check func() bool, timeout, interval time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if check() {
			return true
		}
		s.d.Sleep(interval)
	}
	return false
}

// StartBackend 拉起 trailmind-backend.exe（注入 SQLite/私有 tmp/appDir）→ 健康等待（≤60s）。
func (s *Shell) StartBackend(appDataRoot, appDir string) (int, error) {
	exe := ResolveBackendExe(appDir)
	if dec := DecidePort(s.d.TcpProbe(DefaultBackendPort), DefaultBackendPort); dec.Action == "error" {
		return 0, fmt.Errorf("%s", dec.Reason)
	}
	tmpDir := ResolveTmpDir(appDataRoot)
	_ = s.d.MkdirAll(tmpDir)
	tomcatDir := filepath.Join(tmpDir, "tomcat")
	_ = s.d.MkdirAll(tomcatDir)
	pid, err := s.d.Start(exe, BuildBackendEnv(appDataRoot, appDir), "--server.tomcat.basedir="+tomcatDir)
	if err != nil {
		return 0, err
	}
	healthURL := fmt.Sprintf("http://%s:%d/api/v1/health", DefaultBindAddress, DefaultBackendPort)
	if !s.waitFor(func() bool { return s.d.HttpHealth(healthURL) }, s.BackendReadyTimeout, s.PollInterval) {
		return pid, fmt.Errorf("后端启动超时")
	}
	return pid, nil
}

// StopBackend 优雅关闭（POST /api/v1/shutdown）→ 等待 → 强杀兜底。
func (s *Shell) StopBackend(pid int) {
	s.d.PostShutdown(fmt.Sprintf("http://%s:%d/api/v1/shutdown", DefaultBindAddress, DefaultBackendPort))
	s.d.Sleep(2 * time.Second)
	s.d.Kill(pid)
}

// Run 完整启停编排：清理遗留孤儿 → 起 backend → 开窗（阻塞至关闭）→ 停 backend → 删除运行态文件。
func (s *Shell) Run(appDataRoot, appDir string, openWindow func() error) error {
	s.CleanupStale(appDataRoot)

	backendPid, err := s.StartBackend(appDataRoot, appDir)
	if err != nil {
		if backendPid != 0 {
			s.StopBackend(backendPid)
		}
		return err
	}
	s.writeRunState(appDataRoot, RunState{BackendPid: backendPid})

	winErr := openWindow()
	s.StopBackend(backendPid)
	s.clearRunState(appDataRoot)
	return winErr
}
