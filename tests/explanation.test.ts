import { describe, it, expect } from 'vitest'
import { buildExplanation, renderExplanation } from '../server/utils/explanation'
const result = {
  product_description: 'Synthetic product', historical_cost: '10', current_sap_cost: '12', recosted_cost: '13', baseline_verified: true,
  components: [{ material_id: 'M1', description: 'Screw', historical_cost: '10', current_cost: '12', recosted_cost: '13', baseline_verified: true, applied_submissions: [{ submission_id: 1, supplier_id: 'S1', supplier_name: 'Synthetic supplier', effective_date: '2026-12-01', reason: 'testing reason', previous_unit_myr: '0.1', new_unit_myr: '0.2' }] }]
}
const historical = [{component_id:'M1', historical_cost:'10',current_cost:'12',supplier_evidence:{partial_evidence:[{vendor_name:'Synthetic supplier',reason:'Higher steel costs',effective_date:'2026-01-01',supplier_source:{source_file:'fictional.xlsx',source_sheet:'Prices',source_row:7}}]}}]
describe('Grounded procurement explanation', () => {
  it('separates the two cost changes', () => { const s=renderExplanation(buildExplanation(result,historical)); expect(s).toContain('Historical change +2.0000'); expect(s).toContain('additional approved-price impact +1.0000') })
  it('retains partial evidence and source', () => { const s=renderExplanation(buildExplanation(result,historical)); expect(s).toContain('Higher steel costs'); expect(s).toContain('partial match; cause not confirmed'); expect(s).toContain('fictional.xlsx / Prices / row 7') })
  it('flags vague reasons and preserves submission ID', () => { const s=renderExplanation(buildExplanation(result,historical)); expect(s).toContain('submission #1'); expect(s).toContain('testing reason'); expect(s).toContain('too vague') })
  it('does not invent missing reasons', () => { expect(renderExplanation(buildExplanation(result,[]))).toContain('No uniquely matched FY2026 supplier reason') })
  it('rejects unknown AI references', () => { expect(()=>renderExplanation(buildExplanation(result,historical),['C99'])).toThrow() })
  it('rejects omissions and duplicates', () => { const p=buildExplanation(result,historical); expect(()=>renderExplanation(p,[])).toThrow(); expect(()=>renderExplanation(p,['C1','C1'])).toThrow() })
  it('accepts a complete validated AI ranking', () => { const p=buildExplanation(result,historical); expect(renderExplanation(p,['C1'])).toBe(renderExplanation(p)) })
  it('does not guess when imported historical matches are ambiguous', () => { expect(renderExplanation(buildExplanation(result,[...historical,...historical]))).toContain('No uniquely matched') })
})
