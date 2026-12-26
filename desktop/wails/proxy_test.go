package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

const proxyTestTimeout = 5 * time.Second

// newProxyServer 起一个 httptest 反代服务器，返回其地址（测试结束自动关闭）。
func newProxyServer(t *testing.T, backendURL string) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(newBackendProxy(backendURL))
	t.Cleanup(srv.Close)
	return srv
}

// doRequest 发请求并读完整响应体（响应体在测试结束时关闭）。
func doRequest(t *testing.T, req *http.Request) (*http.Response, string) {
	t.Helper()
	client := &http.Client{Timeout: proxyTestTimeout}
	resp, err := client.Do(req)
	if err != nil {
		t.Fatalf("请求 %s %s 失败: %v", req.Method, req.URL.String(), err)
	}
	t.Cleanup(func() { _ = resp.Body.Close() })
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("读取响应体失败: %v", err)
	}
	return resp, string(body)
}

func mustNewRequest(t *testing.T, method, rawURL string, body io.Reader) *http.Request {
	t.Helper()
	req, err := http.NewRequest(method, rawURL, body)
	if err != nil {
		t.Fatalf("构造请求失败: %v", err)
	}
	return req
}

// GET 的路径、原始查询串、Host 重写与 JSON 响应应原样透传。
func TestBackendProxyForwardsGetPathAndQuery(t *testing.T) {
	var gotPath, gotRawQuery, gotHost string
	var gotValues url.Values
	backend := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
		gotPath = req.URL.Path
		gotRawQuery = req.URL.RawQuery
		gotValues = req.URL.Query()
		gotHost = req.Host
		rw.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(rw, `{"ok":true}`)
	}))
	t.Cleanup(backend.Close)
	proxy := newProxyServer(t, backend.URL)

	resp, body := doRequest(t, mustNewRequest(t, http.MethodGet,
		proxy.URL+"/api/v1/workspaces?page=2&q=%E4%B8%AD%E6%96%87", nil))

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("状态码 = %d，期望 200", resp.StatusCode)
	}
	if gotPath != "/api/v1/workspaces" {
		t.Errorf("后端收到路径 = %q，期望 /api/v1/workspaces", gotPath)
	}
	if gotValues.Get("page") != "2" || gotValues.Get("q") != "中文" {
		t.Errorf("查询参数未透传: RawQuery=%q parsed=%v", gotRawQuery, gotValues)
	}
	if !strings.Contains(gotRawQuery, "page=2") {
		t.Errorf("原始查询串未保留 page=2: %q", gotRawQuery)
	}
	if wantHost := strings.TrimPrefix(backend.URL, "http://"); gotHost != wantHost {
		t.Errorf("后端收到 Host = %q，期望 %q（wails.localhost 应被重写）", gotHost, wantHost)
	}
	if body != `{"ok":true}` {
		t.Errorf("响应体 = %q，期望 {\"ok\":true}", body)
	}
}

// POST 请求体、Content-Type 与后端状态码（201）应原样透传。
func TestBackendProxyForwardsPostBody(t *testing.T) {
	var gotMethod, gotPath, gotBody, gotContentType string
	backend := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
		gotMethod = req.Method
		gotPath = req.URL.Path
		gotContentType = req.Header.Get("Content-Type")
		raw, _ := io.ReadAll(req.Body)
		gotBody = string(raw)
		rw.Header().Set("Content-Type", "application/json")
		rw.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(rw, `{"id":7}`)
	}))
	t.Cleanup(backend.Close)
	proxy := newProxyServer(t, backend.URL)

	payload := `{"content":"今天完成了同源反代","type":"note"}`
	req := mustNewRequest(t, http.MethodPost, proxy.URL+"/api/v1/sessions/1/entries", strings.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	resp, body := doRequest(t, req)

	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("状态码 = %d，期望 201", resp.StatusCode)
	}
	if gotMethod != http.MethodPost {
		t.Errorf("后端收到方法 = %q，期望 POST", gotMethod)
	}
	if gotPath != "/api/v1/sessions/1/entries" {
		t.Errorf("后端收到路径 = %q", gotPath)
	}
	if gotBody != payload {
		t.Errorf("后端收到请求体 = %q，期望 %q", gotBody, payload)
	}
	if gotContentType != "application/json" {
		t.Errorf("后端收到 Content-Type = %q，期望 application/json", gotContentType)
	}
	if body != `{"id":7}` {
		t.Errorf("响应体 = %q，期望 {\"id\":7}", body)
	}
}

// text/html 响应必须带 no-store（WebView2 不得缓存旧 index.html），正文不变。
func TestBackendProxyAddsNoStoreToHTML(t *testing.T) {
	const html = `<!doctype html><html><head><title>思迹</title></head><body><div id="root"></div></body></html>`
	for _, contentType := range []string{"text/html; charset=UTF-8", "TEXT/HTML"} {
		t.Run(contentType, func(t *testing.T) {
			backend := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
				rw.Header().Set("Content-Type", contentType)
				rw.Header().Set("Cache-Control", "public, max-age=600")
				_, _ = io.WriteString(rw, html)
			}))
			t.Cleanup(backend.Close)
			proxy := newProxyServer(t, backend.URL)

			resp, body := doRequest(t, mustNewRequest(t, http.MethodGet, proxy.URL+"/", nil))

			if resp.StatusCode != http.StatusOK {
				t.Fatalf("状态码 = %d，期望 200", resp.StatusCode)
			}
			if got := resp.Header.Get("Content-Type"); !strings.Contains(strings.ToLower(got), "text/html") {
				t.Errorf("Content-Type = %q，期望保留 text/html", got)
			}
			if got := resp.Header.Get("Cache-Control"); got != "no-cache, no-store, must-revalidate" {
				t.Errorf("Cache-Control = %q，期望 no-cache, no-store, must-revalidate", got)
			}
			if body != html {
				t.Errorf("HTML 正文被改写: %q", body)
			}
		})
	}
}

// 非 HTML 响应保留后端原始头部（Cache-Control 与自定义头）。
func TestBackendProxyPreservesNonHTMLHeaders(t *testing.T) {
	backend := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
		rw.Header().Set("Content-Type", "application/json")
		rw.Header().Set("Cache-Control", "public, max-age=120")
		rw.Header().Set("X-Backend", "kept")
		_, _ = io.WriteString(rw, `{"data":[]}`)
	}))
	t.Cleanup(backend.Close)
	proxy := newProxyServer(t, backend.URL)

	resp, body := doRequest(t, mustNewRequest(t, http.MethodGet, proxy.URL+"/api/v1/tags", nil))

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("状态码 = %d，期望 200", resp.StatusCode)
	}
	if got := resp.Header.Get("Cache-Control"); got != "public, max-age=120" {
		t.Errorf("非 HTML 的 Cache-Control 被改写 = %q，期望 public, max-age=120", got)
	}
	if got := resp.Header.Get("X-Backend"); got != "kept" {
		t.Errorf("后端自定义头丢失 = %q，期望 kept", got)
	}
	if body != `{"data":[]}` {
		t.Errorf("响应体 = %q", body)
	}
}

// 后端不可达（端口已关闭）→ 502 + 纯文本「TrailMind 后端未就绪」，不 panic。
func TestBackendProxyReturnsBadGatewayWhenBackendDown(t *testing.T) {
	backend := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	// 先起代理（占住自己的端口）再关后端，避免 httptest 复用刚释放的端口导致反代打到自身。
	proxy := newProxyServer(t, backend.URL)
	backend.Close() // 关闭监听：之后连接被拒，模拟后端未就绪/已退出

	resp, body := doRequest(t, mustNewRequest(t, http.MethodGet, proxy.URL+"/api/v1/health", nil))

	if resp.StatusCode != http.StatusBadGateway {
		t.Fatalf("状态码 = %d，期望 502", resp.StatusCode)
	}
	if !strings.Contains(body, backendNotReadyMessage) {
		t.Errorf("响应体 = %q，期望包含 %q", body, backendNotReadyMessage)
	}
	if got := resp.Header.Get("Content-Type"); !strings.Contains(got, "text/plain") {
		t.Errorf("Content-Type = %q，期望纯文本", got)
	}
}

// 任意路径与任意方法都照常转发（不限于 /api/**）。
func TestBackendProxyForwardsArbitraryPathsAndMethods(t *testing.T) {
	backend := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
		rw.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = io.WriteString(rw, req.Method+" "+req.URL.Path+"|"+req.URL.RawQuery)
	}))
	t.Cleanup(backend.Close)
	proxy := newProxyServer(t, backend.URL)

	cases := []struct {
		method    string
		path      string
		wantPath  string
		wantQuery string
	}{
		{http.MethodGet, "/", "/", ""},
		{http.MethodGet, "/assets/index-Cbc4JXdB.js", "/assets/index-Cbc4JXdB.js", ""},
		{http.MethodPut, "/api/v1/workspaces/1", "/api/v1/workspaces/1", ""},
		{http.MethodDelete, "/api/v1/tags/3?force=1", "/api/v1/tags/3", "force=1"},
		{http.MethodPatch, "/some/unknown/deep/path", "/some/unknown/deep/path", ""},
	}
	for _, tc := range cases {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			resp, body := doRequest(t, mustNewRequest(t, tc.method, proxy.URL+tc.path, nil))
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("状态码 = %d，期望 200", resp.StatusCode)
			}
			want := tc.method + " " + tc.wantPath + "|" + tc.wantQuery
			if body != want {
				t.Errorf("后端看到 %q，期望 %q", body, want)
			}
		})
	}
}

// base URL 非法时构造不 panic，所有请求返回 502 + 未就绪文案。
func TestNewBackendProxyInvalidBaseURL(t *testing.T) {
	for _, baseURL := range []string{"", "not-a-url", "://bad url", "ftp://127.0.0.1:1"} {
		t.Run("base="+baseURL, func(t *testing.T) {
			proxy := newProxyServer(t, baseURL)
			resp, body := doRequest(t, mustNewRequest(t, http.MethodGet, proxy.URL+"/api/v1/health", nil))
			if resp.StatusCode != http.StatusBadGateway {
				t.Fatalf("状态码 = %d，期望 502", resp.StatusCode)
			}
			if !strings.Contains(body, backendNotReadyMessage) {
				t.Errorf("响应体 = %q，期望包含 %q", body, backendNotReadyMessage)
			}
		})
	}
}

// resolveDevUpstream 仅放行本机回环 http/https 地址，拒绝外网域名、非 HTTP 协议与非法 URL。
func TestResolveDevUpstream(t *testing.T) {
	cases := []struct {
		raw  string
		want string
	}{
		{"", ""},
		{"   ", ""},
		{"http://127.0.0.1:5173", "http://127.0.0.1:5173"},
		{"http://localhost:5173/", "http://localhost:5173"},
		{"HTTP://LOCALHOST:5173/app", "http://LOCALHOST:5173"},
		{"http://[::1]:5173", "http://[::1]:5173"},
		{"https://127.0.0.1:5173", "https://127.0.0.1:5173"},
		{"https://evil.example:5173", ""},
		{"http://192.168.1.10:5173", ""},
		{"ftp://127.0.0.1:5173", ""},
		{"://bad-url", ""},
	}
	for _, tc := range cases {
		t.Run(tc.raw, func(t *testing.T) {
			if got := resolveDevUpstream(tc.raw); got != tc.want {
				t.Errorf("resolveDevUpstream(%q) = %q，期望 %q", tc.raw, got, tc.want)
			}
		})
	}
}
