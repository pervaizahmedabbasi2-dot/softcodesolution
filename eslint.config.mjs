import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**',
      'frontend/**',
      'android/**',
      'ios/**',
      'node_modules/**',
      'backend/**',
      'scripts/**',
      'tests/**',
      'server.js',
      'capacitor.config.ts'
    ]
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
