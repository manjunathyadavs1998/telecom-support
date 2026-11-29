-- TESTS ONLY. Slice 05 test data (design 05-business backend §2, §9); loaded by AbstractMySqlIT after the versioned migrations. Business analytics data (design 05-business backend §2), dates
-- relative to NOW(). 12 cases (references 900501..900512) over the last ~30 IST days on four top-level categories and every
-- severity, cycling through: created only (unassigned pool), in progress, resolved, resolved + closed, reopened once, pending customer.
-- Plus 900513 at 23:50 IST and 900514 at 00:10 IST the next day (trend bucket edges). All on a dedicated customer whose name is
-- `=1+1` (CSV injection check, §3.1). Repeatable and idempotent: rows are inserted only when missing (append-only activity),
-- and every RESOLVED/CLOSED row carries resolved_at (+ closed_at, closure_type) as the V11 CHECKs require.

SET @now = UTC_TIMESTAMP(6);
SET @ist = '+05:30';

INSERT INTO customers (customer_ref, full_name, alias_name, email, email_verified_at, secondary_msisdn,
                       secondary_verified_at, billing_address, status, created_at, updated_at) VALUES
    ('CUST-T-0011', '=1+1', NULL, NULL, NULL, NULL, NULL,
     JSON_OBJECT('line1', '11 Test Report Road', 'city', 'Mumbai', 'state', 'MH', 'postalCode', '400001', 'country', 'IN'),
     'ACTIVE', @now, @now) AS new
ON DUPLICATE KEY UPDATE full_name = new.full_name, updated_at = new.updated_at;

INSERT INTO accounts (customer_id, account_ref, billing_cycle_day, status, suspension_reason, suspended_at, created_at, updated_at)
SELECT * FROM (
    SELECT c.id AS customer_id, 'ACC-T-0011' AS account_ref, 5 AS billing_cycle_day, 'ACTIVE' AS status,
           NULL AS suspension_reason, NULL AS suspended_at, @now AS created_at, @now AS updated_at
    FROM customers c WHERE c.customer_ref = 'CUST-T-0011'
) AS new
ON DUPLICATE KEY UPDATE status = new.status, updated_at = new.updated_at;

INSERT INTO subscriptions (account_id, msisdn, plan_id, is_primary, status, activated_at, created_at, updated_at)
SELECT a.id, '+919900000021', p.id, TRUE, 'ACTIVE', @now - INTERVAL 400 DAY, @now, @now
FROM accounts a JOIN plans p ON p.code = 'POST_399'
WHERE a.account_ref = 'ACC-T-0011'
  AND NOT EXISTS (SELECT 1 FROM subscriptions x WHERE x.account_id = a.id AND x.msisdn = '+919900000021');

-- ---------------------------------------------------------------- 12 cycled cases + 2 bucket-edge cases
INSERT INTO cases (reference, account_id, subscription_id, category_id, case_type, channel, subject, description,
                   severity, status, preferred_contact, contact_msisdn, created_by_user_id, assigned_team_id,
                   assigned_user_id, response_due_at, sla_due_at, created_at, updated_at, resolved_at,
                   resolved_by_user_id, resolution_remarks, closed_at, closure_type, reopen_count)
WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 14),
k AS (
    SELECT i,
           CAST(900500 + i AS CHAR) AS seq,
           ELT(1 + MOD(i, 7), 'BILL_DISPUTE', 'SLOW_DATA', 'PLAN_QUERY', 'SIM_REPLACE', 'NO_SIGNAL', 'BILL_COPY', 'PAYMENT_MISSING') AS category_code,
           ELT(1 + MOD(i, 4), 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL') AS severity,
           CASE WHEN i > 12 THEN 'CREATED'
                ELSE ELT(1 + MOD(i, 6), 'CREATED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'REOPENED', 'PENDING_CUSTOMER') END AS status,
           CASE WHEN i > 12 OR MOD(i, 6) = 0 THEN NULL ELSE ELT(1 + MOD(i, 3), 'T-OUT', 'T-OUT-2', 'T-OUT-S') END AS owner,
           CAST(CASE i
               -- 23:50 IST and 00:10 IST the next day, two days ago (bucket edges, R2)
               WHEN 13 THEN TIMESTAMP(DATE(CONVERT_TZ(@now, '+00:00', @ist)) - INTERVAL 2 DAY, '23:50:00') - INTERVAL 330 MINUTE
               WHEN 14 THEN TIMESTAMP(DATE(CONVERT_TZ(@now, '+00:00', @ist)) - INTERVAL 1 DAY, '00:10:00') - INTERVAL 330 MINUTE
               ELSE @now - INTERVAL (i * 60) HOUR - INTERVAL MOD(i * 37, 60) MINUTE END AS DATETIME(6)) AS created_at
    FROM n
)
SELECT CONCAT('SR-', DATE_FORMAT(CONVERT_TZ(k.created_at, '+00:00', @ist), '%Y%m%d'), '-', k.seq),
       a.id, s.id, cat.id, cat.case_type, 'INBOUND_AGENT',
       CONCAT('Analytics seed ', k.seq, ': ', cat.name), CONCAT('Seeded case ', k.seq, ' for the business dashboards.'),
       k.severity, k.status, 'PHONE', s.msisdn, creator.id,
       CASE WHEN owner.id IS NULL THEN NULL ELSE owner.team_id END, owner.id,
       k.created_at + INTERVAL ELT(1 + MOD(k.i, 4), 480, 240, 60, 30) MINUTE,
       k.created_at + INTERVAL ELT(1 + MOD(k.i, 4), 4320, 2880, 1440, 240) MINUTE,
       k.created_at,
       CASE WHEN k.status = 'CLOSED' THEN k.created_at + INTERVAL 4 DAY ELSE LEAST(@now, k.created_at + INTERVAL 2 DAY) END,
       -- resolved_at: RESOLVED one day after creation, CLOSED resolved 4 days before closing (closure below)
       CASE WHEN k.status = 'RESOLVED' THEN LEAST(@now - INTERVAL 1 HOUR, k.created_at + INTERVAL 1 DAY)
            WHEN k.status = 'CLOSED' THEN k.created_at + INTERVAL 1 DAY END,
       CASE WHEN k.status IN ('RESOLVED', 'CLOSED') THEN owner.id END,
       CASE WHEN k.status IN ('RESOLVED', 'CLOSED') THEN 'Resolved in the analytics seed.' END,
       CASE WHEN k.status = 'CLOSED' THEN k.created_at + INTERVAL 4 DAY END,
       CASE WHEN k.status = 'CLOSED' THEN ELT(1 + MOD(k.i, 2), 'CUSTOMER_CONFIRMED', 'WINDOW_ELAPSED') END,
       CASE WHEN k.status = 'REOPENED' THEN 1 ELSE 0 END
FROM k
JOIN accounts a ON a.account_ref = 'ACC-T-0011'
JOIN subscriptions s ON s.account_id = a.id AND s.is_primary
JOIN categories cat ON cat.code = k.category_code
JOIN users creator ON creator.username = 'T-IN'
LEFT JOIN users owner ON owner.username = k.owner
-- CLOSED needs closed_at <= now (V11 CHECK + realism): a CLOSED slot younger than 4 days is skipped
WHERE NOT EXISTS (SELECT 1 FROM cases x WHERE x.account_id = a.id AND x.subject = CONCAT('Analytics seed ', k.seq, ': ', cat.name))
  AND (k.status <> 'CLOSED' OR k.created_at + INTERVAL 4 DAY <= @now);

-- ---------------------------------------------------------------- activity (append-only)
INSERT INTO case_activity (case_id, activity_type, visibility, actor_user_id, old_value, new_value, note_text, created_at)
SELECT c.id, 'CREATED', 'PUBLIC', c.created_by_user_id, NULL, 'CREATED', NULL, c.created_at
FROM cases c JOIN accounts a ON a.id = c.account_id AND a.account_ref = 'ACC-T-0011'
WHERE NOT EXISTS (SELECT 1 FROM case_activity x WHERE x.case_id = c.id AND x.activity_type = 'CREATED');

INSERT INTO case_activity (case_id, activity_type, visibility, actor_user_id, old_value, new_value, note_text, created_at)
SELECT c.id, 'ASSIGNED', 'INTERNAL', c.assigned_user_id, NULL, CAST(c.assigned_user_id AS CHAR), NULL,
       c.created_at + INTERVAL 20 MINUTE
FROM cases c JOIN accounts a ON a.id = c.account_id AND a.account_ref = 'ACC-T-0011'
WHERE c.assigned_user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM case_activity x WHERE x.case_id = c.id AND x.activity_type = 'ASSIGNED');

INSERT INTO case_activity (case_id, activity_type, visibility, actor_user_id, old_value, new_value, note_text, created_at)
SELECT c.id, 'STATUS_CHANGED', 'PUBLIC', c.assigned_user_id, 'CREATED', c.status, NULL,
       COALESCE(c.closed_at, c.resolved_at, c.created_at + INTERVAL 40 MINUTE)
FROM cases c JOIN accounts a ON a.id = c.account_id AND a.account_ref = 'ACC-T-0011'
WHERE c.status <> 'CREATED'
  AND NOT EXISTS (SELECT 1 FROM case_activity x WHERE x.case_id = c.id AND x.activity_type = 'STATUS_CHANGED');
