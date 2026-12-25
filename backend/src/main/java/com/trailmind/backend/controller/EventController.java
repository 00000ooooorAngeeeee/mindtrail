package com.trailmind.backend.controller;

import com.trailmind.backend.common.LiveEventHub;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 实时变更推送端点（SSE）：前端订阅后在 Agent 通过 MCP 写记录或长新枝时自动无感热刷新。
 */
@RestController
@RequestMapping("/api/v1")
public class EventController {

    private final LiveEventHub hub;

    public EventController(LiveEventHub hub) {
        this.hub = hub;
    }

    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events() {
        return hub.subscribe();
    }
}
