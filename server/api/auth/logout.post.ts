import {
    getCurrentUser,
    destroySession
} from '../../utils/auth'

import { writeAudit } from '../../utils/audit'

export default defineEventHandler((event) => {

    const user = getCurrentUser(event)

    if (user) {
        writeAudit(
            user.id,
            'LOGOUT',
            'user',
            String(user.id)
        )
    }

    destroySession(event)

    return { ok: true }
})