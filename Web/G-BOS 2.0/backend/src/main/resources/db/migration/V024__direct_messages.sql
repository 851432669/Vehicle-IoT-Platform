-- 同组织的点对点消息。会话记录由 MySQL 保存，Redis 只通知客户端刷新。
CREATE TABLE IF NOT EXISTS gb2_direct_message (
  id BIGINT NOT NULL AUTO_INCREMENT,
  tenant_id VARCHAR(20) /*!40100 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ NOT NULL,
  dept_id BIGINT NOT NULL,
  sender_id BIGINT NOT NULL,
  recipient_id BIGINT NOT NULL,
  client_key CHAR(36) NOT NULL,
  body VARCHAR(2000),
  report_filters MEDIUMTEXT,
  agent_reply TEXT,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  read_at DATETIME(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_direct_message_request (tenant_id, dept_id, sender_id, client_key),
  KEY ix_direct_message_thread (tenant_id, dept_id, sender_id, recipient_id, id),
  KEY ix_direct_message_unread (tenant_id, dept_id, recipient_id, read_at, sender_id, id)
);
