
import { z } from 'zod'
import db from '../../utils/db'

import {
    verifyPassword,
    createSession
} from '../../utils/auth'

import { writeAudit } from '../../utils/audit'

const loginSchema = z.object({
    email: z.string().email().max(254),
    password: z.string().min(1).max(72)
})

export default defineEventHandler(async (event) => {

    const parsed = loginSchema.safeParse(
        await readBody(event)
    )

    if (!parsed.success) {
        throw createError({
            statusCode: 422,
            statusMessage: 'Invalid login information'
        })
    }

    const email = parsed.data.email
        .trim()
        .toLowerCase()

    const password = parsed.data.password

    const user = db.prepare(`
        SELECT * FROM users
        WHERE email = ?
    `).get(email) as any

    if (!user || !user.active) {
        throw createError({
            statusCode: 401,
            statusMessage: 'Invalid email or password'
        })
    }

    if (
        user.locked_until &&
        new Date(user.locked_until) > new Date()
    ) {
        throw createError({
            statusCode: 429,
            statusMessage: 'Account temporarily locked'
        })
    }

    if (!verifyPassword(password, user.password_hash)) {

        const attempts = user.failed_attempts + 1

        const lockedUntil = attempts >= 5
            ? new Date(
                Date.now() + 15 * 60 * 1000
            ).toISOString()
            : null

        db.prepare(`
            UPDATE users
            SET failed_attempts = ?,
                locked_until = ?
            WHERE id = ?
        `).run(
            lockedUntil ? 0 : attempts,
            lockedUntil,
            user.id
        )

        writeAudit(
            user.id,
            'LOGIN_FAILED',
            'user',
            String(user.id)
        )

        throw createError({
            statusCode: 401,
            statusMessage: 'Invalid email or password'
        })
    }

    db.prepare(`
        UPDATE users
        SET failed_attempts = 0,
            locked_until = NULL
        WHERE id = ?
    `).run(user.id)

    createSession(event, user.id)

    writeAudit(
        user.id,
        'LOGIN_SUCCESS',
        'user',
        String(user.id)
    )

    return {
        ok: true,
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            supplier_id: user.supplier_id
        }
    }
})
