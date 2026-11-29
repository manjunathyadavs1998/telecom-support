package com.telecom.support.audit;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Insert-only writer for {@code audit_events}; V2 triggers reject UPDATE and DELETE (00-overview §6). Reads are limited to
 * {@link #findByEntity} (05 backend R7, on {@code ix_audit_events_entity}).
 */
@Repository
public class AuditRepository {

    private static final String INSERT = """
            INSERT INTO audit_events (occurred_at, actor_user_id, actor_username, action, entity_type, entity_id,
                                      outcome, correlation_id, client_ip, details)
            VALUES (:occurredAt, :actorUserId, :actorUsername, :action, :entityType, :entityId,
                    :outcome, :correlationId, :clientIp, CAST(:details AS JSON))
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public AuditRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(AuditEvent e) {
        jdbc.update(INSERT, new MapSqlParameterSource()
                // stored as UTC DATETIME(6) (CLAUDE.md backend rule 8)
                .addValue("occurredAt", LocalDateTime.ofInstant(e.occurredAt(), ZoneOffset.UTC))
                .addValue("actorUserId", e.actorUserId())
                .addValue("actorUsername", e.actorUsername())
                .addValue("action", e.action())
                .addValue("entityType", e.entityType())
                .addValue("entityId", e.entityId())
                .addValue("outcome", e.outcome().name())
                .addValue("correlationId", e.correlationId())
                .addValue("clientIp", e.clientIp())
                .addValue("details", e.detailsJson()));
    }

    /** One stored event for an entity (05 backend R7); {@code detailsJson} is the raw JSON or null. */
    public record StoredEvent(Instant occurredAt, Long actorUserId, String actorUsername, String action, String outcome,
                              String detailsJson) {}

    /**
     * The newest {@code limit} events of one entity, returned oldest first; actions starting with {@code excludedPrefix} (e.g.
     * the {@code REPORT_} reads of that entity) are left out so they never displace its own history (05 review #3).
     */
    public List<StoredEvent> findByEntity(String entityType, String entityId, int limit, String excludedPrefix) {
        List<StoredEvent> newest = new java.util.ArrayList<>(jdbc.query("""
                SELECT occurred_at, actor_user_id, actor_username, action, outcome, CAST(details AS CHAR) AS details
                FROM audit_events
                WHERE entity_type = :entityType AND entity_id = :entityId AND (:excluded = '' OR action NOT LIKE :excluded)
                ORDER BY occurred_at DESC, id DESC
                LIMIT :limit
                """, Map.of("entityType", entityType, "entityId", entityId, "limit", limit,
                        "excluded", excludedPrefix == null || excludedPrefix.isEmpty() ? "" : excludedPrefix.replace("_", "\\_") + "%"),
                (rs, i) -> new StoredEvent(rs.getObject("occurred_at", LocalDateTime.class).toInstant(ZoneOffset.UTC),
                        rs.getObject("actor_user_id", Long.class), rs.getString("actor_username"), rs.getString("action"),
                        rs.getString("outcome"), rs.getString("details"))));
        java.util.Collections.reverse(newest);
        return newest;
    }
}
