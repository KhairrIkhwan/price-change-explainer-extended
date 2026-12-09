
import { createConfigForNuxt } from '@nuxt/eslint-config/flat'

export default createConfigForNuxt({

    features: {
        stylistic: false
    }

}).append({

    name: 'project/ignored-files',

    ignores: [
        '**/node_modules/**',
        '**/.nuxt/**',
        '**/.output/**',
        '**/.data/**',
        '**/.venv/**',
        '**/backups/**',
        '**/logs/**',
        '**/dist/**',
        '**/coverage/**',
        '**/test-results/**',
        '**/playwright-report/**'
    ]

}, {

    name: 'project/typescript-policy',

    files: [
        '**/*.ts',
        '**/*.vue'
    ],

    rules: {

        // Existing dynamic API responses and imported
        // financial records require gradual typing.
        '@typescript-eslint/no-explicit-any': 'warn'

    }

}, {

    name: 'project/test-script-policy',

    files: [
        'scripts/api-regression.mjs',
        'scripts/browser-regression.mjs'
    ],

    rules: {

        // Allow intentional empty catch blocks
        // in regression test scripts.
        'no-empty': [
            'error',
            {
                allowEmptyCatch: true
            }
        ]

    }

})
