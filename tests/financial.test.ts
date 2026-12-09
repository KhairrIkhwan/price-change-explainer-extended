
import { describe, it, expect } from 'vitest'
import Decimal from 'decimal.js'

describe('Financial calculations', () => {

    it('preserves decimal precision', () => {

        const result = new Decimal('0.1')
            .plus('0.2')

        expect(result.toString()).toBe('0.3')

    })

    it('normalises prices quoted per 1 unit', () => {

        const result = new Decimal('15.50')
            .div(1)

        expect(result.toFixed(4)).toBe('15.5000')

    })

    it('normalises prices quoted per 100 units', () => {

        const result = new Decimal('15.50')
            .div(100)

        expect(result.toFixed(4)).toBe('0.1550')

    })

    it('normalises prices quoted per 1000 units', () => {

        const result = new Decimal('15.50')
            .div(1000)

        expect(result.toFixed(4)).toBe('0.0155')

    })

    it('calculates material cost difference', () => {

        const historical = new Decimal('45.6603')
        const current = new Decimal('48.1082')

        expect(
            current.minus(historical).toFixed(4)
        ).toBe('2.4479')

    })

    it('calculates approved supplier cost contribution', () => {

        const current = new Decimal('0.1874')
        const updated = new Decimal('0.7440')

        expect(
            updated.minus(current).toFixed(4)
        ).toBe('0.5566')

    })

    it('reconciles the updated product cost', () => {

        const current = new Decimal('48.1082')
        const contribution = new Decimal('0.5566')

        expect(
            current.plus(contribution).toFixed(4)
        ).toBe('48.6648')

    })

    it('handles foreign currency conversion', () => {

        const price = new Decimal('0.13')
        const exchangeRate = new Decimal('5.02')

        expect(
            price.mul(exchangeRate).toFixed(4)
        ).toBe('0.6526')

    })

})
