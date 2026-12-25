package com.trailmind.backend.service;

import com.trailmind.backend.common.BadRequestException;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 搜索查询工具单测（SQLite FTS5 trigram 版）：
 * 全部词 ≥3 字符走 FTS5 双引号短语（隐式 AND）、含 1-2 字符短词走 LIKE 多词 AND、运算符剔除、LIKE 转义、
 * 片段窗口与省略号、节点定位（含大小写不敏感、非法 JSON 容错）。
 */
class SearchQueryUtilTest {

    @Test
    void analyze_longTokens_use_fts5_phrases() {
        SearchQueryUtil.Analysis a = SearchQueryUtil.analyze("布局算法 性能优化");
        assertEquals(SearchQueryUtil.MODE_FULLTEXT, a.mode());
        assertEquals(List.of("布局算法", "性能优化"), a.tokens());
        assertEquals("\"布局算法\" \"性能优化\"", a.clause());
        assertTrue(a.likePatterns().isEmpty());
    }

    @Test
    void analyze_strips_operators_before_quoting() {
        SearchQueryUtil.Analysis a = SearchQueryUtil.analyze("+布局算法 -性能优化 \"引号测试\" (括号内容)");
        assertEquals("\"布局算法\" \"性能优化\" \"引号测试\" \"括号内容\"", a.clause());
    }

    @Test
    void analyze_twoCharTokens_fall_back_to_like_and() {
        SearchQueryUtil.Analysis a = SearchQueryUtil.analyze("布局 算法");
        assertEquals(SearchQueryUtil.MODE_LIKE, a.mode());
        assertEquals(List.of("布局", "算法"), a.tokens());
        assertEquals(List.of("布局", "算法"), a.likePatterns());
        assertNull(a.clause());
    }

    @Test
    void analyze_singleCjkChar_falls_back_to_like() {
        SearchQueryUtil.Analysis a = SearchQueryUtil.analyze("搜");
        assertEquals(SearchQueryUtil.MODE_LIKE, a.mode());
        assertEquals(List.of("搜"), a.tokens());
        assertEquals(List.of("搜"), a.likePatterns());
    }

    @Test
    void analyze_shortAscii_falls_back_to_like() {
        assertEquals(SearchQueryUtil.MODE_LIKE, SearchQueryUtil.analyze("A").mode());
        assertEquals(SearchQueryUtil.MODE_LIKE, SearchQueryUtil.analyze("ui").mode());
        assertEquals(SearchQueryUtil.MODE_FULLTEXT, SearchQueryUtil.analyze("mcp").mode());
    }

    @Test
    void analyze_mixedShortToken_falls_back_to_like() {
        SearchQueryUtil.Analysis a = SearchQueryUtil.analyze("字 测试用例");
        assertEquals(SearchQueryUtil.MODE_LIKE, a.mode());
        assertEquals(List.of("字", "测试用例"), a.tokens());
    }

    @Test
    void analyze_onlyOperators_falls_back_to_like_with_raw() {
        SearchQueryUtil.Analysis a = SearchQueryUtil.analyze("+++");
        assertEquals(SearchQueryUtil.MODE_LIKE, a.mode());
        assertEquals(List.of("+++"), a.likePatterns());
    }

    @Test
    void analyze_short_wildcards_are_escaped() {
        assertEquals(List.of("\\%\\_"), SearchQueryUtil.analyze("%_").likePatterns());
    }

    @Test
    void analyze_blank_query_throws_400() {
        assertThrows(BadRequestException.class, () -> SearchQueryUtil.analyze("   "));
        assertThrows(BadRequestException.class, () -> SearchQueryUtil.analyze(null));
    }

    @Test
    void analyze_tooLong_query_throws_400() {
        String longQuery = "词".repeat(SearchQueryUtil.MAX_QUERY_LENGTH + 1);
        assertThrows(BadRequestException.class, () -> SearchQueryUtil.analyze(longQuery));
    }

    @Test
    void analyze_maxLength_query_ok() {
        String q = "词".repeat(SearchQueryUtil.MAX_QUERY_LENGTH);
        assertEquals(SearchQueryUtil.MODE_FULLTEXT, SearchQueryUtil.analyze(q).mode());
    }

    @Test
    void escapeLike_escapes_percent_underscore_backslash() {
        assertEquals("a\\%b\\_c\\\\d", SearchQueryUtil.escapeLike("a%b_c\\d"));
        assertNull(SearchQueryUtil.escapeLike(null));
    }

    @Test
    void snippet_windows_around_first_token_with_ellipsis() {
        String text = "前文填充".repeat(20) + "布局算法命中词" + "后文填充".repeat(20);
        String s = SearchQueryUtil.snippet(text, List.of("布局算法"));
        assertTrue(s.startsWith("…"));
        assertTrue(s.endsWith("…"));
        assertTrue(s.contains("布局算法"));
        assertTrue(s.length() <= 86);
    }

    @Test
    void snippet_noTruncation_when_text_short() {
        assertEquals("短文本 布局算法", SearchQueryUtil.snippet("短文本 布局算法", List.of("布局算法")));
    }

    @Test
    void snippet_flattens_newlines() {
        assertTrue(SearchQueryUtil.snippet("第一行\n第二行 布局算法", List.of("布局算法")).contains("第一行 第二行"));
    }

    @Test
    void snippet_falls_back_to_head_when_no_token() {
        assertEquals("完全无关的文本", SearchQueryUtil.snippet("完全无关的文本", List.of("不存在")));
    }

    @Test
    void findMatchNodeId_finds_first_node_containing_token() {
        String json = """
                {"version":1,"rootNodeId":"n1","nodes":{
                  "n1":{"id":"n1","text":"根节点","note":"","tags":[],"parentId":null,"layout":null,"collapsed":false},
                  "n2":{"id":"n2","text":"","note":"备注里有 布局算法","tags":[],"parentId":"n1","layout":null,"collapsed":false},
                  "n3":{"id":"n3","text":"","note":"","tags":["布局算法"],"parentId":"n1","layout":null,"collapsed":false}
                },"edges":[]}
                """;
        assertEquals("n2", SearchQueryUtil.findMatchNodeId(json, List.of("布局算法")));
    }

    @Test
    void findMatchNodeId_is_case_insensitive() {
        String json = """
                {"version":1,"rootNodeId":"n1","nodes":{"n1":{"id":"n1","text":"React Flow","note":"","tags":[],"parentId":null,"layout":null,"collapsed":false}},"edges":[]}
                """;
        assertEquals("n1", SearchQueryUtil.findMatchNodeId(json, List.of("react flow")));
    }

    @Test
    void findMatchNodeId_invalid_json_returns_null() {
        assertNull(SearchQueryUtil.findMatchNodeId("不是 JSON", List.of("x")));
        assertNull(SearchQueryUtil.findMatchNodeId(null, List.of("x")));
        assertNull(SearchQueryUtil.findMatchNodeId("{}", List.of()));
    }
}
