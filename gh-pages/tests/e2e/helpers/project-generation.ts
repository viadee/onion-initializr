import { expect, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import * as fs from 'fs';
import * as path from 'path';

export type Framework = 'Lit' | 'React' | 'Angular' | 'Vue' | 'Vanilla';

type GeneratedPackageJson = {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

export async function configureOnionProject(
  page: Page,
  projectName: string,
  framework: Framework
): Promise<void> {
  await page.getByRole('button', { name: 'Try Online Now' }).first().click();
  await page.getByRole('button', { name: 'Skip Tutorial' }).click();
  await page.fill(
    'input.text-input[placeholder="Enter Project name"]',
    projectName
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

  // React is selected by default in the generator.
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

export async function downloadProject(
  page: Page,
  downloadDir: string
): Promise<string> {
  const downloadEvent = page.waitForEvent('download', { timeout: 300000 });
  await page.click('#generate');
  const download = await downloadEvent;
  const archivePath = path.join(
    downloadDir,
    await download.suggestedFilename()
  );
  await download.saveAs(archivePath);

  expect(fs.existsSync(archivePath)).toBe(true);
  expect(fs.statSync(archivePath).size).toBeGreaterThan(0);
  return archivePath;
}

export function extractProject(
  archivePath: string,
  extractParentDir: string
): string {
  const extractDir = path.join(extractParentDir, 'extracted');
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

export function verifyProjectStructure(
  projectPath: string,
  framework: Framework
): void {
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
  ) as GeneratedPackageJson;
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
    case 'Lit': {
      const appPath = path.join(
        projectPath,
        'src/infrastructure/presentation/App.ts'
      );
      expect(fs.existsSync(appPath)).toBe(true);
      expect(fs.statSync(appPath).isFile()).toBe(true);
      expect(fs.readFileSync(appPath, 'utf8')).toMatch(
        /import\s*\{\s*LitElement\s*,\s*html\s*,\s*css\s*,\s*unsafeCSS\s*\}\s*from\s*['"]lit['"]\s*;/
      );
      expect(allDependencies).toHaveProperty('lit');
      break;
    }
    case 'React': {
      for (const file of ['src/main.tsx', 'src/App.tsx', 'vite.config.ts']) {
        const filePath = path.join(projectPath, file);
        if (fs.existsSync(filePath)) {
          expect(fs.statSync(filePath).isFile()).toBe(true);
        }
      }
      expect(allDependencies).toHaveProperty('react');
      break;
    }
    case 'Angular': {
      expect(fs.existsSync(path.join(projectPath, 'angular.json'))).toBe(true);
      expect(allDependencies).toHaveProperty('@angular/core');
      for (const file of ['src/main.ts', 'src/app']) {
        const filePath = path.join(projectPath, file);
        if (fs.existsSync(filePath)) {
          const stat = fs.statSync(filePath);
          expect(stat.isFile() || stat.isDirectory()).toBe(true);
        }
      }
      break;
    }
    case 'Vue': {
      for (const file of [
        'src/main.ts',
        'src/assets/vue.svg',
        'src/infrastructure/presentation/App.vue',
        'vite.config.ts',
      ]) {
        const filePath = path.join(projectPath, file);
        expect(fs.existsSync(filePath), `Expected file ${file}`).toBe(true);
        expect(fs.statSync(filePath).isFile()).toBe(true);
      }
      expect(allDependencies).toHaveProperty('vue');
      break;
    }
    case 'Vanilla':
      expect(allDependencies).not.toHaveProperty('react');
      expect(allDependencies).not.toHaveProperty('vue');
      expect(allDependencies).not.toHaveProperty('@angular/core');
      expect(allDependencies).not.toHaveProperty('lit');
      break;
  }
}
