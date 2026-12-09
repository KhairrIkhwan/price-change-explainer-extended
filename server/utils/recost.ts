import Decimal from 'decimal.js'
import db from './db'
import { getFinancialData } from './financial'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })
const D = (v: Decimal.Value) => new Decimal(v)
const q4 = (v: Decimal) => v.toDecimalPlaces(4)

export function convertToMYR(amount: Decimal, currency: string, asOf: string, rates: any[]): Decimal {
    if (currency === 'MYR') return amount
    const r = rates.filter(x => x.from_currency === currency && x.to_currency === 'MYR' && x.rate_type === 'M' && x.valid_from <= asOf)
        .sort((a,b) => String(b.valid_from).localeCompare(String(a.valid_from)))[0]
    if (!r) throw new Error(`Missing FX rate for ${currency}`)
    let rate = D(r.exchange_rate)
    if (rate.isZero()) throw new Error(`Invalid FX rate for ${currency}`)
    if (rate.isNegative()) rate = D(1).div(rate.abs())
    const from = D(r.from_factor ?? 1), to = D(r.to_factor ?? 1)
    if (from.lte(0) || to.lte(0)) throw new Error('Invalid FX factors')
    return amount.mul(rate).mul(to).div(from)
}

export function recostProduct(productId: string, asOf: string) {
    const data = getFinancialData()
    const product = data.products.find((p:any) => String(p.product_id) === productId)
    if (!product) throw createError({statusCode:404,statusMessage:'Product not found'})
    if (asOf < data.analysis_date) throw createError({statusCode:422,statusMessage:'Effective date cannot precede SAP snapshot'})
    const approved = db.prepare(`SELECT * FROM submissions WHERE status='approved' AND effective_date<=? ORDER BY effective_date DESC, reviewed_at DESC, id DESC`).all(asOf) as any[]
    const warnings: string[] = []
    const components: any[] = []
    let historicalTotal=D(0), currentTotal=D(0), baselineTotal=D(0), recostedTotal=D(0)
    for (const c of product.components) {
        const materialId=String(c.component_id), qty=D(c.current_quantity ?? 0), historical=D(c.historical_cost ?? 0), current=D(c.current_cost ?? 0)
        const lines=data.costed_bom.filter((r:any)=>String(r.product_id)===productId && String(r.component_id)===materialId && r.unit===c.unit)
        let baseline=D(0), updated=current, status='exact', bound=D(0)
        const applied:any[]=[]
        const selected=new Map<string,any>()
        const candidates=data.price_conditions.filter((p:any)=>String(p.material_id)===materialId && p.valid_from<=data.analysis_date && (!p.valid_to || p.valid_to>=data.analysis_date)).sort((a:any,b:any)=>String(b.valid_from).localeCompare(String(a.valid_from)))
        for (const p of candidates) if (!selected.has(String(p.vendor_id))) selected.set(String(p.vendor_id),p)
        const relevant=approved.filter(s=>String(s.material_id)===materialId)
        try {
            if (!qty.isZero()) {
                if (!lines.length || !selected.size) throw new Error('Missing costed BOM or eligible supplier conditions')
                let sum=D(0), uncertainty=D(0), delta=D(0)
                const tentative:any[]=[]
                for (const [vendorId,p] of selected) {
                    const per=D(p.price_per)
                    if (per.lte(0)) throw new Error('Invalid SAP price basis')
                    const old=convertToMYR(D(p.net_price).div(per),p.currency,data.analysis_date,data.exchange_rates)
                    sum=sum.plus(old)
                    // Net price export has 2 decimal places: half a cent per quoted price basis.
                    uncertainty=uncertainty.plus(convertToMYR(D('0.005').div(per),p.currency,data.analysis_date,data.exchange_rates))
                    const s=relevant.find(r=>String(r.supplier_id)===vendorId)
                    if (s) {
                        const basis=D(s.price_per)
                        if (basis.lte(0)) throw new Error('Invalid submitted price basis')
                        const next=convertToMYR(D(s.price).div(basis),s.currency,asOf,data.exchange_rates)
                        delta=delta.plus(next.minus(old))
                        tentative.push({submission_id:s.id,supplier_id:vendorId,supplier_name:p.vendor_name,effective_date:s.effective_date,reason:s.reason,previous_unit_myr:old.toFixed(6),new_unit_myr:next.toFixed(6)})
                    }
                }
                const count=selected.size, avg=sum.div(count), unitBound=uncertainty.div(count).plus('0.000005')
                let lineQty=D(0), recorded=D(0), estimated=D(0)
                let exact=true
                for (const line of lines) {
                    const lq=D(line.quantity), unit=D(line.unit_cost), ext=D(line.extended_cost)
                    lineQty=lineQty.plus(lq); recorded=recorded.plus(ext)
                    const estimate=q4(avg.mul(lq)); estimated=estimated.plus(estimate)
                    if (!estimate.eq(ext)) exact=false
                    if (avg.minus(unit).abs().gt(unitBound) || unit.mul(lq).minus(ext).abs().gt(D('0.000005').mul(lq.abs()).plus('0.00005'))) throw new Error('SAP baseline is outside export precision bounds')
                }
                baseline=estimated; bound=unitBound.mul(qty.abs())
                if (!lineQty.eq(qty) || !recorded.eq(current)) throw new Error('Costed BOM totals do not match imported component totals')
                status=exact?'exact':'within_export_precision'
                // Use recorded extended costs as anchor, and estimate only the change in supplier average.
                if (tentative.length) {
                    updated=lines.reduce((total:Decimal,line:any)=>total.plus(q4(D(line.extended_cost).plus(delta.div(count).mul(D(line.quantity))))),D(0))
                    applied.push(...tentative)
                }
                for (const s of relevant) if (!selected.has(String(s.supplier_id))) warnings.push(`Material ${materialId}: submission #${s.id} has no eligible SAP supplier condition; not applied.`)
            } else if (!current.isZero()) throw new Error('Zero quantity with nonzero SAP cost')
        } catch (e:any) {
            status='unverified'; updated=current; applied.length=0
            warnings.push(`Material ${materialId}: ${e.message}. Approved prices not applied.`)
        }
        historicalTotal=historicalTotal.plus(historical); currentTotal=currentTotal.plus(current); baselineTotal=baselineTotal.plus(baseline); recostedTotal=recostedTotal.plus(updated)
        components.push({material_id:materialId,description:c.component_description,quantity:qty.toString(),historical_cost:historical.toFixed(4),current_cost:current.toFixed(4),calculated_baseline:baseline.toFixed(4),recosted_cost:updated.toFixed(4),difference_from_sap:updated.minus(current).toFixed(4),difference_from_historical:updated.minus(historical).toFixed(4),baseline_verified:status!=='unverified',baseline_status:status,export_precision_bound:bound.toString(),applied_submissions:applied,historical_sources:c.historical_sources,current_sources:c.current_sources})
    }
    const exact=components.filter(c=>c.baseline_status==='exact').length
    const within=components.filter(c=>c.baseline_status==='within_export_precision').length
    const verified=components.every(c=>c.baseline_verified)
    return {product_id:productId,product_description:product.product_description,as_of:asOf,snapshot_date:data.analysis_date,currency:'MYR',historical_cost:historicalTotal.toFixed(4),current_sap_cost:currentTotal.toFixed(4),calculated_baseline:baselineTotal.toFixed(4),recosted_cost:recostedTotal.toFixed(4),difference_from_sap:recostedTotal.minus(currentTotal).toFixed(4),difference_from_historical:recostedTotal.minus(historicalTotal).toFixed(4),baseline_verified:verified,baseline_status:!verified?'unverified':within?'within_export_precision':'exact',exact_component_count:exact,precision_component_count:within,applied_submission_count:components.reduce((sum,c)=>sum+c.applied_submissions.length,0),components,warnings:[...warnings, ...(within? [`${within} component groups reconcile within export precision, not exactly. Re-costed values are estimates anchored to recorded SAP costs.`]:[])]}
}
