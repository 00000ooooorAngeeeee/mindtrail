package main

import (
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
)

// backendNotReadyMessage 后端不可达时的响应正文（纯文本，窗口里可直接看到原因）。
const backendNotReadyMessage = "TrailMind 后端未就绪"

// backendProxy 把 Wails AssetServer 收到的请求同源反代到后端 app-image（默认 http://127.0.0.1:17860）。
//
// 为什么需要反代（ui-spec §3-D）：窗口必须加载 http://wails.localhost/，Wails 才会在 HTML 的
// <head> 里注入 /wails/runtime.js（前端 window.runtime 窗口按钮的唯一来源）；同时后端 SPA 入口、
// /api/v1/** 与静态资源都经同一 origin 转发，浏览器侧无 CORS，前端相对路径请求无需改造。
type backendProxy struct {
	proxy *httputil.ReverseProxy
}

// newBackendProxy 构造同源反代 handler，baseURL 形如 http://127.0.0.1:17860（便于单测注入 httptest 地址）。
// baseURL 非法时不 panic：返回一个始终 502 的 handler，壳仍能开窗并展示「后端未就绪」。
func newBackendProxy(baseURL string) http.Handler {
	target, err := url.Parse(strings.TrimSpace(baseURL))
	if err != nil || target.Host == "" || (target.Scheme != "http" && target.Scheme != "https") {
		log.Printf("[wails-shell] 后端地址非法 %q（%v），所有请求将返回 502", baseURL, err)
		return http.HandlerFunc(serveBackendNotReady)
	}

	rp := httputil.NewSingleHostReverseProxy(target)
	// 流式响应立即刷出（如 SSE），避免反代层额外缓冲
	rp.FlushInterval = -1
	inner := rp.Director
	rp.Director = func(req *http.Request) {
		inner(req)
		// Host 改写成后端地址：否则后端收到的 Host 仍是 wails.localhost。
		req.Host = target.Host
		// 丢弃客户端 Accept-Encoding：避免后端直接返回 gzip 压缩的 HTML 字节——Wails 只对
		// text/html 响应做 runtime.js 注入，拿压缩内容去 HTML 解析会破坏页面。
		// 置空后由 ReverseProxy 的 Transport 自行协商 gzip 并透明解压，响应头随之下发干净。
		req.Header.Del("Accept-Encoding")
	}
	// 仅改 HTML 的缓存头：WebView2 会缓存旧 index.html，重建前端后仍会加载旧 hash 资源。
	rp.ModifyResponse = func(resp *http.Response) error {
		if isHTMLContentType(resp.Header.Get("Content-Type")) {
			resp.Header.Set("Cache-Control", "no-cache, no-store, must-revalidate")
		}
		return nil
	}
	// 后端未起好 / 已退出 / 连接被拒：给窗口一个可读的 502，而不是反代默认的空响应。
	rp.ErrorHandler = func(rw http.ResponseWriter, req *http.Request, err error) {
		log.Printf("[wails-shell] 后端请求失败 %s %s: %v", req.Method, req.URL.Path, err)
		serveBackendNotReady(rw, req)
	}
	return &backendProxy{proxy: rp}
}

func (p *backendProxy) ServeHTTP(rw http.ResponseWriter, req *http.Request) {
	// 兜底：单个请求的异常不应带崩整个壳进程（正常路径下反代自身不会 panic）。
	defer func() {
		rec := recover()
		if rec == nil {
			return
		}
		method, path := "", ""
		if req != nil {
			method = req.Method
			if req.URL != nil {
				path = req.URL.Path
			}
		}
		log.Printf("[wails-shell] 反代异常 %s %s: %v", method, path, rec)
	}()
	p.proxy.ServeHTTP(rw, req)
}

// serveBackendNotReady 输出 502 + 纯文本「TrailMind 后端未就绪」。
func serveBackendNotReady(rw http.ResponseWriter, _ *http.Request) {
	http.Error(rw, backendNotReadyMessage, http.StatusBadGateway)
}

// resolveDevUpstream 解析开发直连上游地址（TRAILMIND_DEV_URL）。
// 仅放行 http/https 且主机为本机回环（127.0.0.1 / localhost / ::1），返回规范化 scheme://host；
// 为空、非法或非回环均返回 ""（回退到生产态内嵌后端编排）。
func resolveDevUpstream(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	target, err := url.Parse(trimmed)
	if err != nil || target.Host == "" {
		return ""
	}
	scheme := strings.ToLower(target.Scheme)
	if scheme != "http" && scheme != "https" {
		return ""
	}
	switch strings.ToLower(target.Hostname()) {
	case "127.0.0.1", "localhost", "::1":
		return scheme + "://" + target.Host
	default:
		return ""
	}
}

// isHTMLContentType 判定响应 Content-Type 是否为 HTML（大小写不敏感，含参数时同样命中）。
func isHTMLContentType(contentType string) bool {
	return strings.Contains(strings.ToLower(contentType), "text/html")
}
