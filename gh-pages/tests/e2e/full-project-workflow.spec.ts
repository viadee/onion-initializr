import { test, expect, Page, type BrowserContext } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { exec, execFile, spawn, type ChildProcess } from 'child_process';
import { promisify } from 'util';
import {
  configureOnionProject,
  downloadProject,
  extractProject,
  verifyProjectStructure,
} from './helpers/project-generation';

const execAsync = promisify(exec);

class ProjectRunner {
  /** Detects typical startup messages in the development server's standard output.
      A match is used as a signal that startup has succeeded.*/
  private static isStartupMessage(data: string): boolean {
    return (
      data.includes('Local:') ||
      data.includes('localhost') ||
      data.includes('ready') ||
      data.includes('compiled') ||
      data.includes('serve')
    );
  }

  // Detects error message in the development server's standard error output.
  private static isErrorMessage(data: string): boolean {
    return data.includes('Error:') || data.includes('EADDRINUSE');
  }

  //Starts the generated project using the specified command in its directory and watches the process output
  static startProject(
    projectPath: string,
    command: string
  ): Promise<ChildProcess> {
    console.log(`Starting project with command: ${command}`);

    return new Promise<ChildProcess>((resolve, reject) => {
      const child = spawn(command, {
        cwd: projectPath,
        shell: true,
        detached: process.platform !== 'win32',
      });

      let hasStarted = false;
      let settled = false;

      const cleanup = async () => {
        clearTimeout(startupTimeout);
        if (child.pid !== undefined) {
          await ProjectRunner.stopProject(child);
        }
      };

      const handleSuccess = () => {
        if (!hasStarted) {
          hasStarted = true;
          setTimeout(() => {
            if (!settled) {
              settled = true;
              clearTimeout(startupTimeout);
              resolve(child);
            }
          }, 2000);
        }
      };

      const handleError = (message: string) => {
        if (!hasStarted && !settled) {
          settled = true;
          cleanup().then(
            () => reject(new Error(message)),
            error => reject(error)
          );
        }
      };

      const startupTimeout = setTimeout(() => {
        handleError('Project failed to start within timeout');
      }, 45000);

      // Listen for startup messages in the project's standard output.
      child.stdout?.setEncoding('utf8');
      child.stdout?.on('data', (data: string) => {
        console.log('Project stdout:', data);
        if (ProjectRunner.isStartupMessage(data)) {
          handleSuccess();
        }
      });

      // Listen for error messages in the project's standard error output.
      child.stderr?.setEncoding('utf8');
      child.stderr?.on('data', (data: string) => {
        console.log('Project stderr:', data);
        if (ProjectRunner.isErrorMessage(data)) {
          handleError(`Project startup failed: ${data}`);
        }
      });

      // Handle process exit and error events to ensure proper cleanup and resolution of the promise.
      child.on('exit', code => {
        clearTimeout(startupTimeout);
        if (!hasStarted && !settled) {
          settled = true;
          reject(new Error(`Project exited before startup with code ${code}`));
        } else if (hasStarted && !settled) {
          settled = true;
          resolve(child);
        }
      });

      child.on('error', error => {
        clearTimeout(startupTimeout);
        if (!settled) {
          settled = true;
          reject(error);
        }
      });
    });
  }

  //Stops the project process and its child processes, ensuring proper cleanup.
  static async stopProject(child: ChildProcess): Promise<void> {
    const pid = child.pid;
    if (pid === undefined) {
      throw new Error('Project process has no PID');
    }

    // Wait for the process to exit or be terminated
    const exitPromise =
      child.exitCode !== null || child.signalCode !== null
        ? Promise.resolve()
        : new Promise<void>(resolve => child.once('close', () => resolve()));

    // Terminate the process and its child processes
    if (process.platform === 'win32') {
      await new Promise<void>((resolve, reject) => {
        execFile('taskkill', ['/PID', String(pid), '/T', '/F'], error => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    } else {
      try {
        process.kill(-pid, 'SIGTERM');
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !('code' in error) ||
          error.code !== 'ESRCH'
        ) {
          throw error;
        }
      }
    }

    await exitPromise;
  }
}

test.describe('Project Generation and Execution for Supported Frameworks', () => {
  let context: BrowserContext | undefined;
  let page: Page;
  let projectName: string;
  let tempDir: string;

  // Set longer timeout for all tests
  test.setTimeout(600000); // 10 minutes

  test.beforeEach(async ({ browser }) => {
    context = await browser.newContext({
      acceptDownloads: true,
    });

    page = await context.newPage();

    // Create temporary directory for the test
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onion-e2e-'));

    projectName = 'test-onion-project';

    await page.goto('http://localhost:4200/onion-initializr/home');
  });

  test.afterEach(async () => {
    await context?.close();
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test('should handle Lit project generation and execution', async () => {
    let serverProcess: ChildProcess | undefined;

    try {
      await configureOnionProject(page, projectName, 'Lit');

      const downloadPath = await downloadProject(page, tempDir);
      const extractPath = extractProject(downloadPath, tempDir);

      verifyProjectStructure(extractPath, 'Lit');
      await installDependencies(extractPath);
      serverProcess = await startAndVerifyReactOrLitProject(extractPath);
    } finally {
      if (serverProcess) {
        await ProjectRunner.stopProject(serverProcess);
      }
    }
  });

  test('should handle React project generation and execution', async () => {
    let serverProcess: ChildProcess | undefined;

    try {
      await configureOnionProject(page, projectName, 'React');

      const downloadPath = await downloadProject(page, tempDir);
      const extractPath = extractProject(downloadPath, tempDir);

      verifyProjectStructure(extractPath, 'React');
      await installDependencies(extractPath);
      serverProcess = await startAndVerifyReactOrLitProject(extractPath);
    } finally {
      if (serverProcess) {
        await ProjectRunner.stopProject(serverProcess);
      }
    }
  });

  test('should handle Angular project generation and execution', async () => {
    let serverProcess: ChildProcess | undefined;

    try {
      await configureOnionProject(page, projectName, 'Angular');

      const downloadPath = await downloadProject(page, tempDir);
      const extractPath = extractProject(downloadPath, tempDir);

      verifyProjectStructure(extractPath, 'Angular');
      await installDependencies(extractPath);
      serverProcess = await startAndVerifyAngularProject(extractPath);
    } finally {
      if (serverProcess) {
        await ProjectRunner.stopProject(serverProcess);
      }
    }
  });

  test('should handle Vue project generation and execution', async () => {
    let serverProcess: ChildProcess | undefined;

    try {
      await configureOnionProject(page, projectName, 'Vue');

      const downloadPath = await downloadProject(page, tempDir);
      const extractPath = extractProject(downloadPath, tempDir);

      verifyProjectStructure(extractPath, 'Vue');
      await installDependencies(extractPath);
      serverProcess = await startAndVerifyVueProject(extractPath);
    } finally {
      if (serverProcess) {
        await ProjectRunner.stopProject(serverProcess);
      }
    }
  });

  test('should generate a Vanilla project', async () => {
    await configureOnionProject(page, projectName, 'Vanilla');

    const downloadPath = await downloadProject(page, tempDir);
    const extractPath = extractProject(downloadPath, tempDir);

    verifyProjectStructure(extractPath, 'Vanilla');
  });

  async function installDependencies(projectPath: string) {
    console.log(`Installing dependencies in ${projectPath}`);

    try {
      const { stdout, stderr } = await execAsync('npm install', {
        cwd: projectPath,
        timeout: 120000, // 2 minutes timeout
      });

      console.log('npm install stdout:', stdout);
      if (stderr) {
        console.log('npm install stderr:', stderr);
      }

      // Verify node_modules was created
      const nodeModulesPath = path.join(projectPath, 'node_modules');
      expect(fs.existsSync(nodeModulesPath)).toBeTruthy();
    } catch (error) {
      console.error('npm install failed:', error);
      throw error;
    }
  }

  //works for both React and Lit projects
  async function startAndVerifyReactOrLitProject(
    projectPath: string
  ): Promise<ChildProcess> {
    return ProjectRunner.startProject(projectPath, 'npm run dev');
  }

  async function startAndVerifyAngularProject(
    projectPath: string
  ): Promise<ChildProcess> {
    // Use a non-default port to avoid clashing with the app under test on 4200
    return ProjectRunner.startProject(projectPath, 'ng serve --port 4201');
  }

  async function startAndVerifyVueProject(
    projectPath: string
  ): Promise<ChildProcess> {
    return ProjectRunner.startProject(projectPath, 'npm run dev');
  }
});
