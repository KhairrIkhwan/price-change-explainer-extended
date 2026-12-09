import { requireUser } from '../../utils/auth'

export default defineEventHandler((event) => {
    return {
        ok: true,
        user: requireUser(event)
    }
})