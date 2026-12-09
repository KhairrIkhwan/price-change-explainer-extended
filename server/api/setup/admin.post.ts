
import { z } from 'zod'
import db from '../../utils/db'
import { hashPassword } from '../../utils/auth'
import { writeAudit } from '../../utils/audit'

const schema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254),
    password: z.string().min(12).max(72)
        .refine(
            value => Buffer.byteLength(value, 'utf8') <= 72,
            'Password exceeds bcrypt byte limit'
        )
})

export default defineEventHandler(async (event) => {

    const ip = event.node.req.socket.remoteAddress

    if (
        ip !== '127.0.0.1' &&
        ip !== '::1' &&
        ip !== '::ffff:127.0.0.1'
    ) {
        throw createError({
            statusCode: 403,
            statusMessage: 'Local setup only'
        })
    }

    const origin = getHeader(event, 'origin')

    if (
        origin &&
        origin !== `http://${getHeader(event, 'host')}`
    ) {
        throw createError({
            statusCode: 403,
            statusMessage: 'Invalid request origin'
        })
    }

    const parsed = schema.safeParse(
        await readBody(event)
    )

    if (!parsed.success) {
        throw createError({
            statusCode: 422,
            statusMessage: 'Invalid administrator details'
        })
    }

    const data = parsed.data

    const createAdmin = db.transaction(() => {

        const existing = db.prepare(`
            SELECT COUNT(*) AS total FROM users
        `).get() as { total: number }

        if (existing.total > 0) {
            throw createError({
                statusCode: 409,
                statusMessage: 'Initial setup already completed'
            })
        }

        const result = db.prepare(`
            INSERT INTO users (
                name,
                email,
                password_hash,
                role
            )
            VALUES (?, ?, ?, 'admin')
        `).run(
            data.name,
            data.email.toLowerCase(),
            hashPassword(data.password)
        )

        const userId = Number(result.lastInsertRowid)

        writeAudit(
            userId,
            'ADMIN_CREATED',
            'user',
            String(userId),
            null,
            { role: 'admin' }
        )

        return userId
    })

    return {
        ok: true,
        user_id: createAdmin.immediate(),
        message: 'Administrator created successfully'
    }
})
