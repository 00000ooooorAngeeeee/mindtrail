package com.trailmind.backend.controller;

import com.trailmind.backend.common.ApiResponse;
import com.trailmind.backend.service.AgentService;
import com.trailmind.backend.service.MindmapSproutUtil;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 面向 MCP Server / AI Agent 的原子接口：
 * - GET /agent/context：极简导图大纲 + 最近精华记录
 * - POST /agent/milestone：字数硬校验的原子记账（自动会话 + 可选 HEAD 绑定 + 挂节点 + 刷新摘句）
 * - POST /mindmaps/{id}/nodes/sprout：受控生长 AI 草稿新枝（深度 ≤4、单父 ≤8）
 * - GET /agent/prune：只读修剪报告
 * - GET /agent/setup：本机 MCP 一键接入配置与规则模板
 */
@RestController
@RequestMapping("/api/v1")
public class AgentController {

    private final AgentService service;

    public AgentController(AgentService service) {
        this.service = service;
    }

    @GetMapping("/agent/context")
    public ApiResponse<AgentService.AgentContext> context(
            @RequestParam(required = false) Long workspaceId,
            @RequestParam(required = false) String repoPath,
            @RequestParam(required = false) Long mindmapId,
            @RequestParam(required = false) Integer entryLimit) {
        return ApiResponse.ok(service.getContext(workspaceId, repoPath, mindmapId, entryLimit));
    }

    @PostMapping("/agent/milestone")
    public ApiResponse<AgentService.AgentMilestoneResult> milestone(@RequestBody AgentService.AgentMilestoneRequest req) {
        return ApiResponse.ok(service.logMilestone(req));
    }

    @PostMapping("/mindmaps/{id}/nodes/sprout")
    public ApiResponse<AgentService.SproutNodeResult> sprout(@PathVariable Long id,
                                                             @RequestBody AgentService.SproutNodeRequest req) {
        return ApiResponse.ok(service.sproutNode(id, req));
    }

    @GetMapping("/agent/prune")
    public ApiResponse<MindmapSproutUtil.PruneReport> prune(
            @RequestParam(required = false) Long workspaceId,
            @RequestParam(required = false) String repoPath,
            @RequestParam(required = false) Long mindmapId) {
        return ApiResponse.ok(service.suggestPrune(workspaceId, repoPath, mindmapId));
    }

    @GetMapping("/agent/setup")
    public ApiResponse<AgentService.AgentSetupInfo> setup() {
        return ApiResponse.ok(service.getSetupInfo());
    }
}
