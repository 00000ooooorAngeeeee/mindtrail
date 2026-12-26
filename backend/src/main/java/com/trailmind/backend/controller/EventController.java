package com.trailmind.backend.controller;

import com.trailmind.backend.common.LiveEventHub;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 实时变更推送端点（SSE）：前端订阅后在 Agent 通过 MCP 写记录或长新枝时自动无感热刷新。
 * 放行本机 Wails 桌面壳源（绕过缓冲式 AssetServer 直连本机回环流式 SSE），拒绝外部恶意 Origin。
 */
@RestController
@RequestMapping("/api/v1")
public class EventController {

    private final LiveEventHub hub;

    public EventController(LiveEventHub hub) {
        this.hub = hub;
    }

    @CrossOrigin(origins = {
            "http://wails.localhost",
            "https://wails.localhost",
            "http://localhost:5173",
            "http://127.0.0.1:5173"
    })
    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events() {
        return hub.subscribe();
    }
}
