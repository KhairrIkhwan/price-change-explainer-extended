
import { z } from 'zod'

import { requireUser } from '../../utils/auth'

import { recostProduct } from '../../utils/recost'

const schema = z.object({

    product_id:
        z.string().min(1).max(30),

    as_of:
        z.string().date()

})

export default defineEventHandler((event) => {

    requireUser(event, ['procurement'])

    const parsed = schema.safeParse(

        getQuery(event)

    )

    if (!parsed.success) {

        throw createError({

            statusCode: 422,

            statusMessage:
                'Invalid product or analysis date'

        })

    }

    return recostProduct(

        parsed.data.product_id,

        parsed.data.as_of

    )

})
