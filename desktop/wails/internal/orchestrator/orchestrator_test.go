package orchestrator

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type stubEnv struct {
	calls     []string
	lastEnv   []string
	lastArgs  []string
	backendUp bool
	files     map[string]string
	procNames map[int]string
}

func (s *stubEnv) deps() Deps {
	if s.files == nil {
		s.files = map[string]string{}
	}
	return Deps{
		Exists: func(p string) bool {
			if filepath.Base(p) == RunStateName {
				_, ok := s.files[p]
				return ok
			}
			return false
		},
		MkdirAll: func(p string) error {
			s.calls = append(s.calls, "mkdir:"+filepath.Base(p))
			return nil
		},
		ReadFile: func(p string) (string, error) {
			v, ok := s.files[p]
			if !ok {
				return "", os.ErrNotExist
			}
			return v, nil
		},
		WriteFile: func(p, data string) error {
			s.files[p] = data
			s.calls = append(s.calls, "write:"+filepath.Base(p))
			return nil
		},
		RemoveFile: func(p string) error {
			delete(s.files, p)
			s.calls = append(s.calls, "unlink:"+filepath.Base(p))
			return nil
		},
		Start: func(name string, env []string, args ...string) (int, error) {
			s.lastEnv = env
			s.lastArgs = args
			s.calls = append(s.calls, "start:"+filepath.Base(name))
			s.backendUp = true
			return 4242, nil
		},
		Kill: func(pid int) {
			s.calls = append(s.calls, "kill")
		},
		TcpProbe: func(port int) bool {
			if port == DefaultBackendPort {
				return s.backendUp
			}
			return false
		},
		HttpHealth:   func(url string) bool { return true },
		PostShutdown: func(url string) { s.calls = append(s.calls, "shutdown:"+url) },
		ProcessName:  func(pid int) string { return s.procNames[pid] },
		Sleep:        func(time.Duration) {},
	}
}

func fastShell(d Deps) *Shell {
	s := New(d)
	s.BackendReadyTimeout = 20 * time.Millisecond
	s.PollInterval = time.Millisecond
	return s
}

func TestResolvePaths(t *testing.T) {
	if got := ResolveDbPath("C:\\Users\\x\\AppData\\Roaming"); got != filepath.Join("C:\\Users\\x\\AppData\\Roaming", "TrailMind", "trailmind.db") {
		t.Fatalf("ResolveDbPath = %q", got)
	}
	if got := ResolveBackendExe("D:\\app"); got != filepath.Join("D:\\app", "trailmind-backend", "trailmind-backend.exe") {
		t.Fatalf("ResolveBackendExe = %q", got)
	}
	if got := ResolveRunStatePath("C:\\appdata"); got != filepath.Join("C:\\appdata", "TrailMind", "run.json") {
		t.Fatalf("ResolveRunStatePath = %q", got)
	}
	if got := ResolveTmpDir("C:\\appdata"); got != filepath.Join("C:\\appdata", "TrailMind", "tmp") {
		t.Fatalf("ResolveTmpDir = %q", got)
	}
	if got := ResolveBackendLogPath("C:\\appdata"); got != filepath.Join("C:\\appdata", "TrailMind", "backend.log") {
		t.Fatalf("ResolveBackendLogPath = %q", got)
	}
}

func TestMergeEnvCaseInsensitive(t *testing.T) {
	got := MergeEnv([]string{"PATH=C:\\bin", "Temp=E:\\old", "KEEP=1"}, []string{"TEMP=C:\\new", "TRAILMIND_APP_DIR=D:\\app"})
	want := []string{"PATH=C:\\bin", "TEMP=C:\\new", "KEEP=1", "TRAILMIND_APP_DIR=D:\\app"}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("MergeEnv = %v, want %v", got, want)
	}
}

func TestBuildBackendEnv(t *testing.T) {
	env := BuildBackendEnv("C:\\appdata", "D:\\app")
	wantDB := "TRAILMIND_DB_PATH=" + filepath.Join("C:\\appdata", "TrailMind", "trailmind.db")
	wantTmp := filepath.Join("C:\\appdata", "TrailMind", "tmp")
	want := []string{wantDB, "TEMP=" + wantTmp, "TMP=" + wantTmp, "TRAILMIND_APP_DIR=D:\\app"}
	if strings.Join(env, "|") != strings.Join(want, "|") {
		t.Fatalf("BuildBackendEnv = %v, want %v", env, want)
	}
	envNoDir := BuildBackendEnv("C:\\appdata", "")
	wantNoDir := []string{wantDB, "TEMP=" + wantTmp, "TMP=" + wantTmp}
	if strings.Join(envNoDir, "|") != strings.Join(wantNoDir, "|") {
		t.Fatalf("BuildBackendEnv(empty appDir) = %v, want %v", envNoDir, wantNoDir)
	}
}

func TestDecidePort(t *testing.T) {
	if DecidePort(false, DefaultBackendPort).Action != "start" {
		t.Fatal("DecidePort(false) 应为 start")
	}
	if d := DecidePort(true, DefaultBackendPort); d.Action != "error" || !strings.Contains(d.Reason, "17860") {
		t.Fatalf("DecidePort(true) = %+v", d)
	}
}

func TestStartBackend(t *testing.T) {
	st := &stubEnv{}
	pid, err := fastShell(st.deps()).StartBackend("C:\\appdata", "D:\\app")
	if err != nil || pid != 4242 {
		t.Fatalf("StartBackend = (%d, %v)", pid, err)
	}
	if !strings.Contains(strings.Join(st.calls, " "), "start:trailmind-backend.exe") {
		t.Fatalf("缺 backend 启动：%q", st.calls)
	}
	if envValue(st.lastEnv, "TRAILMIND_DB_PATH") == "" || envValue(st.lastEnv, "TEMP") == "" || envValue(st.lastEnv, "TMP") == "" || envValue(st.lastEnv, "TRAILMIND_APP_DIR") != "D:\\app" {
		t.Fatalf("未注入 SQLite/TEMP/TMP/AppDir 环境变量：%v", st.lastEnv)
	}
	if !strings.Contains(strings.Join(st.calls, " "), "mkdir:tmp") || !strings.Contains(strings.Join(st.calls, " "), "mkdir:tomcat") {
		t.Fatalf("启动前未创建私有 tmp/tomcat 目录：%q", st.calls)
	}
	wantTomcatArg := "--server.tomcat.basedir=" + filepath.Join("C:\\appdata", "TrailMind", "tmp", "tomcat")
	if len(st.lastArgs) != 1 || st.lastArgs[0] != wantTomcatArg {
		t.Fatalf("未传入 tomcat basedir 参数：%v, want [%q]", st.lastArgs, wantTomcatArg)
	}
}

func TestStartBackendPortOccupied(t *testing.T) {
	st := &stubEnv{backendUp: true}
	if _, err := fastShell(st.deps()).StartBackend("r", "a"); err == nil || !strings.Contains(err.Error(), "17860") {
		t.Fatalf("端口占用应报错：%v", err)
	}
	if len(st.calls) != 0 {
		t.Fatalf("端口占用不应有任何动作：%q", st.calls)
	}
}

func TestStartBackendTimeout(t *testing.T) {
	st := &stubEnv{}
	d := st.deps()
	d.HttpHealth = func(url string) bool { return false }
	pid, err := fastShell(d).StartBackend("r", "a")
	if err == nil || !strings.Contains(err.Error(), "超时") || pid != 4242 {
		t.Fatalf("应超时并返回 pid：(%d, %v)", pid, err)
	}
}

func TestRunOrderingAndRunStateCleanup(t *testing.T) {
	st := &stubEnv{}
	if err := fastShell(st.deps()).Run("C:\\appdata", "D:\\app", func() error {
		st.calls = append(st.calls, "window")
		return nil
	}); err != nil {
		t.Fatalf("Run = %v", err)
	}
	seq := strings.Join(st.calls, " ")
	startIdx := strings.Index(seq, "start:trailmind-backend.exe")
	writeIdx := strings.Index(seq, "write:"+RunStateName)
	winIdx := strings.Index(seq, "window")
	stopIdx := strings.Index(seq, "shutdown:http://127.0.0.1:17860/api/v1/shutdown")
	unlinkIdx := strings.Index(seq, "unlink:"+RunStateName)
	if !(0 <= startIdx && startIdx < writeIdx && writeIdx < winIdx && winIdx < stopIdx && stopIdx < unlinkIdx) {
		t.Fatalf("启停顺序错误：%q", seq)
	}
	if _, ok := st.files[ResolveRunStatePath("C:\\appdata")]; ok {
		t.Fatal("正常收尾后运行态文件应被删除")
	}
}

func TestRunTimeoutStopsSpawnedBackend(t *testing.T) {
	st := &stubEnv{}
	d := st.deps()
	d.HttpHealth = func(url string) bool { return false }
	if err := fastShell(d).Run("C:\\appdata", "D:\\app", func() error { return nil }); err == nil {
		t.Fatal("Run 应返回超时错误")
	}
	seq := strings.Join(st.calls, " ")
	if !strings.Contains(seq, "shutdown:") || !strings.Contains(seq, "kill") {
		t.Fatalf("启动超时后应清理已拉起的后端进程：%q", seq)
	}
}

func TestRunStateRoundTrip(t *testing.T) {
	in := RunState{BackendPid: 22}
	got, ok := ParseRunState(MarshalRunState(in))
	if !ok || got != in {
		t.Fatalf("ParseRunState = %+v, ok=%v", got, ok)
	}
	for _, bad := range []string{"", "{ 非法", `{"backendPid":0}`} {
		if _, ok := ParseRunState(bad); ok {
			t.Fatalf("应拒绝无效运行态：%q", bad)
		}
	}
}

func TestCleanupStaleNoFile(t *testing.T) {
	st := &stubEnv{}
	fastShell(st.deps()).CleanupStale("C:\\appdata")
	if len(st.calls) != 0 {
		t.Fatalf("无运行态文件不应有任何动作：%q", st.calls)
	}
}

func TestCleanupStaleStopsRecordedBackend(t *testing.T) {
	st := &stubEnv{files: map[string]string{}, procNames: map[int]string{222: "trailmind-backend.exe"}}
	p := ResolveRunStatePath("C:\\appdata")
	st.files[p] = MarshalRunState(RunState{BackendPid: 222})
	fastShell(st.deps()).CleanupStale("C:\\appdata")

	seq := strings.Join(st.calls, " ")
	if !strings.Contains(seq, "shutdown:http://127.0.0.1:17860/api/v1/shutdown") || !strings.Contains(seq, "unlink:"+RunStateName) {
		t.Fatalf("清理遗留后端或删运行态文件缺失：%q", seq)
	}
	if _, ok := st.files[p]; ok {
		t.Fatal("运行态文件应已删除")
	}
}

func TestCleanupStaleSkipsReusedOrDeadPids(t *testing.T) {
	for _, names := range []map[int]string{{222: "chrome.exe"}, {}} {
		st := &stubEnv{files: map[string]string{}, procNames: names}
		p := ResolveRunStatePath("C:\\appdata")
		st.files[p] = MarshalRunState(RunState{BackendPid: 222})
		fastShell(st.deps()).CleanupStale("C:\\appdata")
		seq := strings.Join(st.calls, " ")
		if strings.Contains(seq, "shutdown:") || strings.Contains(seq, "kill") {
			t.Fatalf("非目标/已退出 pid 不应停进程：%q", seq)
		}
		if !strings.Contains(seq, "unlink:"+RunStateName) {
			t.Fatalf("运行态文件仍应删除：%q", seq)
		}
	}
}
