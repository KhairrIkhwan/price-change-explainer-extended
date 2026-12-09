
<script setup lang="ts">

import { ref, onMounted } from 'vue'
import { $fetch } from 'ofetch'

const products = ref<any[]>([])

const productId = ref('')

const asOf = ref('2026-12-01')

const result = ref<any>(null)

const explanation = ref<any>(null)

const busy = ref(false)

const error = ref('')

const consent = ref(false)

async function loadProducts() {

    try {

        const data = await $fetch<any>(

            '/api/procurement/products'

        )

        products.value = data.products

        asOf.value = data.analysis_date

        if (products.value.length) {

            productId.value = String(

                products.value[0].product_id

            )

        }

    } catch (e: any) {

        error.value =

            e.data?.statusMessage ||

            e.message

    }

}

async function analyse() {

    busy.value = true

    error.value = ''

    result.value = null

    explanation.value = null

    try {

        result.value = await $fetch(

            '/api/procurement/recost',

            {

                query: {

                    product_id: productId.value,

                    as_of: asOf.value

                }

            }

        )

    } catch (e: any) {

        error.value =

            e.data?.statusMessage ||

            e.message

    } finally {

        busy.value = false

    }

}

async function explain(useAI: boolean) {

    if (!result.value) return

    busy.value = true

    error.value = ''

    explanation.value = null

    try {

        explanation.value = await $fetch(

            '/api/procurement/explain',

            {

                method: 'POST',

                body: {

                    product_id:
                        result.value.product_id,

                    as_of: result.value.as_of,

                    use_ai: useAI

                }

            }

        )

    } catch (e: any) {

        error.value =

            e.data?.statusMessage ||

            e.message

    } finally {

        busy.value = false

    }

}

onMounted(loadProducts)

</script>

<template>

    <div class="procurement-analysis">

        <section>

            <h2>Procurement Cost Analysis</h2>

        <p>

            Compare FY2025 historical costs,
            current SAP costing and approved
            supplier price adjustments.

        </p>

        <p
v-if="error"
           class="error"
           role="alert">

            {{ error }}

        </p>

        <form
            class="fields"
            @submit.prevent="analyse">

            <label>

                Finished product

                <select
                    v-model="productId"
                    required>

                    <option
                        v-for="p in products"
                        :key="p.product_id"
                        :value="String(p.product_id)">

                        {{ p.product_id }} ·
                        {{ p.product_description }}

                    </option>

                </select>

            </label>

            <label>

                Effective date

                <input
                    v-model="asOf"
                    type="date"
                    required>

            </label>

            <button :disabled="busy || !productId">

                {{ busy ? 'Processing...' :
                    'Analyse product' }}

            </button>

        </form>

    </section>

    <template v-if="result">

        <section>

            <h2>{{ result.product_description }}</h2>

            <p>Analysis date: {{ result.as_of }}</p>

            <div class="cost-grid">

                <article>

                    <small>Historical FY2025</small>

                    <h2>
                        RM {{ result.historical_cost }}
                    </h2>

                </article>

                <article>

                    <small>Current SAP FY2026</small>

                    <h2>
                        RM {{ result.current_sap_cost }}
                    </h2>

                </article>

                <article>

                    <small>Re-costed material cost</small>

                    <h2>
                        RM {{ result.recosted_cost }}
                    </h2>

                </article>

                <article>

                    <small>Difference from SAP</small>

                    <h2>
                        RM {{ result.difference_from_sap }}
                    </h2>

                </article>

            </div>

            <p
:class="result.baseline_verified
                ? 'success' : 'error'">

                SAP baseline:

                {{ result.baseline_verified
                    ? 'Verified'
                    : 'Requires reconciliation' }}

            </p>

            <p>

                Applied supplier submissions:

                {{ result.applied_submission_count }}

            </p>

            <details v-if="result.warnings.length">

                <summary>

                    View reconciliation warnings
                    ({{ result.warnings.length }})

                </summary>

                <p
v-for="warning in result.warnings"
                   :key="warning">

                    {{ warning }}

                </p>

            </details>

        </section>

        <section>

            <h2>Component Cost Breakdown</h2>

            <div class="table">

                <table>

                    <thead>

                        <tr>

                            <th>Material</th>

                            <th>Description</th>

                            <th>FY2025</th>

                            <th>SAP</th>

                            <th>Re-costed</th>

                            <th>Difference</th>

                            <th>Baseline</th>

                        </tr>

                    </thead>

                    <tbody>

                        <tr
v-for="(c,index)
                            in result.components"
                            :key="index">

                            <td>{{ c.material_id }}</td>

                            <td>{{ c.description }}</td>

                            <td>{{ c.historical_cost }}</td>

                            <td>{{ c.current_cost }}</td>

                            <td>{{ c.recosted_cost }}</td>

                            <td>{{ c.difference_from_sap }}</td>

                            <td>

                                {{ c.baseline_verified
                                    ? 'Verified'
                                    : 'Review' }}

                            </td>

                        </tr>

                    </tbody>

                </table>

            </div>

        </section>

        <section>

            <h2>Applied Supplier Prices</h2>

            <div
v-for="(c, index) in result.components"
                :key="index">

                <article
                    v-for="s in c.applied_submissions"
                    :key="s.submission_id"
                    class="record">

                    <h3>

                        {{ c.material_id }}

                        · {{ c.description }}

                    </h3>

                    <p>

                        Supplier: {{ s.supplier_name }}

                    </p>

                    <p>

                        Submission #{{ s.submission_id }}

                        · Effective {{ s.effective_date }}

                    </p>

                    <p>Original reason: {{ s.reason }}</p>

                    <p>

                        Previous unit price:

                        RM {{ s.previous_unit_myr }}

                    </p>

                    <p>

                        New unit price:

                        RM {{ s.new_unit_myr }}

                    </p>

                </article>

            </div>

            <p v-if="!result.applied_submission_count">

                No approved prices were applied.
                Check product membership, effective
                dates and SAP baseline warnings.

            </p>

        </section>

        <section>

            <h2>Cost Explanation</h2>

            <button

                :disabled="busy"

                @click="explain(false)">

                Generate local explanation

            </button>

            <label class="consent">

                <input

                    v-model="consent"

                    type="checkbox">

                I am authorised to send this
                information to the AI provider.

            </label>

            <button

                :disabled="busy || !consent"

                @click="explain(true)">

                Generate AI-assisted explanation

            </button>

            <article v-if="explanation">

                <p>

                    Mode: {{ explanation.mode }}

                </p>

                <p>{{ explanation.summary }}</p>

                <p v-if="explanation.fallback_reason">

                    {{ explanation.fallback_reason }}

                </p>

                <div

                    v-for="s in (
                        explanation.selected_evidence ??
                        explanation.evidence
                    )"

                    :key="s.submission_id"

                    class="record">

                    <strong>

                        {{ s.description }}

                    </strong>

                    <p>{{ s.supplier_name }}</p>

                    <p>{{ s.effective_date }}</p>

                    <p>{{ s.reason }}</p>

                    <small>

                        Source: Submission

                        #{{ s.submission_id }}

                    </small>

                </div>

            </article>

        </section>

    </template>

    </div>

</template>

<style scoped>

.cost-grid {

    display: grid;

    grid-template-columns:
        repeat(auto-fit, minmax(200px, 1fr));

    gap: 16px;

}

.cost-grid article {

    background: #f8fafc;

    padding: 18px;

    border: 1px solid #cbd5e1;

    border-radius: 10px;

}

.cost-grid small {

    color: #475569;

}

.consent {

    display: flex;

    align-items: center;

    margin: 18px 0;

    font-weight: 400;

}

</style>
