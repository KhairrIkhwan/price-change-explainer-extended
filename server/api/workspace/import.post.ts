import { readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { parse } from 'csv-parse/sync'
import db from '../../utils/db'
import { requireUser } from '../../utils/auth'
import { writeAudit } from '../../utils/audit'

function required(value: string | undefined, field: string): string {
    const cleaned = value?.trim()
    if (!cleaned) throw new Error(`Missing ${field}`)
    return cleaned
}

function id(value: string | undefined): string {
    const cleaned = required(value, 'ID')
    if (!/^\d+$/.test(cleaned)) throw new Error('Invalid numeric ID')
    return cleaned.replace(/^0+(?=\d)/, '')
}

function table(path: string, delimiter: string, first: string): string[][] {
    const rows: string[][] = parse(readFileSync(path, 'utf8'), {
        delimiter, bom: true, relax_column_count: true,
        skip_empty_lines: true, relax_quotes: true
    })
    const start = rows.findIndex(r => r[0]?.trim() === first)
    if (start < 0) throw new Error('Missing header')
    const records = rows.slice(start + 1).filter(r => /^\d+$/.test(r[0]?.trim() || ''))
    if (!records.length) throw new Error('No data records')
    return records
}

export default defineEventHandler(event => {
    const u = requireUser(event, ['admin'])
    const origin = getHeader(event, 'origin')
    const host = getHeader(event, 'host')
    if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
        throw createError({ statusCode: 403, statusMessage: 'Invalid origin' })
    }
    const folder = resolve(process.env.SAP_EXPORT_DIR || '../Capstone1_student/exports')
    let vendors: { id: string; name: string }[]
    let materials: { id: string; description: string; unit: string }[]
    let conditions: { supplier: string; material: string }[]
    try {
        vendors = table(join(folder, 'SE16_LFA1.txt'), '\t', 'LIFNR').map(r => ({
            id: id(r[0]), name: required(r[1], 'supplier name')
        }))
        materials = table(join(folder, 'SE16_MARA.txt'), '\t', 'MATNR').map(r => ({
            id: id(r[0]), description: required(r[3], 'material description'), unit: required(r[4], 'unit')
        }))
        conditions = table(join(folder, 'SAP_EXPORT_PRICE_CONDITIONS.csv'), ';', 'Vendor').map(r => ({
            supplier: id(r[0]), material: id(r[2])
        }))
    } catch {
        throw createError({ statusCode: 422, statusMessage: 'Missing or invalid SAP export data; check SAP_EXPORT_DIR and required columns' })
    }
    return db.transaction(() => {
        const v = db.prepare('INSERT INTO suppliers(id,name) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name')
        for (const r of vendors) v.run(r.id, r.name)
        const m = db.prepare('INSERT INTO materials(id,description,unit) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET description=excluded.description,unit=excluded.unit')
        for (const r of materials) m.run(r.id, r.description, r.unit)
        const a = db.prepare('INSERT OR IGNORE INTO supplier_items(supplier_id,material_id) VALUES(?,?)')
        const supplierExists = db.prepare('SELECT id FROM suppliers WHERE id=?')
        const materialExists = db.prepare('SELECT id FROM materials WHERE id=?')
        const unknown: string[] = []
        for (const r of conditions) {
            if (!supplierExists.get(r.supplier) || !materialExists.get(r.material)) {
                unknown.push(`${r.supplier}/${r.material}`)
                continue
            }
            a.run(r.supplier, r.material)
        }
        writeAudit(u.id, 'SAP_IMPORT', 'catalog', null, null, { vendors: vendors.length, materials: materials.length, unknown })
        return { ok: true, vendors: vendors.length, materials: materials.length, unknown }
    }).immediate()
})
