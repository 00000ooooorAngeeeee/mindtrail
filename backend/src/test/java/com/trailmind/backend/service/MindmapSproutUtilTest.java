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
    void sprout_allows_depth_5_and_rejects_depth_6() {
        String json = MindmapContentUtil.defaultContentJson(); // n1: depth 1
        MindmapSproutUtil.SproutResult d2 = MindmapSproutUtil.sproutNode(json, "n1", "L2", "", List.of());
        MindmapSproutUtil.SproutResult d3 = MindmapSproutUtil.sproutNode(d2.contentJson(), d2.nodeId(), "L3", "", List.of());
        MindmapSproutUtil.SproutResult d4 = MindmapSproutUtil.sproutNode(d3.contentJson(), d3.nodeId(), "L4", "", List.of());
        MindmapSproutUtil.SproutResult d5 = MindmapSproutUtil.sproutNode(d4.contentJson(), d4.nodeId(), "L5", "", List.of());
        assertEquals(5, d5.depth());

        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> MindmapSproutUtil.sproutNode(d5.contentJson(), d5.nodeId(), "L6", "", List.of()));
        assertTrue(ex.getMessage().contains("5层"));
    }

    @Test
    void sprout_allows_12_children_and_rejects_13th() {
        String json = MindmapContentUtil.defaultContentJson();
        for (int i = 1; i <= 12; i++) {
            MindmapSproutUtil.SproutResult r = MindmapSproutUtil.sproutNode(json, "n1", "模块" + i, "", List.of());
            json = r.contentJson();
            assertEquals(i, r.siblingCount());
        }
        String finalJson = json;
        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> MindmapSproutUtil.sproutNode(finalJson, "n1", "模块13", "", List.of()));
        assertTrue(ex.getMessage().contains("12个子节点"));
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
    void sprout_with_commit_and_updateNodeCommit() throws Exception {
        String base = MindmapContentUtil.defaultContentJson();
        MindmapSproutUtil.SproutResult r = MindmapSproutUtil.sproutNode(
                base, "n1", "托盘常驻", "右键菜单与隐藏", List.of(),
                new MindmapSproutUtil.NodeCommit("feat(desktop): 新增Windows系统托盘", "2026-12-26T14:49:00"));
        JsonNode c = MAPPER.readTree(r.contentJson()).path("nodes").path(r.nodeId()).path("commit");
        assertEquals("feat(desktop): 新增Windows系统托盘", c.path("message").asText());
        assertEquals("2026-12-26T14:49:00", c.path("time").asText());

        List<MindmapSproutUtil.OutlineNode> outline = MindmapSproutUtil.buildOutline(r.contentJson(), Map.of());
        assertFalse(outline.get(0).committed());
        assertTrue(outline.get(1).committed());

        String cleared = MindmapSproutUtil.updateNodeCommit(r.contentJson(), r.nodeId(), null);
        assertFalse(MAPPER.readTree(cleared).path("nodes").path(r.nodeId()).has("commit"));
    }

    @Test
    void updateNodeNote_and_outline_and_prune_report() throws Exception {
        String json = MindmapContentUtil.defaultContentJson();
        String seedId = null;
        for (int i = 1; i <= 10; i++) {
            MindmapSproutUtil.SproutResult r = MindmapSproutUtil.sproutNode(json, "n1", "子" + i, "摘句" + i, List.of());
            json = r.contentJson();
            if (i == 1) {
                seedId = r.nodeId();
            }
        }
        String updated = MindmapSproutUtil.updateNodeNote(json, seedId, "刷新后摘句");
        assertEquals("刷新后摘句", MAPPER.readTree(updated).path("nodes").path(seedId).path("note").asText());

        List<MindmapSproutUtil.OutlineNode> outline = MindmapSproutUtil.buildOutline(updated, Map.of(seedId, List.of(10L)));
        assertEquals(11, outline.size());
        assertEquals(1, outline.get(0).depth());
        assertFalse(outline.get(0).draft());
        assertEquals(1, outline.get(1).linkCount());
        assertTrue(outline.get(1).draft());

        MindmapSproutUtil.PruneReport report = MindmapSproutUtil.suggestPrune(updated, Map.of(seedId, List.of(10L)));
        assertEquals(11, report.totalNodes());
        assertEquals(10, report.draftCount());
        assertEquals(1, report.crowdedParents().size());
        assertEquals(9, report.emptyDrafts().size());
    }

    @Test
    void sprout_shifts_lower_sibling_subtree_rigidly_without_overlap_or_territory_intrusion() throws Exception {
        // 根 n1(0,100) → A=n2(260,0) → A1=n4(520,0)；B=n3(260,112) → B1=n5(520,112), B2=n6(540,224)（自定义偏移）
        String json = """
                {
                  "rootNodeId": "n1",
                  "nodes": {
                    "n1": {"id":"n1","text":"根","parentId":null,"order":0,"layout":{"x":0,"y":100}},
                    "n2": {"id":"n2","text":"A","parentId":"n1","order":0,"layout":{"x":260,"y":0}},
                    "n4": {"id":"n4","text":"A1","parentId":"n2","order":0,"layout":{"x":520,"y":0}},
                    "n3": {"id":"n3","text":"B","parentId":"n1","order":1,"layout":{"x":260,"y":112}},
                    "n5": {"id":"n5","text":"B1","parentId":"n3","order":0,"layout":{"x":520,"y":112}},
                    "n6": {"id":"n6","text":"B2","parentId":"n3","order":1,"layout":{"x":540,"y":224}}
                  },
                  "edges": []
                }
                """;

        MindmapSproutUtil.SproutResult r1 = MindmapSproutUtil.sproutNode(json, "n2", "A2", "", List.of());
        JsonNode nodes1 = MAPPER.readTree(r1.contentJson()).path("nodes");
        // A 与 A1 保持原坐标不动
        assertEquals(260, nodes1.path("n2").path("layout").path("x").asInt());
        assertEquals(0, nodes1.path("n2").path("layout").path("y").asInt());
        assertEquals(520, nodes1.path("n4").path("layout").path("x").asInt());
        assertEquals(0, nodes1.path("n4").path("layout").path("y").asInt());
        // 新节点 A2 紧跟 A1 下方，未侵入 B
        int a2y = nodes1.path(r1.nodeId()).path("layout").path("y").asInt();
        assertEquals(520, nodes1.path(r1.nodeId()).path("layout").path("x").asInt());
        assertEquals(112, a2y);
        // B 整棵子树刚体下移 112，内部相对偏移 100% 保留
        int bY1 = nodes1.path("n3").path("layout").path("y").asInt();
        assertEquals(224, bY1);
        assertEquals(224, nodes1.path("n5").path("layout").path("y").asInt());
        assertEquals(336, nodes1.path("n6").path("layout").path("y").asInt());
        assertEquals(540, nodes1.path("n6").path("layout").path("x").asInt());
        assertTrue(bY1 - a2y >= MindmapSproutUtil.ROW_GAP);

        // 再在 A 下长第 2 个新枝 A3：仍不重合且严格在 B 上方
        MindmapSproutUtil.SproutResult r2 = MindmapSproutUtil.sproutNode(r1.contentJson(), "n2", "A3", "", List.of());
        JsonNode nodes2 = MAPPER.readTree(r2.contentJson()).path("nodes");
        int a3y = nodes2.path(r2.nodeId()).path("layout").path("y").asInt();
        assertEquals(224, a3y);
        assertEquals(336, nodes2.path("n3").path("layout").path("y").asInt());
        assertEquals(336, nodes2.path("n5").path("layout").path("y").asInt());
        assertEquals(448, nodes2.path("n6").path("layout").path("y").asInt());
        assertEquals(0, nodes2.path("n4").path("layout").path("y").asInt());
    }

    @Test
    void sprout_does_not_move_any_existing_node_when_gap_is_already_sufficient() throws Exception {
        String json = """
                {
                  "rootNodeId": "n1",
                  "nodes": {
                    "n1": {"id":"n1","text":"根","parentId":null,"order":0,"layout":{"x":0,"y":150}},
                    "n2": {"id":"n2","text":"A","parentId":"n1","order":0,"layout":{"x":260,"y":0}},
                    "n4": {"id":"n4","text":"A1","parentId":"n2","order":0,"layout":{"x":520,"y":0}},
                    "n3": {"id":"n3","text":"B","parentId":"n1","order":1,"layout":{"x":260,"y":400}}
                  },
                  "edges": []
                }
                """;
        MindmapSproutUtil.SproutResult r = MindmapSproutUtil.sproutNode(json, "n2", "A2", "", List.of());
        JsonNode nodes = MAPPER.readTree(r.contentJson()).path("nodes");
        assertEquals(112, nodes.path(r.nodeId()).path("layout").path("y").asInt());
        assertEquals(400, nodes.path("n3").path("layout").path("y").asInt());
        assertEquals(0, nodes.path("n2").path("layout").path("y").asInt());
        assertEquals(0, nodes.path("n4").path("layout").path("y").asInt());
    }

    @Test
    void sprout_places_below_last_child_grandchild_subtree() throws Exception {
        String json = """
                {
                  "rootNodeId": "n1",
                  "nodes": {
                    "n1": {"id":"n1","text":"根","parentId":null,"order":0,"layout":{"x":0,"y":100}},
                    "n2": {"id":"n2","text":"A","parentId":"n1","order":0,"layout":{"x":260,"y":100}},
                    "n3": {"id":"n3","text":"A1","parentId":"n2","order":0,"layout":{"x":520,"y":0}},
                    "n4": {"id":"n4","text":"A1-子1","parentId":"n3","order":0,"layout":{"x":780,"y":112}},
                    "n5": {"id":"n5","text":"A1-子2","parentId":"n3","order":1,"layout":{"x":780,"y":224}}
                  },
                  "edges": []
                }
                """;
        MindmapSproutUtil.SproutResult r = MindmapSproutUtil.sproutNode(json, "n2", "A2", "", List.of());
        JsonNode nodes = MAPPER.readTree(r.contentJson()).path("nodes");
        assertEquals(520, nodes.path(r.nodeId()).path("layout").path("x").asInt());
        assertEquals(336, nodes.path(r.nodeId()).path("layout").path("y").asInt());
    }

    @Test
    void sprout_avoids_dragged_blocker_and_pushes_lower_territory() throws Exception {
        // X(n6) 是非下方兄弟节点（order 在前/拖到候选点附近挡路），B(n3) 是下方兄弟分支
        String json = """
                {
                  "rootNodeId": "n1",
                  "nodes": {
                    "n1": {"id":"n1","text":"根","parentId":null,"order":0,"layout":{"x":0,"y":100}},
                    "n6": {"id":"n6","text":"拖来的挡路节点","parentId":"n1","order":0,"layout":{"x":520,"y":0}},
                    "n2": {"id":"n2","text":"A","parentId":"n1","order":1,"layout":{"x":260,"y":0}},
                    "n4": {"id":"n4","text":"A1","parentId":"n2","order":0,"layout":{"x":520,"y":-112}},
                    "n3": {"id":"n3","text":"B","parentId":"n1","order":2,"layout":{"x":260,"y":112}},
                    "n5": {"id":"n5","text":"B1","parentId":"n3","order":0,"layout":{"x":520,"y":112}}
                  },
                  "edges": []
                }
                """;
        MindmapSproutUtil.SproutResult r = MindmapSproutUtil.sproutNode(json, "n2", "A2", "", List.of());
        JsonNode nodes = MAPPER.readTree(r.contentJson()).path("nodes");
        double nx = nodes.path(r.nodeId()).path("layout").path("x").asDouble();
        double ny = nodes.path(r.nodeId()).path("layout").path("y").asDouble();
        // 与所有既有节点零碰撞
        nodes.fields().forEachRemaining(entry -> {
            if (entry.getKey().equals(r.nodeId())) return;
            double ox = entry.getValue().path("layout").path("x").asDouble();
            double oy = entry.getValue().path("layout").path("y").asDouble();
            boolean overlaps = Math.abs(ox - nx) < MindmapSproutUtil.HORIZ_CLEARANCE
                    && Math.abs(oy - ny) < MindmapSproutUtil.ROW_GAP;
            assertFalse(overlaps, "新节点与 " + entry.getKey() + " 重合");
        });
        assertTrue(nodes.path("n3").path("layout").path("y").asDouble() >= ny + MindmapSproutUtil.ROW_GAP);
        assertEquals(nodes.path("n3").path("layout").path("y").asInt(),
                nodes.path("n5").path("layout").path("y").asInt());
    }
}
