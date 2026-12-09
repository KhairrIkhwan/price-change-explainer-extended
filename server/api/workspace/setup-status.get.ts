import db from '../../utils/db'

export default defineEventHandler(() => ({
    needsAdmin: !db.prepare('SELECT 1 FROM users LIMIT 1').get(),
    terminalSetup: process.env.PCE_TERMINAL_SETUP === 'true'
}))
