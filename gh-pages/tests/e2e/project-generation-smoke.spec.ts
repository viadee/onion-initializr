import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import AdmZip from 'adm-zip';

type Framework = 'Lit' | 'React' | 'Angular' | 'Vue' | 'Vanilla';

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
      await configureOnionProject(page, framework);

      const archivePath = await downloadProject(page);
      const projectPath = extractProject(archivePath);
      verifyProjectStructure(projectPath, framework);
    });
  }

  async function configureOnionProject(page: Page, framework: Framework) {
    await page.getByRole('button', { name: 'Try Online Now' }).first().click();
    await page.getByRole('button', { name: 'Skip Tutorial' }).click();
    await page.fill(
      'input.text-input[placeholder="Enter Project name"]',
      `test-${framework.toLowerCase()}-project`
    );

    await page.getByRole('textbox', { name: 'Entity' }).click();
    await page.getByRole('textbox', { name: 'Entity' }).fill('Supplier');
    await page.getByRole('button', { name: 'Add Entity' }).click();
    await page
      .getByRole('textbox', { name: 'Domain Service' })
      .fill('Procurement');
    await page.getByRole('textbox', { name: 'Domain Service' }).click();
    await page
      .getByRole('textbox', { name: 'Domain Service' })
      .fill('ProcurementService');
    await page.getByRole('button', { name: 'Add Domain Service' }).click();
    await page.getByRole('textbox', { name: 'Application Service' }).click();
    await page
      .getByRole('textbox', { name: 'Application Service' })
      .fill('SupplierAppService');
    await page.getByRole('button', { name: 'Add Application Service' }).click();

    if (framework !== 'React') {
      const frameworkButton = page
        .locator(
          `button.framework-btn:has(span:text("${framework.toLowerCase()}"))`
        )
        .first();
      await expect(frameworkButton).toBeVisible({ timeout: 10000 });
      await frameworkButton.click();
    }

    await page.waitForTimeout(1000);
  }

  async function downloadProject(page: Page): Promise<string> {
    const downloadEvent = page.waitForEvent('download', { timeout: 300000 });
    await page.click('#generate');
    const download = await downloadEvent;
    const archivePath = path.join(tempDir, await download.suggestedFilename());
    await download.saveAs(archivePath);

    expect(fs.existsSync(archivePath)).toBe(true);
    expect(fs.statSync(archivePath).size).toBeGreaterThan(0);
    return archivePath;
  }

  function extractProject(archivePath: string): string {
    const extractDir = path.join(tempDir, 'extracted');
    fs.mkdirSync(extractDir, { recursive: true });
    new AdmZip(archivePath).extractAllTo(extractDir, true);

    if (fs.existsSync(path.join(extractDir, 'package.json'))) {
      return extractDir;
    }

    const projectDir = fs.readdirSync(extractDir).find(item => {
      const itemPath = path.join(extractDir, item);
      return (
        fs.statSync(itemPath).isDirectory() &&
        fs.existsSync(path.join(itemPath, 'package.json'))
      );
    });

    expect(
      projectDir,
      'ZIP should contain a project with package.json'
    ).toBeDefined();
    return path.join(extractDir, projectDir!);
  }

  function verifyProjectStructure(projectPath: string, framework: Framework) {
    for (const dir of [
      'src',
      'src/domain',
      'src/application',
      'src/infrastructure',
    ]) {
      const dirPath = path.join(projectPath, dir);
      expect(fs.existsSync(dirPath), `Expected directory ${dir}`).toBe(true);
      expect(fs.statSync(dirPath).isDirectory()).toBe(true);
    }

    const packageJsonPath = path.join(projectPath, 'package.json');
    expect(fs.existsSync(packageJsonPath)).toBe(true);
    const packageJson = JSON.parse(
      fs.readFileSync(packageJsonPath, 'utf8')
    ) as {
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(packageJson.scripts).toBeDefined();

    if (framework !== 'Vanilla') {
      expect(
        packageJson.scripts?.dev || packageJson.scripts?.start
      ).toBeDefined();
    }

    const allDependencies = {
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
    };

    switch (framework) {
      case 'Lit':
        expect(
          fs.existsSync(
            path.join(projectPath, 'src/infrastructure/presentation/App.ts')
          )
        ).toBe(true);
        expect(allDependencies).toHaveProperty('lit');
        break;
      case 'React':
        expect(allDependencies).toHaveProperty('react');
        break;
      case 'Angular':
        expect(fs.existsSync(path.join(projectPath, 'angular.json'))).toBe(
          true
        );
        expect(allDependencies).toHaveProperty('@angular/core');
        break;
      case 'Vue':
        for (const file of [
          'src/main.ts',
          'src/assets/vue.svg',
          'src/infrastructure/presentation/App.vue',
          'vite.config.ts',
        ]) {
          expect(
            fs.existsSync(path.join(projectPath, file)),
            `Expected file ${file}`
          ).toBe(true);
        }
        expect(allDependencies).toHaveProperty('vue');
        break;
      case 'Vanilla':
        expect(allDependencies).not.toHaveProperty('react');
        expect(allDependencies).not.toHaveProperty('vue');
        expect(allDependencies).not.toHaveProperty('@angular/core');
        expect(allDependencies).not.toHaveProperty('lit');
        break;
    }
  }
});
