import db from '../../utils/db'
import { requireUser } from '../../utils/auth'
export default defineEventHandler(event => {
 const user = requireUser(event)
 const suppliers = user.role === 'admin' ? db.prepare('SELECT * FROM suppliers ORDER BY name').all() : []
 const users = user.role === 'admin' ? db.prepare('SELECT id,name,email,role,supplier_id,active FROM users ORDER BY id').all() : []
 const items = user.role === 'supplier' ? db.prepare('SELECT m.* FROM materials m JOIN supplier_items s ON s.material_id=m.id WHERE s.supplier_id=? ORDER BY m.id').all(user.supplier_id) : []
 const query = `SELECT s.*,m.description,v.name AS supplier_name FROM submissions s JOIN materials m ON m.id=s.material_id JOIN suppliers v ON v.id=s.supplier_id`
 const submissions = user.role === 'supplier' ? db.prepare(query+' WHERE s.supplier_id=? ORDER BY s.id DESC').all(user.supplier_id) : user.role === 'procurement' ? db.prepare(query+" WHERE s.status='approved' ORDER BY s.id DESC").all() : user.role === 'item_manager' ? db.prepare(query+' ORDER BY s.id DESC').all() : []
 return {user,suppliers,users,items,submissions}
})
