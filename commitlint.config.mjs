// Conventional Commits de Cartio: tipo en inglés; scope y descripción en español (CONTRIBUTING.md).
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [2, 'always', ['feat', 'fix', 'docs', 'refactor', 'test', 'chore', 'revert']],
    'header-max-length': [2, 'always', 72],
    'subject-case': [0], // permite siglas en español: QR, JWT, RN-02
    'subject-full-stop': [2, 'never', '.'],
  },
};
