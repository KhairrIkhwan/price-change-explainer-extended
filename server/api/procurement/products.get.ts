
import { requireUser } from '../../utils/auth'

import {
    getFinancialData
} from '../../utils/financial'

export default defineEventHandler((event) => {

    requireUser(event, ['procurement'])

    const data = getFinancialData()

    return {

        analysis_date: data.analysis_date,

        products: data.products.map((p: any) => ({

            product_id: p.product_id,

            product_description:
                p.product_description

        }))

    }

})
