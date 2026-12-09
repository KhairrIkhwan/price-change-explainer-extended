import db from '../../utils/db'
export default defineEventHandler(()=>({needsAdmin: (db.prepare('SELECT COUNT(*) AS n FROM users').get() as {n:number}).n===0}))
