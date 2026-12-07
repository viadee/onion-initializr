# ADR-0002: E2E Test Runner

## Context

The project validates its generated applications with end-to-end (E2E) tests. These tests exercise the generator in a real browser and also perform Node.js-side work, including:

- downloading and extracting generated project archives
- inspecting generated files and `package.json` contents
- installing the generated project's dependencies
- starting the generated application and checking that it runs

The test suite uses Playwright browser automation and Node.js APIs in the same test flow.

For example, the tests use Playwright Test's `test.describe()` to group framework tests, `test.beforeEach()` to set them up, `test.setTimeout()` to allow time for project generation, the `{ browser }` fixture to create a browser context, and `expect()` for assertions. In the same tests, Node.js APIs handle files and start generated projects as child processes.

Vitest is used for unit tests in the `gh-pages` and `cli` project. Vitest also offers Browser Mode through a Playwright provider, but that is a separate execution model from Playwright Test. Moving the existing E2E tests to Vitest Browser Mode would require adapting the tests.

## Decision

We will continue to use **Playwright Test** as the runner for E2E tests.

Vitest remains the runner for unit tests. We will not migrate E2E tests to Vitest Browser Mode for now.

## Consequences

### Positive

- The runner matches the tests' use of real-browser interactions and Node.js-side setup and verification.
- Existing Playwright fixtures, browser configuration, web-server lifecycle, retries, and reporting remain available without adapting the E2E tests to a different runner.
- Unit and E2E tests retain clear, purpose-specific runner responsibilities.

### Negative

- The project maintains both Vitest and Playwright Test as development dependencies.
- E2E tests remain slower than unit tests because they generate projects, install dependencies, and start applications.

## Alternatives Considered

### Use Vitest Browser Mode with the Playwright provider for E2E tests

Rejected for the current test cases. Browser Mode is suitable for browser-focused tests, but these tests use Playwright Test runner features such as `test.beforeEach()` and the `{ browser }` fixture, alongside Node.js operations such as reading files and starting child processes. Browser Mode test code runs in the browser, so those Node.js operations would need to be moved into separate Node-side setup or tests. This would require restructuring the current tests.

### Use Vitest as the Node.js runner and Playwright as a browser automation library

Rejected for now. This could be made to work, but would replace existing Playwright Test functionality and require maintaining a custom combination of runner, browser and web-server setup. The added migration and maintenance cost is not justified without evidence of a concrete limitation in Playwright Test.
