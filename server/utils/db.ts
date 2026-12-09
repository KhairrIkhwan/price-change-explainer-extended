import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const dataDir = process.env.DATA_DIR || join(process.cwd(), '.data')

mkdirSync(dataDir, { recursive: true })

const db = new Database(join(dataDir, 'procurement.sqlite'))

db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (
            role IN (
                'admin',
                'supplier',
                'item_manager',
                'procurement'
            )
        ),
        supplier_id TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS materials (
        id TEXT PRIMARY KEY,
        description TEXT NOT NULL,
        unit TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS supplier_items (
        supplier_id TEXT NOT NULL REFERENCES suppliers(id),
        material_id TEXT NOT NULL REFERENCES materials(id),
        PRIMARY KEY (supplier_id, material_id)
    );

    CREATE TABLE IF NOT EXISTS submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        supplier_id TEXT NOT NULL REFERENCES suppliers(id),
        material_id TEXT NOT NULL REFERENCES materials(id),
        submitted_by INTEGER NOT NULL REFERENCES users(id),
        price TEXT NOT NULL,
        currency TEXT NOT NULL,
        price_per INTEGER NOT NULL CHECK (
            price_per IN (1, 100, 1000)
        ),
        effective_date TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (
            status IN ('pending', 'approved', 'rejected')
        ),
        reviewed_by INTEGER REFERENCES users(id),
        review_reason TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (
            supplier_id,
            material_id,
            price,
            currency,
            price_per,
            effective_date
        )
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id),
        action TEXT NOT NULL,
        entity TEXT NOT NULL,
        entity_id TEXT,
        old_value TEXT,
        new_value TEXT,
        reason TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TRIGGER IF NOT EXISTS audit_no_update
    BEFORE UPDATE ON audit_logs
    BEGIN
        SELECT RAISE(ABORT, 'Audit records cannot be modified');
    END;

    CREATE TRIGGER IF NOT EXISTS audit_no_delete
    BEFORE DELETE ON audit_logs
    BEGIN
        SELECT RAISE(ABORT, 'Audit records cannot be deleted');
    END;

    CREATE INDEX IF NOT EXISTS idx_submission_status
    ON submissions(status);

    CREATE INDEX IF NOT EXISTS idx_submission_supplier
    ON submissions(supplier_id);

    CREATE INDEX IF NOT EXISTS idx_session_expiry
    ON sessions(expires_at);
`)

export default db