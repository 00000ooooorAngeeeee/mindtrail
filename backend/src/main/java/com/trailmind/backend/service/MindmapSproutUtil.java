package com.trailmind.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.trailmind.backend.common.BadRequestException;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 导图受控生长、极简大纲构建与只读修剪分析纯函数（无 Spring 依赖，便于单测）。
 * 硬闸门：
 * - 最大深度 5 层（根=1 → 主题=2 → 模块=3 → 子能力=4 → 细节=5），禁止继续细分
 * - 单父最多 12 个子节点，禁止无节制平铺碎节点
 * - 标题 ≤40 字符、摘句 ≤120 字符、标签 ≤5 个
 * - 新节点统一打上 draft=true 与 source="ai"，落在父节点右侧无重叠空位
 */
public final class MindmapSproutUtil {

    public static final int MAX_DEPTH = 5;
    public static final int MAX_CHILDREN_PER_PARENT = 12;
    public static final int CROWDED_CHILD_THRESHOLD = 10;
    public static final int MAX_TITLE_LEN = 40;
    public static final int MAX_NOTE_LEN = 120;
    public static final int MAX_TAGS = 5;
    public static final int LEVEL_GAP = 260;
    public static final int ROW_GAP = 112;
    public static final int HORIZ_CLEARANCE = 236;

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Pattern NODE_ID_NUM = Pattern.compile("^n(\\d+)$");

    private MindmapSproutUtil() {
    }

    /** 在指定父节点下受控生长一个 AI 草稿新枝（draft=true, source="ai"），兼容无 commit 重载。 */
    public static SproutResult sproutNode(String contentJson, String parentId, String title, String note,
                                          List<String> tags) {
        return sproutNode(contentJson, parentId, title, note, tags, null);
    }

    /** 在指定父节点下受控生长一个 AI 草稿新枝（可选附带轻提交标记 commit）。 */
    public static SproutResult sproutNode(String contentJson, String parentId, String title, String note,
                                          List<String> tags, NodeCommit commit) {
        ObjectNode root = parseObject(contentJson);
        ObjectNode nodes = requireNodesObject(root);
        if (parentId == null || parentId.isBlank() || !nodes.has(parentId)) {
            throw new BadRequestException("父节点不存在：" + parentId);
        }

        String cleanTitle = normalizeTitle(title);
        String cleanNote = normalizeNote(note);
        List<String> cleanTags = normalizeTags(tags);

        int parentDepth = depthOf(nodes, parentId);
        int newDepth = parentDepth + 1;
        if (newDepth > MAX_DEPTH) {
            throw new BadRequestException("已达到导图最大深度（5层），请将该内容挂到上层节点的关联记录中，不要继续细分节点");
        }

        List<String> existingChildren = orderedChildren(nodes, parentId);
        if (existingChildren.size() >= MAX_CHILDREN_PER_PARENT) {
            throw new BadRequestException("父节点下已有12个子节点，请复用已有节点或先归并旧节点，不要继续平铺碎节点");
        }

        Map<String, Point> effectivePositions = computeEffectivePositions(root, nodes);
        Point parentPos = effectivePositions.getOrDefault(parentId, new Point(0, 0));

        Set<String> parentSubtree = collectSubtree(nodes, parentId);
        Set<String> ancestors = collectAncestors(nodes, parentId);

        double candX = parentPos.x() + LEVEL_GAP;
        double candY = parentPos.y();
        if (!existingChildren.isEmpty()) {
            double maxSubtreeY = Double.NEGATIVE_INFINITY;
            for (String cid : existingChildren) {
                for (String sid : collectSubtree(nodes, cid)) {
                    Point p = effectivePositions.get(sid);
                    if (p != null && p.y() > maxSubtreeY) {
                        maxSubtreeY = p.y();
                    }
                }
            }
            if (maxSubtreeY > Double.NEGATIVE_INFINITY) {
                candY = maxSubtreeY + ROW_GAP;
            }
            Point lastChildPos = effectivePositions.get(existingChildren.get(existingChildren.size() - 1));
            if (lastChildPos != null && lastChildPos.x() > parentPos.x() + 120) {
                candX = lastChildPos.x();
            }
        }

        // 识别位于当前父节点分支下方的「地盘」节点集合（排除自身、祖先及既有子树）。
        Set<String> protectedIds = new HashSet<>(parentSubtree);
        protectedIds.addAll(ancestors);
        Set<String> lowerTerritory = collectLowerTerritory(nodes, parentId, effectivePositions, protectedIds, candX, candY);

        // 兜底避让不在 lowerTerritory 中、却手动拖到候选落点附近的挡路节点。
        int guard = 0;
        while (guard++ < nodes.size() + 2) {
            double bumpY = candY;
            for (Map.Entry<String, Point> e : effectivePositions.entrySet()) {
                if (lowerTerritory.contains(e.getKey())) {
                    continue;
                }
                Point p = e.getValue();
                if (Math.abs(p.x() - candX) < HORIZ_CLEARANCE && Math.abs(p.y() - candY) < ROW_GAP) {
                    bumpY = Math.max(bumpY, p.y() + ROW_GAP);
                }
            }
            if (bumpY <= candY) {
                break;
            }
            candY = bumpY;
        }

        // 若下方地盘节点与新节点垂直间隙不足，将下方地盘整体刚体下移最小 deltaY（不破坏原有相对布局）。
        if (!lowerTerritory.isEmpty()) {
            double minLowerY = Double.POSITIVE_INFINITY;
            for (String lid : lowerTerritory) {
                Point p = effectivePositions.get(lid);
                if (p != null && p.y() < minLowerY) {
                    minLowerY = p.y();
                }
            }
            double deltaY = Math.max(0.0, (candY + ROW_GAP) - minLowerY);
            if (deltaY > 0) {
                for (String lid : lowerTerritory) {
                    JsonNode target = nodes.get(lid);
                    Point p = effectivePositions.get(lid);
                    if (target instanceof ObjectNode obj && p != null) {
                        ObjectNode shifted = MAPPER.createObjectNode();
                        shifted.put("x", Math.round(p.x()));
                        shifted.put("y", Math.round(p.y() + deltaY));
                        obj.set("layout", shifted);
                    }
                }
            }
        }

        long layoutX = Math.round(candX);
        long layoutY = Math.round(candY);

        int nextOrder = nextOrderFor(nodes, existingChildren);
        String newId = nextNodeId(nodes);

        ObjectNode newNode = MAPPER.createObjectNode();
        newNode.put("id", newId);
        newNode.put("text", cleanTitle);
        newNode.put("note", cleanNote);
        ObjectNode style = MAPPER.createObjectNode();
        style.put("color", "default");
        style.put("bold", false);
        style.put("shape", "rounded");
        newNode.set("style", style);
        ArrayNode tagArr = MAPPER.createArrayNode();
        for (String t : cleanTags) {
            tagArr.add(t);
        }
        newNode.set("tags", tagArr);
        newNode.put("parentId", parentId);
        newNode.put("order", nextOrder);
        ObjectNode layout = MAPPER.createObjectNode();
        layout.put("x", layoutX);
        layout.put("y", layoutY);
        newNode.set("layout", layout);
        newNode.put("collapsed", false);
        newNode.put("sticky", false);
        newNode.put("draft", true);
        newNode.put("source", "ai");
        writeCommitField(newNode, commit);

        nodes.set(newId, newNode);
        try {
            String updatedJson = MAPPER.writeValueAsString(root);
            return new SproutResult(newId, updatedJson, newDepth, existingChildren.size() + 1);
        } catch (Exception e) {
            throw new BadRequestException("序列化导图失败");
        }
    }

    /** 擦黑板刷新节点一句话摘句（note ≤120 字符）。 */
    public static String updateNodeNote(String contentJson, String nodeId, String note) {
        ObjectNode root = parseObject(contentJson);
        ObjectNode nodes = requireNodesObject(root);
        JsonNode target = nodes.get(nodeId);
        if (target == null || !target.isObject()) {
            throw new BadRequestException("节点不存在：" + nodeId);
        }
        String cleanNote = normalizeNote(note);
        ((ObjectNode) target).put("note", cleanNote);
        try {
            return MAPPER.writeValueAsString(root);
        } catch (Exception e) {
            throw new BadRequestException("序列化导图失败");
        }
    }

    /** 更新节点轻提交标记（commit == null 或 message 为空时清除该字段）。 */
    public static String updateNodeCommit(String contentJson, String nodeId, NodeCommit commit) {
        ObjectNode root = parseObject(contentJson);
        ObjectNode nodes = requireNodesObject(root);
        JsonNode target = nodes.get(nodeId);
        if (target == null || !target.isObject()) {
            throw new BadRequestException("节点不存在：" + nodeId);
        }
        writeCommitField((ObjectNode) target, commit);
        try {
            return MAPPER.writeValueAsString(root);
        } catch (Exception e) {
            throw new BadRequestException("序列化导图失败");
        }
    }

    private static void writeCommitField(ObjectNode node, NodeCommit commit) {
        if (commit == null || commit.message() == null || commit.message().isBlank()) {
            node.remove("commit");
            return;
        }
        ObjectNode c = MAPPER.createObjectNode();
        c.put("message", commit.message().trim());
        c.put("time", commit.time() == null ? "" : commit.time().trim());
        node.set("commit", c);
    }

    /** 按显式 order 稳定 DFS 构建极简导图大纲，供新会话 Agent 快速掌握全局。 */
    public static List<OutlineNode> buildOutline(String contentJson, Map<String, List<Long>> links) {
        ObjectNode root = parseObject(contentJson);
        ObjectNode nodes = requireNodesObject(root);
        Map<String, List<Long>> safeLinks = links == null ? Map.of() : links;
        String rootId = resolveRootId(root, nodes);

        List<OutlineNode> out = new ArrayList<>();
        Set<String> visited = new LinkedHashSet<>();
        if (rootId != null) {
            dfsOutline(nodes, rootId, 1, safeLinks, visited, out);
        }
        Iterator<String> names = nodes.fieldNames();
        while (names.hasNext()) {
            String id = names.next();
            if (!visited.contains(id)) {
                dfsOutline(nodes, id, 1, safeLinks, visited, out);
            }
        }
        return out;
    }

    /** 只读修剪分析：识别拥挤父节点（≥6 子节点）、深层叶节点（≥4 层）、悬空草稿节点（无子无记录）。 */
    public static PruneReport suggestPrune(String contentJson, Map<String, List<Long>> links) {
        List<OutlineNode> outline = buildOutline(contentJson, links);
        List<OutlineNode> crowdedParents = new ArrayList<>();
        List<OutlineNode> deepLeaves = new ArrayList<>();
        List<OutlineNode> emptyDrafts = new ArrayList<>();
        int draftCount = 0;

        for (OutlineNode n : outline) {
            if (n.draft()) {
                draftCount++;
            }
            if (n.childCount() >= CROWDED_CHILD_THRESHOLD) {
                crowdedParents.add(n);
            }
            if (n.depth() >= MAX_DEPTH && n.childCount() == 0) {
                deepLeaves.add(n);
            }
            if (n.draft() && n.childCount() == 0 && n.linkCount() == 0) {
                emptyDrafts.add(n);
            }
        }
        return new PruneReport(outline.size(), draftCount, crowdedParents, deepLeaves, emptyDrafts);
    }

    private static void dfsOutline(ObjectNode nodes, String id, int depth, Map<String, List<Long>> links,
                                   Set<String> visited, List<OutlineNode> out) {
        if (!visited.add(id)) {
            return;
        }
        JsonNode n = nodes.get(id);
        if (n == null || !n.isObject()) {
            return;
        }
        List<String> kids = orderedChildren(nodes, id);
        List<String> tags = new ArrayList<>();
        JsonNode tagNode = n.path("tags");
        if (tagNode.isArray()) {
            for (JsonNode t : tagNode) {
                if (t.isTextual() && !t.textValue().isBlank()) {
                    tags.add(t.textValue());
                }
            }
        }
        String parentId = n.path("parentId").isTextual() ? n.path("parentId").textValue() : null;
        int linkCount = links.getOrDefault(id, List.of()).size();
        boolean committed = n.path("commit").isObject()
                && !n.path("commit").path("message").asText("").isBlank();
        out.add(new OutlineNode(
                id,
                parentId,
                n.path("text").asText(""),
                n.path("note").asText(""),
                depth,
                kids.size(),
                linkCount,
                n.path("draft").asBoolean(false),
                committed,
                tags));
        for (String cid : kids) {
            dfsOutline(nodes, cid, depth + 1, links, visited, out);
        }
    }

    private static ObjectNode parseObject(String contentJson) {
        if (contentJson == null || contentJson.isBlank()) {
            throw new BadRequestException("content_json 不能为空");
        }
        try {
            JsonNode tree = MAPPER.readTree(contentJson);
            if (!(tree instanceof ObjectNode obj)) {
                throw new BadRequestException("content_json 必须是 JSON 对象");
            }
            return obj;
        } catch (BadRequestException e) {
            throw e;
        } catch (Exception e) {
            throw new BadRequestException("content_json 不是合法 JSON");
        }
    }

    private static ObjectNode requireNodesObject(ObjectNode root) {
        JsonNode nodes = root.get("nodes");
        if (!(nodes instanceof ObjectNode obj)) {
            throw new BadRequestException("导图缺少 nodes 对象");
        }
        return obj;
    }

    private static String normalizeTitle(String title) {
        if (title == null || title.isBlank()) {
            throw new BadRequestException("节点标题不能为空");
        }
        String clean = title.trim();
        if (clean.length() > MAX_TITLE_LEN) {
            throw new BadRequestException("节点标题不能超过 " + MAX_TITLE_LEN + " 字符（请精简为短模块名）");
        }
        return clean;
    }

    private static String normalizeNote(String note) {
        if (note == null) {
            return "";
        }
        String clean = note.trim();
        if (clean.length() > MAX_NOTE_LEN) {
            throw new BadRequestException("节点摘句不能超过 " + MAX_NOTE_LEN + " 字符（请浓缩为一句话）");
        }
        return clean;
    }

    private static List<String> normalizeTags(List<String> tags) {
        if (tags == null || tags.isEmpty()) {
            return List.of();
        }
        LinkedHashSet<String> set = new LinkedHashSet<>();
        for (String raw : tags) {
            if (raw == null) {
                continue;
            }
            String t = raw.trim();
            if (t.isEmpty()) {
                continue;
            }
            set.add(t);
            if (set.size() >= MAX_TAGS) {
                break;
            }
        }
        return List.copyOf(set);
    }

    private static int depthOf(ObjectNode nodes, String nodeId) {
        int depth = 0;
        String cur = nodeId;
        Set<String> seen = new HashSet<>();
        while (cur != null && seen.add(cur)) {
            JsonNode n = nodes.get(cur);
            if (n == null || !n.isObject()) {
                break;
            }
            depth++;
            JsonNode p = n.get("parentId");
            cur = (p != null && p.isTextual() && !p.textValue().isBlank()) ? p.textValue() : null;
        }
        return Math.max(depth, 1);
    }

    private static List<String> orderedChildren(ObjectNode nodes, String parentId) {
        List<ChildEntry> list = new ArrayList<>();
        int idx = 0;
        Iterator<Map.Entry<String, JsonNode>> it = nodes.fields();
        while (it.hasNext()) {
            Map.Entry<String, JsonNode> e = it.next();
            JsonNode n = e.getValue();
            if (n.isObject() && parentId.equals(n.path("parentId").asText(null))) {
                JsonNode orderNode = n.get("order");
                double order = (orderNode != null && orderNode.isNumber())
                        ? orderNode.doubleValue()
                        : Double.MAX_VALUE;
                list.add(new ChildEntry(e.getKey(), order, idx));
            }
            idx++;
        }
        list.sort(Comparator.comparingDouble(ChildEntry::order).thenComparingInt(ChildEntry::index));
        List<String> ids = new ArrayList<>(list.size());
        for (ChildEntry ce : list) {
            ids.add(ce.id());
        }
        return ids;
    }

    private static int nextOrderFor(ObjectNode nodes, List<String> existingChildren) {
        int max = -1;
        for (int i = 0; i < existingChildren.size(); i++) {
            JsonNode n = nodes.get(existingChildren.get(i));
            if (n != null && n.path("order").isNumber()) {
                max = Math.max(max, n.path("order").asInt());
            } else {
                max = Math.max(max, i);
            }
        }
        return max + 1;
    }

    private static String nextNodeId(ObjectNode nodes) {
        int max = 0;
        Iterator<String> it = nodes.fieldNames();
        while (it.hasNext()) {
            Matcher m = NODE_ID_NUM.matcher(it.next());
            if (m.matches()) {
                max = Math.max(max, Integer.parseInt(m.group(1)));
            }
        }
        return "n" + (max + 1);
    }

    private static String resolveRootId(ObjectNode root, ObjectNode nodes) {
        String r = root.path("rootNodeId").asText(null);
        if (r != null && nodes.has(r)) {
            return r;
        }
        Iterator<String> names = nodes.fieldNames();
        return names.hasNext() ? names.next() : null;
    }

    private static Set<String> collectSubtree(ObjectNode nodes, String rootId) {
        Set<String> out = new LinkedHashSet<>();
        collectSubtreeDfs(nodes, rootId, out);
        return out;
    }

    private static void collectSubtreeDfs(ObjectNode nodes, String id, Set<String> out) {
        if (!out.add(id)) {
            return;
        }
        for (String cid : orderedChildren(nodes, id)) {
            collectSubtreeDfs(nodes, cid, out);
        }
    }

    private static Set<String> collectAncestors(ObjectNode nodes, String nodeId) {
        Set<String> out = new HashSet<>();
        String cur = nodeId;
        while (cur != null && out.add(cur)) {
            JsonNode n = nodes.get(cur);
            if (n == null || !n.isObject()) {
                break;
            }
            JsonNode p = n.get("parentId");
            cur = (p != null && p.isTextual() && !p.textValue().isBlank()) ? p.textValue() : null;
        }
        return out;
    }

    private static Set<String> collectLowerTerritory(ObjectNode nodes, String parentId,
                                                     Map<String, Point> positions,
                                                     Set<String> protectedIds,
                                                     double candX, double candY) {
        Set<String> lower = new LinkedHashSet<>();
        String cur = parentId;
        Set<String> walked = new HashSet<>();
        while (cur != null && walked.add(cur)) {
            JsonNode curNode = nodes.get(cur);
            if (curNode == null || !curNode.isObject()) {
                break;
            }
            JsonNode pNode = curNode.get("parentId");
            String p = (pNode != null && pNode.isTextual() && !pNode.textValue().isBlank())
                    ? pNode.textValue()
                    : null;
            if (p == null || !nodes.has(p)) {
                break;
            }
            List<String> siblings = orderedChildren(nodes, p);
            int curIdx = siblings.indexOf(cur);
            double curSubtreeMinY = Double.POSITIVE_INFINITY;
            for (String sid : collectSubtree(nodes, cur)) {
                Point sp = positions.get(sid);
                if (sp != null && sp.y() < curSubtreeMinY) {
                    curSubtreeMinY = sp.y();
                }
            }
            for (int i = 0; i < siblings.size(); i++) {
                String sib = siblings.get(i);
                if (sib.equals(cur)) {
                    continue;
                }
                Set<String> sibSubtree = collectSubtree(nodes, sib);
                double sibMinY = Double.POSITIVE_INFINITY;
                double sibMaxX = Double.NEGATIVE_INFINITY;
                for (String nid : sibSubtree) {
                    Point np = positions.get(nid);
                    if (np != null) {
                        sibMinY = Math.min(sibMinY, np.y());
                        sibMaxX = Math.max(sibMaxX, np.x());
                    }
                }
                boolean logicalBelow = curIdx >= 0 && i > curIdx && sibMinY >= curSubtreeMinY;
                boolean visualBelowNear = sibMinY >= candY - ROW_GAP + 1 && sibMaxX >= candX - HORIZ_CLEARANCE;
                if (logicalBelow || visualBelowNear) {
                    for (String nid : sibSubtree) {
                        if (!protectedIds.contains(nid)) {
                            lower.add(nid);
                        }
                    }
                }
            }
            cur = p;
        }

        // 兜底：若存在既非祖先/自身子树、也未被兄弟遍历收入的孤立/无关节点压在候选落点正下方，连同其后代一并下移。
        List<String> allIds = new ArrayList<>();
        nodes.fieldNames().forEachRemaining(allIds::add);
        for (String id : allIds) {
            if (protectedIds.contains(id) || lower.contains(id)) {
                continue;
            }
            Point p = positions.get(id);
            if (p != null && p.y() >= candY - ROW_GAP + 1 && p.y() < candY + ROW_GAP
                    && Math.abs(p.x() - candX) < HORIZ_CLEARANCE) {
                for (String nid : collectSubtree(nodes, id)) {
                    if (!protectedIds.contains(nid)) {
                        lower.add(nid);
                    }
                }
            }
        }
        return lower;
    }

    private static Map<String, Point> computeEffectivePositions(ObjectNode root, ObjectNode nodes) {
        Map<String, Point> auto = computeTreeFallback(root, nodes);
        Map<String, Point> out = new LinkedHashMap<>();
        Iterator<Map.Entry<String, JsonNode>> it = nodes.fields();
        while (it.hasNext()) {
            Map.Entry<String, JsonNode> e = it.next();
            JsonNode layout = e.getValue().path("layout");
            if (layout.isObject() && layout.path("x").isNumber() && layout.path("y").isNumber()) {
                out.put(e.getKey(), new Point(layout.path("x").asDouble(), layout.path("y").asDouble()));
            } else {
                out.put(e.getKey(), auto.getOrDefault(e.getKey(), new Point(0, 0)));
            }
        }
        return out;
    }

    private static Map<String, Point> computeTreeFallback(ObjectNode root, ObjectNode nodes) {
        String rootId = resolveRootId(root, nodes);
        Map<String, Point> pos = new HashMap<>();
        if (rootId == null) {
            return pos;
        }
        Map<String, Double> slots = new HashMap<>();
        Set<String> visited = new HashSet<>();
        int[] nextLeaf = {0};
        placeNode(nodes, rootId, 0, visited, slots, pos, nextLeaf);
        return pos;
    }

    private static void placeNode(ObjectNode nodes, String id, int depth, Set<String> visited,
                                  Map<String, Double> slots, Map<String, Point> pos, int[] nextLeaf) {
        if (!visited.add(id)) {
            return;
        }
        List<String> kids = orderedChildren(nodes, id);
        double slot;
        if (kids.isEmpty()) {
            slot = nextLeaf[0]++;
        } else {
            double sum = 0;
            for (String k : kids) {
                placeNode(nodes, k, depth + 1, visited, slots, pos, nextLeaf);
                sum += slots.getOrDefault(k, 0.0);
            }
            slot = sum / kids.size();
        }
        slots.put(id, slot);
        pos.put(id, new Point(depth * LEVEL_GAP, slot * ROW_GAP));
    }

    private record ChildEntry(String id, double order, int index) {
    }

    private record Point(double x, double y) {
    }

    public record NodeCommit(String message, String time) {
    }

    public record SproutResult(String nodeId, String contentJson, int depth, int siblingCount) {
    }

    public record OutlineNode(String id, String parentId, String text, String note, int depth,
                              int childCount, int linkCount, boolean draft, boolean committed, List<String> tags) {
    }

    public record PruneReport(int totalNodes, int draftCount, List<OutlineNode> crowdedParents,
                              List<OutlineNode> deepLeaves, List<OutlineNode> emptyDrafts) {
    }
}
