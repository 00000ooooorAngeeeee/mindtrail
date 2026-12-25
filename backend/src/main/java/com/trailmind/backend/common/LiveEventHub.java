package com.trailmind.backend.common;

import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * 轻量 SSE 实时事件总线（零外部依赖）：
 * 当 MCP / Agent 或后端接口写入导图、会话条目或挂接关系后，向已连接的前端浏览器推送变更事件，
 * 避免用户在副屏盯着画布时还要手动刷新，也避免与本地未保存状态发生 409 冲突。
 */
@Component
public class LiveEventHub {

    private final CopyOnWriteArrayList<SseEmitter> emitters = new CopyOnWriteArrayList<>();

    public SseEmitter subscribe() {
        SseEmitter emitter = new SseEmitter(0L);
        emitters.add(emitter);
        emitter.onCompletion(() -> emitters.remove(emitter));
        emitter.onTimeout(() -> {
            emitters.remove(emitter);
            emitter.complete();
        });
        emitter.onError(ex -> emitters.remove(emitter));
        try {
            // 立即推送一条连接确认事件，促使代理/浏览器立刻刷出响应头。
            emitter.send(SseEmitter.event().name("connected").data("ok"));
        } catch (IOException e) {
            emitters.remove(emitter);
        }
        return emitter;
    }

    public void publish(LiveEvent event) {
        if (event == null || emitters.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : List.copyOf(emitters)) {
            try {
                emitter.send(SseEmitter.event().name("change").data(event));
            } catch (Exception e) {
                emitters.remove(emitter);
            }
        }
    }

    public int subscriberCount() {
        return emitters.size();
    }

    /** kind: mindmap | session | links | workspace */
    public record LiveEvent(String kind, Long workspaceId, Long mindmapId, Long sessionId, String updatedAt) {
    }
}
