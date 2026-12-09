
import bcrypt from 'bcryptjs'
import { randomBytes, createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import db from './db'

export function hashPassword(password: string) {
    return bcrypt.hashSync(password, 12)
}

export function verifyPassword(
    password: string,
    hash: string
) {
    return bcrypt.compareSync(password, hash)
}

export function hashToken(token: string) {
    return createHash('sha256')
        .update(token)
        .digest('hex')
}

export function createSession(
    event: H3Event,
    userId: number
) {
    const token = randomBytes(32).toString('hex')

    const expiresAt = new Date(
        Date.now() + 8 * 60 * 60 * 1000
    ).toISOString()

    db.prepare(`
        INSERT INTO sessions (
            token_hash,
            user_id,
            expires_at
        )
        VALUES (?, ?, ?)
    `).run(hashToken(token), userId, expiresAt)

    setCookie(event, 'pce_session', token, {
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.COOKIE_SECURE === 'true',
        path: '/',
        maxAge: 8 * 60 * 60
    })
}

export function getCurrentUser(event: H3Event) {
    const token = getCookie(event, 'pce_session')

    if (!token) {
        return null
    }

    return db.prepare(`
        SELECT
            users.id,
            users.name,
            users.email,
            users.role,
            users.supplier_id
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ?
        AND sessions.expires_at > ?
        AND users.active = 1
    `).get(
        hashToken(token),
        new Date().toISOString()
    ) as {
        id: number
        name: string
        email: string
        role: string
        supplier_id: string | null
    } | undefined
}

export function requireUser(
    event: H3Event,
    roles: string[] = []
) {
    const user = getCurrentUser(event)

    if (!user) {
        throw createError({
            statusCode: 401,
            statusMessage: 'Authentication required'
        })
    }

    if (
        roles.length > 0 &&
        !roles.includes(user.role)
    ) {
        throw createError({
            statusCode: 403,
            statusMessage: 'Access denied'
        })
    }

    return user
}

export function destroySession(event: H3Event) {
    const token = getCookie(event, 'pce_session')

    if (token) {
        db.prepare(`
            DELETE FROM sessions
            WHERE token_hash = ?
        `).run(hashToken(token))
    }

    deleteCookie(event, 'pce_session', {
        path: '/'
    })
}
