import db from '../utils/db'

export default defineEventHandler((event) => {
    try {
        db.prepare('SELECT 1').get()

        return {
            ok: true,
            application: 'Price Change Explainer Extended',
            backend: 'running',
            database: 'SQLite',
            database_status: 'connected'
        }
    } catch {
        setResponseStatus(event, 503)

        return {
            ok: false,
            database_status: 'unavailable'
        }
    }
})