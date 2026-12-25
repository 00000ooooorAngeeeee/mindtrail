package com.trailmind.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.trailmind.backend.common.BadRequestException;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MindmapSproutUtilTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Test
    void sprout_creates_draft_ai_node_and_places_right_without_overlap() throws Exception {
        String base = MindmapContentUtil.defaultContentJson();

        MindmapSproutUtil.SproutResult first = MindmapSproutUtil.sproutNode(
                base, "n1", "自动记录", "MCP 自动沉淀过程", List.of("MCP", "核心", "MCP"));
        assertEquals("n2", first.nodeId());
        assertEquals(2, first.depth());
        assertEquals(1, first.siblingCount());

        JsonNode tree1 = MAPPER.readTree(first.contentJson());
        JsonNode n2 = tree1.path("nodes").path("n2");
        assertTrue(n2.path("draft").asBoolean());
        assertEquals("ai", n2.path("source").asText());
        assertEquals(260, n2.path("layout").path("x").asInt());
        assertEquals(0, n2.path("layout").path("y").asInt());
        assertEquals(2, n2.path("tags").size());

        MindmapSproutUtil.SproutResult second = MindmapSproutUtil.sproutNode(
                first.contentJson(), "n1", "实时同步", "", List.of());
        JsonNode tree2 = MAPPER.readTree(second.contentJson());
        JsonNode n3 = tree2.path("nodes").path("n3");
        assertEquals(260, n3.path("layout").path("x").asInt());
        assertEquals(MindmapSproutUtil.ROW_GAP, n3.path("layout").path("y").asInt());
        assertEquals(1, n3.path("order").asInt());
    }

    @Test
    void sprout_allows_depth_4_and_rejects_depth_5() {
        String json = MindmapContentUtil.defaultContentJson(); // n1: depth 1
        MindmapSproutUtil.SproutResult d2 = MindmapSproutUtil.sproutNode(json, "n1", "L2", "", List.of());
        MindmapSproutUtil.SproutResult d3 = MindmapSproutUtil.sproutNode(d2.contentJson(), d2.nodeId(), "L3", "", List.of());
        MindmapSproutUtil.SproutResult d4 = MindmapSproutUtil.sproutNode(d3.contentJson(), d3.nodeId(), "L4", "", List.of());
        assertEquals(4, d4.depth());

        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> MindmapSproutUtil.sproutNode(d4.contentJson(), d4.nodeId(), "L5", "", List.of()));
        assertTrue(ex.getMessage().contains("4层"));
    }

    @Test
    void sprout_allows_8_children_and_rejects_9th() {
        String json = MindmapContentUtil.defaultContentJson();
        for (int i = 1; i <= 8; i++) {
            MindmapSproutUtil.SproutResult r = MindmapSproutUtil.sproutNode(json, "n1", "模块" + i, "", List.of());
            json = r.contentJson();
            assertEquals(i, r.siblingCount());
        }
        String finalJson = json;
        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> MindmapSproutUtil.sproutNode(finalJson, "n1", "模块9", "", List.of()));
        assertTrue(ex.getMessage().contains("8个子节点"));
    }

    @Test
    void sprout_validates_title_and_note_lengths() {
        String base = MindmapContentUtil.defaultContentJson();
        assertThrows(BadRequestException.class,
                () -> MindmapSproutUtil.sproutNode(base, "n1", "   ", "", List.of()));
        assertThrows(BadRequestException.class,
                () -> MindmapSproutUtil.sproutNode(base, "n1", "a".repeat(41), "", List.of()));
        assertThrows(BadRequestException.class,
                () -> MindmapSproutUtil.sproutNode(base, "n1", "短标题", "b".repeat(121), List.of()));
    }

    @Test
    void updateNodeNote_and_outline_and_prune_report() throws Exception {
        String json = MindmapContentUtil.defaultContentJson();
        String seedId = null;
        for (int i = 1; i <= 6; i++) {
            MindmapSproutUtil.SproutResult r = MindmapSproutUtil.sproutNode(json, "n1", "子" + i, "摘句" + i, List.of());
            json = r.contentJson();
            if (i == 1) {
                seedId = r.nodeId();
            }
        }
        String updated = MindmapSproutUtil.updateNodeNote(json, seedId, "刷新后摘句");
        assertEquals("刷新后摘句", MAPPER.readTree(updated).path("nodes").path(seedId).path("note").asText());

        List<MindmapSproutUtil.OutlineNode> outline = MindmapSproutUtil.buildOutline(updated, Map.of(seedId, List.of(10L)));
        assertEquals(7, outline.size());
        assertEquals(1, outline.get(0).depth());
        assertFalse(outline.get(0).draft());
        assertEquals(1, outline.get(1).linkCount());
        assertTrue(outline.get(1).draft());

        MindmapSproutUtil.PruneReport report = MindmapSproutUtil.suggestPrune(updated, Map.of(seedId, List.of(10L)));
        assertEquals(7, report.totalNodes());
        assertEquals(6, report.draftCount());
        assertEquals(1, report.crowdedParents().size());
        assertEquals(5, report.emptyDrafts().size());
    }
}
