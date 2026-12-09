
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const file = join(
    process.env.DATA_DIR || join(process.cwd(), '.data'),
    'financial_data.json'
)

export function getFinancialData() {

    if (!existsSync(file)) {

        throw createError({

            statusCode: 503,

            statusMessage:
                'Financial data has not been imported'

        })

    }

    return JSON.parse(
        readFileSync(file, 'utf8')
    )

}

export function getFinancialProduct(productId: string) {

    const data = getFinancialData()

    const product = data.products.find(
        (p: any) => String(p.product_id) === productId
    )

    if (!product) {

        throw createError({

            statusCode: 404,

            statusMessage: 'Product not found'

        })

    }

    return product

}
