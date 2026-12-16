import { spawn, spawnSync } from 'node:child_process';
import { win32 } from 'node:path';
import { clearTimeout, setTimeout } from 'node:timers';

const outputIdleMs = 100;
const maxTimeoutSeconds = 2_147_483.647;

/** The Pi PowerShell resolver has no executable override. Its operations seam takes a fixed path. */
export function createBundledPowerShellOperations(executable) {
  return {
    /**
     * @param {string} command
     * @param {string} cwd
     * @param {{ onData: (data: Buffer) => void, signal?: AbortSignal, timeout?: number, env?: NodeJS.ProcessEnv }} options
     */
    async exec(command, cwd, { onData, signal, timeout, env }) {
      if (signal?.aborted) throw new Error('aborted');
      if (
        timeout !== undefined &&
        (!Number.isFinite(timeout) || timeout <= 0 || timeout > maxTimeoutSeconds)
      )
        throw new Error('Invalid timeout');

      const child = spawn(
        executable,
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}\n${command}`,
        ],
        { cwd, env: env ?? process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      let idle,
        deadline,
        exited = false,
        timedOut = false,
        exitCode = null;
      const stop = () => {
        if (!child.pid || exited) return;
        const systemRoot = process.env.SystemRoot;
        if (process.platform === 'win32' && systemRoot) {
          spawnSync(
            win32.join(systemRoot, 'System32', 'taskkill.exe'),
            ['/PID', String(child.pid), '/T', '/F'],
            {
              stdio: 'ignore',
              timeout: 5_000,
              windowsHide: true,
            },
          );
        }
        child.kill('SIGKILL');
      };
      try {
        const code = await new Promise((resolve, reject) => {
          const armDrain = () => {
            clearTimeout(idle);
            idle = setTimeout(() => resolve(exitCode), outputIdleMs);
          };
          const receive = (data) => {
            onData(data);
            if (exited) armDrain();
          };
          child.once('error', reject);
          child.once('close', resolve);
          child.once('exit', (code) => {
            exited = true;
            exitCode = code;
            armDrain();
          });
          child.stdout.on('data', receive);
          child.stderr.on('data', receive);
          signal?.addEventListener('abort', stop, { once: true });
          if (timeout !== undefined)
            deadline = setTimeout(() => {
              timedOut = true;
              stop();
            }, timeout * 1_000);
        });
        if (signal?.aborted) throw new Error('aborted');
        if (timedOut) throw new Error(`timeout:${timeout}`);
        return { exitCode: code ?? 1 };
      } finally {
        clearTimeout(deadline);
        clearTimeout(idle);
        signal?.removeEventListener('abort', stop);
        child.stdout.destroy();
        child.stderr.destroy();
      }
    },
  };
}
