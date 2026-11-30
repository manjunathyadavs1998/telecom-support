-- V13: Business AI assistant (design 07-ai-assistant backend §2; BRD BUS-04.2, BUS-04.3, NFR-PRIV).
-- Permission assistant.use for BUSINESS_ANALYST (BUSINESS_AUDITOR users hold that role too, so AUD001 inherits it).
-- Conversations are short-lived working data for follow-up context, not audit: no triggers; the purge job (R9) deletes
-- them after 4 h idle or 12 h age. Only the trimmed question and the final answer markdown are stored.

INSERT INTO permissions (code) VALUES ('assistant.use');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = 'assistant.use'
WHERE r.code = 'BUSINESS_ANALYST';

CREATE TABLE assistant_conversations (
    id               CHAR(36)    NOT NULL,   -- UUIDv4 from SecureRandom
    owner_user_id    BIGINT      NOT NULL,
    created_at       DATETIME(6) NOT NULL,
    last_activity_at DATETIME(6) NOT NULL,
    question_count   SMALLINT    NOT NULL DEFAULT 0,
    CONSTRAINT pk_assistant_conversations PRIMARY KEY (id),
    CONSTRAINT fk_assistant_conversations_owner FOREIGN KEY (owner_user_id) REFERENCES users (id),
    CONSTRAINT ck_assistant_conversations_count CHECK (question_count >= 0)
);

CREATE INDEX ix_assistant_conversations_owner ON assistant_conversations (owner_user_id);
CREATE INDEX ix_assistant_conversations_activity ON assistant_conversations (last_activity_at);
CREATE INDEX ix_assistant_conversations_created ON assistant_conversations (created_at);

CREATE TABLE assistant_messages (
    id              CHAR(36)    NOT NULL,
    conversation_id CHAR(36)    NOT NULL,
    seq             SMALLINT    NOT NULL,
    role            VARCHAR(16) NOT NULL,
    content         TEXT        NOT NULL,
    kind            VARCHAR(16) NULL,       -- ASSISTANT rows only
    created_at      DATETIME(6) NOT NULL,
    CONSTRAINT pk_assistant_messages PRIMARY KEY (id),
    CONSTRAINT fk_assistant_messages_conversation FOREIGN KEY (conversation_id)
        REFERENCES assistant_conversations (id) ON DELETE CASCADE,
    CONSTRAINT uk_assistant_messages_seq UNIQUE (conversation_id, seq),
    CONSTRAINT ck_assistant_messages_role CHECK (role IN ('USER', 'ASSISTANT')),
    CONSTRAINT ck_assistant_messages_kind CHECK (
        (role = 'USER' AND kind IS NULL) OR (role = 'ASSISTANT' AND kind IN ('ANSWER', 'DECLINED'))),
    CONSTRAINT ck_assistant_messages_content CHECK (CHAR_LENGTH(content) BETWEEN 1 AND 8000)
);
