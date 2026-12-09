
import {
    describe,
    it,
    expect,
    beforeEach,
    afterEach
} from 'vitest'

import Database from 'better-sqlite3'

let db: Database.Database

beforeEach(() => {

    db = new Database(':memory:')

    db.pragma('foreign_keys = ON')

    db.exec(`
        CREATE TABLE submissions (
            id INTEGER PRIMARY KEY,
            price TEXT NOT NULL,
            status TEXT NOT NULL
                CHECK (
                    status IN (
                        'pending',
                        'approved',
                        'rejected'
                    )
                )
        );

        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY,
            action TEXT NOT NULL
        );

        CREATE TRIGGER audit_no_update
        BEFORE UPDATE ON audit_logs
        BEGIN
            SELECT RAISE(
                ABORT,
                'Audit records cannot be modified'
            );
        END;

        CREATE TRIGGER audit_no_delete
        BEFORE DELETE ON audit_logs
        BEGIN
            SELECT RAISE(
                ABORT,
                'Audit records cannot be deleted'
            );
        END;
    `)

})

afterEach(() => {

    db.close()

})

describe('Database workflow invariants', () => {

    it('stores prices without floating-point rounding', () => {

        db.prepare(`
            INSERT INTO submissions
            VALUES (1, ?, 'pending')
        `).run('15.5000')

        const result = db.prepare(`
            SELECT price FROM submissions
            WHERE id = 1
        `).get() as { price: string }

        expect(result.price).toBe('15.5000')

    })

    it('approves a pending submission', () => {

        db.prepare(`
            INSERT INTO submissions
            VALUES (1, '15.50', 'pending')
        `).run()

        const result = db.prepare(`
            UPDATE submissions
            SET status = 'approved'
            WHERE id = 1
            AND status = 'pending'
        `).run()

        expect(result.changes).toBe(1)

    })

    it('rejects a pending submission', () => {

        db.prepare(`
            INSERT INTO submissions
            VALUES (1, '15.50', 'pending')
        `).run()

        const result = db.prepare(`
            UPDATE submissions
            SET status = 'rejected'
            WHERE id = 1
            AND status = 'pending'
        `).run()

        expect(result.changes).toBe(1)

    })

    it('prevents reviewing a submission twice', () => {

        db.prepare(`
            INSERT INTO submissions
            VALUES (1, '15.50', 'approved')
        `).run()

        const result = db.prepare(`
            UPDATE submissions
            SET status = 'rejected'
            WHERE id = 1
            AND status = 'pending'
        `).run()

        expect(result.changes).toBe(0)

    })

    it('rejects an invalid submission status', () => {

        expect(() => {

            db.prepare(`
                INSERT INTO submissions
                VALUES (1, '15.50', 'invalid')
            `).run()

        }).toThrow()

    })

    it('prevents modification of audit records', () => {

        db.prepare(`
            INSERT INTO audit_logs
            VALUES (1, 'APPROVED')
        `).run()

        expect(() => {

            db.prepare(`
                UPDATE audit_logs
                SET action = 'CHANGED'
                WHERE id = 1
            `).run()

        }).toThrow()

    })

    it('prevents deletion of audit records', () => {

        db.prepare(`
            INSERT INTO audit_logs
            VALUES (1, 'APPROVED')
        `).run()

        expect(() => {

            db.prepare(`
                DELETE FROM audit_logs
                WHERE id = 1
            `).run()

        }).toThrow()

    })

})
