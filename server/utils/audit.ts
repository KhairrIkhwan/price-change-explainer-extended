
import db from './db'

export function writeAudit(
    userId: number | null,
    action: string,
    entity: string,
    entityId: string | null = null,
    oldValue: unknown = null,
    newValue: unknown = null,
    reason: string | null = null
) {
    db.prepare(`
        INSERT INTO audit_logs (
            user_id,
            action,
            entity,
            entity_id,
            old_value,
            new_value,
            reason
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
        userId,
        action,
        entity,
        entityId,
        oldValue === null
            ? null
            : JSON.stringify(oldValue),
        newValue === null
            ? null
            : JSON.stringify(newValue),
        reason
    )
}
