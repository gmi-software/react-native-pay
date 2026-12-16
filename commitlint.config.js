/** @type {import('@commitlint/types').UserConfig} */
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Subjects often start with a product name: "feat(ios): Apple Pay button
    // card art". The default rule rejects those as sentence case.
    'subject-case': [0],
    // Bodies hold links and squash-merged pull request descriptions.
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
}
