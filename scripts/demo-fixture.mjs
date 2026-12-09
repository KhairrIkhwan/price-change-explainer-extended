import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const snapshot = '2026-12-01'
export const product = '200007'
export const supplier = '900001'
export const material = '100044'
export const supplierReason = 'Higher freight charges documented in the revised quote.'

export async function writeDemoFixture(directory) {
  const vendor = { id: supplier, name: 'Fictional Freight Components' }
  const item = { id: material, description: 'Heating assembly', unit: 'EA' }
  const component = {
    component_id: material, component_description: item.description, unit: item.unit,
    historical_quantity: '1', current_quantity: '1', historical_cost: '45.6603', current_cost: '48.1082',
    historical_sources: [{ source_file: 'synthetic-costed-fy2025.csv', source_row: 2 }],
    current_sources: [{ source_file: 'synthetic-costed-fy2026.csv', source_row: 2 }]
  }
  const exportsDir = join(directory, 'sap')
  await mkdir(exportsDir, { recursive: true })
  await Promise.all([
    writeFile(join(exportsDir, 'SE16_LFA1.txt'), `LIFNR\tNAME\n${vendor.id}\t${vendor.name}\n`),
    writeFile(join(exportsDir, 'SE16_MARA.txt'), `MATNR\tTYPE\tGROUP\tDESCRIPTION\tUNIT\n${item.id}\tROH\t01\t${item.description}\tEA\n`),
    writeFile(join(exportsDir, 'SAP_EXPORT_PRICE_CONDITIONS.csv'), `Vendor;Description;Material\n${vendor.id};${vendor.name};${item.id}\n`),
    writeFile(join(directory, 'financial_data.json'), JSON.stringify({
      schema_version: 1, analysis_date: snapshot, imported_at: new Date().toISOString(),
      products: [{ product_id: product, product_description: 'Fictional steam iron', components: [component] }],
      bom: [],
      costed_bom: [{ product_id: product, component_id: material, unit: 'EA', quantity: '1', unit_cost: '48.10820', extended_cost: '48.1082', currency: 'MYR' }],
      price_conditions: [{ material_id: material, vendor_id: supplier, vendor_name: vendor.name, valid_from: '2026-01-01', valid_to: '2026-12-31', net_price: '48108.20', price_per: 1000, currency: 'MYR', unit: 'EA' }],
      exchange_rates: [], vendors: [vendor], materials: [item]
    }))
  ])
}
