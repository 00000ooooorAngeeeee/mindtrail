package com.trailmind.backend.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.trailmind.backend.entity.Mindmap;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

/**
 * mindmap 表 Mapper。
 * 列表只查摘要列（不含 content_json/search_text 大字段，避免整图进列表）；
 * 整图保存与重命名显式更新 updated_at = datetime('now', 'localtime')，保证乐观锁推进（SQLite 无 ON UPDATE CURRENT_TIMESTAMP）。
 */
@Mapper
public interface MindmapMapper extends BaseMapper<Mindmap> {

    @Select("SELECT id, workspace_id, name, node_count, created_at, updated_at " +
            "FROM mindmap WHERE workspace_id = #{workspaceId} ORDER BY updated_at DESC, id DESC")
    List<Mindmap> listSummaryByWorkspace(@Param("workspaceId") Long workspaceId);

    @Update("UPDATE mindmap SET content_json = #{contentJson}, search_text = #{searchText}, node_count = #{nodeCount}, " +
            "updated_at = datetime('now', 'localtime') WHERE id = #{id}")
    int updateContent(@Param("id") Long id,
                      @Param("contentJson") String contentJson,
                      @Param("searchText") String searchText,
                      @Param("nodeCount") Integer nodeCount);

    // 导图重命名（PRD B4）：仅改 name + 同步 search_text 的 name 部分 + 推进 updated_at（保证乐观锁生效）。
    @Update("UPDATE mindmap SET name = #{name}, search_text = #{searchText}, updated_at = datetime('now', 'localtime') " +
            "WHERE id = #{id}")
    int updateName(@Param("id") Long id,
                   @Param("name") String name,
                   @Param("searchText") String searchText);

    /** 全量恢复前清空整表（DML DELETE，事务内可回滚；与 schema.sql 9 张表对应，供 BackupRestoreService）。 */
    @Delete("DELETE FROM mindmap")
    int deleteAll();
}
