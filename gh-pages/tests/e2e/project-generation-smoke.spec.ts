import { test, type BrowserContext, type Page } from '@playwright/test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  configureOnionProject,
  downloadProject,
  extractProject,
  verifyProjectStructure,
  type Framework,
} from './helpers/project-generation';

const frameworks: Framework[] = ['Lit', 'React', 'Angular', 'Vue', 'Vanilla'];

test.describe('Project generation smoke tests', () => {
  let context: BrowserContext | undefined;
  let page: Page;
  let tempDir: string;

  test.setTimeout(600000);

  test.beforeEach(async ({ browser }) => {
    context = await browser.newContext({ acceptDownloads: true });
    page = await context.newPage();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onion-generation-smoke-'));

    await page.goto('http://localhost:4200/onion-initializr/home');
  });

  test.afterEach(async () => {
    await context?.close();
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  for (const framework of frameworks) {
    test(`generates and downloads a valid ${framework} project`, async () => {
      await configureOnionProject(
        page,
        `test-${framework.toLowerCase()}-project`,
        framework
      );

      const archivePath = await downloadProject(page, tempDir);
      const projectPath = extractProject(archivePath, tempDir);
      verifyProjectStructure(projectPath, framework);
    });
  }
});
