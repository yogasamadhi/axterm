import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { access, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { terminalProfileInputSchema } from '@axterm/plugin-api/terminals';
import { launchLevel3Desktop, closeLevel3Desktop } from '../fixtures/level3-desktop-launch';
import { withLevel3ProductSeed } from '../fixtures/level3-product-seed';

test.beforeEach(({ browserName: _browserName }, info) => {
  test.skip(
    info.project.name === 'packaged' && !process.env.AXTERM_LEVEL3_PACKAGE_RESULT,
    'An explicit new-architecture package result is required.',
  );
});

for (const configured of [false, true]) {
  test(
    configured
      ? 'macOS package uses bundled Bash with an existing zsh profile'
      : 'macOS package starts its bundled Bash',
    async ({ browserName: _browserName }, info) => {
      test.skip(
        process.platform !== 'darwin' || info.project.name !== 'packaged',
        'Requires a macOS desktop package.',
      );
      const home = await mkdtemp(resolve(tmpdir(), 'axterm bash '));
      const history = resolve(home, '.bash_history');
      const originalHistory = 'existing_command\n';
      let app: Awaited<ReturnType<typeof launchLevel3Desktop>> | undefined;
      try {
        if (configured) {
          await withLevel3ProductSeed(home, (ctx) => {
            const profile = ctx.terminalFacts.createProfile(
              randomUUID(),
              terminalProfileInputSchema.parse({
                name: 'Existing zsh',
                shell: '/bin/zsh',
                shellArgs: ['-d'],
              }),
            );
            const settings = ctx.configurationController.getSettings();
            ctx.configurationController.updateSettings(
              randomUUID(),
              { terminal: { defaultProfileId: profile.ids[0]! } },
              `"v${settings.version}"`,
            );
          });
        }
        await writeFile(history, originalHistory);
        await writeFile(
          resolve(home, '.bashrc'),
          'AXTERM_BASH_RC="${AXTERM_BASH_PROFILE_SCOPE:-unset}-then-rc"\nHISTFILE="$HOME/.bash_history"\nalias axterm-rc=\'printf "AXTERM_%s\\n" RC_ALIAS\'\n',
        );
        await writeFile(
          resolve(home, '.bash_profile'),
          `export BASH_LOGIN_FIXTURE=loaded\nexport SHELL=${configured ? '/bin/zsh' : '/opt/homebrew/bin/bash'}\nAXTERM_BASH_PROFILE_SCOPE=profile\nalias axterm-profile='printf "AXTERM_%s\\n" PROFILE_ALIAS'\n`,
        );
        await writeFile(resolve(home, '.zshenv'), 'touch "$HOME/zsh-started"\n');
        await writeFile(resolve(home, '.blerc'), 'touch "$HOME/user-blerc-started"\n');
        await writeFile(resolve(home, 'axterm-complete-example'), 'AXTERM_TAB_COMPLETED\n');
        app = await launchLevel3Desktop({
          executablePath: createRequire(resolve('apps/desktop/package.json'))('electron') as string,
          args: [`--user-data-dir=${home}`],
          env: { ...process.env, AXTERM_BUNDLED_BASH: '/bin/false' },
        });
        const page = await app.firstWindow();
        const terminal = page.locator('[data-terminal-channel=ready]:visible');
        await expect(terminal).toHaveAttribute('data-terminal-capabilities', 'ready');
        const input = terminal.locator('.xterm-helper-textarea');
        const rows = terminal.locator('.xterm-rows');
        const appPath = await app.evaluate(({ app }) => app.getAppPath());
        const expected = resolve(appPath, '../../Helpers/bash').replaceAll("'", "'\\''");
        await input.pressSequentially(
          `[[ "$BASH" == '${expected}' && "$SHELL" == "$BASH" && "$(command -v bash)" == "$BASH" ]] && printf 'AXTERM_%s\\n' PATH_OK`,
          { delay: 4 },
        );
        await input.press('Enter');
        await expect(rows).toContainText('AXTERM_PATH_OK');
        await input.pressSequentially(
          'printf \'AXTERM_%s=%s|%s|%s|%s\\n\' BASH "$BASH_VERSION" "${HISTFILE#"$AXTERM_HOME"/}" "$BASH_LOGIN_FIXTURE" "${AXTERM_BASH_RC:-unset}"',
          { delay: 4 },
        );
        await input.press('Enter');
        await expect(rows).toContainText(
          'AXTERM_BASH=5.3.20(1)-release|bash-interactive/bash-history.txt|loaded|profile-then-rc',
        );
        await input.pressSequentially('axterm-profile; axterm-rc');
        await input.press('Enter');
        await expect(rows).toContainText('AXTERM_PROFILE_ALIAS');
        await expect(rows).toContainText('AXTERM_RC_ALIAS');
        await expect(access(resolve(home, 'zsh-started'))).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await input.pressSequentially(
          'printf \'AXTERM_%s=%s|%s|%s\\n\' EDITOR "$OSH_THEME" "$BLE_VERSION" "$BLE_ATTACHED"',
          { delay: 4 },
        );
        await input.press('Enter');
        await expect(rows).toContainText('AXTERM_EDITOR=axin|0.4.0-nightly+1529427|1');
        await input.pressSequentially(
          "complete -p git >/dev/null && ! alias cp 2>/dev/null && printf 'AXTERM_%s\\n' COMPLETION_OK",
          { delay: 4 },
        );
        await input.press('Enter');
        await expect(rows).toContainText('AXTERM_COMPLETION_OK');
        await expect(access(resolve(home, 'user-blerc-started'))).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await input.pressSequentially('cat axterm-complete-exa', { delay: 4 });
        await input.press('Tab');
        await expect(rows).toContainText('axterm-complete-example');
        await input.press('Enter');
        await expect(rows).toContainText('AXTERM_TAB_COMPLETED');
        await input.pressSequentially('exit');
        await input.press('Enter');
        await expect(terminal).toHaveCount(0);
        expect(await readFile(history, 'utf8')).toBe(originalHistory);
      } finally {
        try {
          if (app) await closeLevel3Desktop(app);
        } finally {
          await rm(home, { recursive: true, force: true, maxRetries: 3 });
        }
      }
    },
  );
}

test('macOS bundled Bash loads shell aliases and suggests saved commands after restarting Axterm', async ({
  browserName: _browserName,
}, info) => {
  test.skip(
    process.platform !== 'darwin' || info.project.name !== 'packaged',
    'Requires a macOS desktop package.',
  );
  test.setTimeout(90_000);
  const home = await mkdtemp(resolve(tmpdir(), 'axterm bash history '));
  const history = resolve(home, 'bash-interactive/bash-history.txt');
  const prefix = "printf 'AXTERM_%s\\n' HISTORY_REO";
  const command = `${prefix}PENED`;
  const checkpoint = "printf 'AXTERM_%s\\n' HISTORY_CHECKED";
  let app: Awaited<ReturnType<typeof launchLevel3Desktop>> | undefined;
  const openTerminal = async () => {
    app = await launchLevel3Desktop({
      executablePath: createRequire(resolve('apps/desktop/package.json'))('electron') as string,
      args: [`--user-data-dir=${home}`],
      env: { ...process.env },
    });
    const page = await app.firstWindow();
    const terminal = page.locator('[data-terminal-channel=ready]:visible');
    await expect(terminal).toHaveAttribute('data-terminal-capabilities', 'ready');
    return {
      app,
      input: terminal.locator('.xterm-helper-textarea'),
      rows: terminal.locator('.xterm-rows'),
    };
  };

  try {
    await writeFile(
      resolve(home, '.bash_profile'),
      'alias axterm-profile=\'printf "AXTERM_%s\\n" RESTART_PROFILE_ALIAS\'\n',
    );
    await writeFile(
      resolve(home, '.bashrc'),
      'alias axterm-rc=\'printf "AXTERM_%s\\n" RESTART_RC_ALIAS\'\n',
    );
    const first = await openTerminal();
    await first.input.pressSequentially(command, { delay: 4 });
    await first.input.press('Enter');
    await expect(first.rows).toContainText('AXTERM_HISTORY_REOPENED');
    await first.input.pressSequentially(" printf 'AXTERM_%s\\n' HISTORY_PRIVATE", { delay: 4 });
    await first.input.press('Enter');
    await expect(first.rows).toContainText('AXTERM_HISTORY_PRIVATE');
    await first.input.pressSequentially(checkpoint, { delay: 4 });
    await first.input.press('Enter');
    await expect
      .poll(() => readFile(history, 'utf8').catch(() => ''), { timeout: 5_000 })
      .toContain(checkpoint);
    expect((await stat(history)).mode & 0o777).toBe(0o600);
    const saved = await readFile(history, 'utf8');
    expect(saved).toContain(command);
    expect(saved).not.toMatch(/HISTORY_PRIVATE|__ax_|AXTERM_HISTORY_REOPENED/);

    await closeLevel3Desktop(first.app);
    app = undefined;
    const second = await openTerminal();
    await second.input.press('ArrowUp');
    await expect(second.rows).toContainText(checkpoint);
    await second.input.press('Control+c');
    await second.input.pressSequentially(prefix, { delay: 4 });
    await expect(second.rows).toContainText(command);
    await second.input.press('ArrowRight');
    await second.input.press('Enter');
    await expect(second.rows).toContainText('AXTERM_HISTORY_REOPENED');
    await second.input.pressSequentially('axterm-profile; axterm-rc');
    await second.input.press('Enter');
    await expect(second.rows).toContainText('AXTERM_RESTART_PROFILE_ALIAS');
    await expect(second.rows).toContainText('AXTERM_RESTART_RC_ALIAS');
    await expect(access(resolve(home, '.bash_history'))).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    try {
      if (app) await closeLevel3Desktop(app);
    } finally {
      await rm(home, { recursive: true, force: true, maxRetries: 3 });
    }
  }
});

test('macOS package routes a terminal Pi command to the bundled Bash', async ({
  browserName: _browserName,
}, info) => {
  const piDirectory = process.env.AXTERM_TEST_PI_DIRECTORY;
  test.skip(
    process.platform !== 'darwin' || info.project.name !== 'packaged' || !piDirectory,
    'Requires a macOS package and the path to the Pi 1.7 CLI directory.',
  );
  const home = await mkdtemp(resolve(tmpdir(), 'axterm terminal pi '));
  let app: Awaited<ReturnType<typeof launchLevel3Desktop>> | undefined;
  try {
    const bashQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
    await writeFile(
      resolve(home, '.bash_profile'),
      `export PATH=${bashQuote(piDirectory!)}:"$PATH"\n`,
    );
    const reportShell = 'printf "%s\\n%s\\n" "$BASH" "$BASH_VERSION"';
    await writeFile(resolve(home, 'env-bash'), `#!/usr/bin/env bash\n${reportShell}\n`, {
      mode: 0o700,
    });
    const request = JSON.stringify({
      id: 'axterm-pi-shell',
      type: 'bash',
      command: [
        reportShell,
        `bash -c ${bashQuote(reportShell)}`,
        `/usr/bin/env bash -c ${bashQuote(reportShell)}`,
        '"$HOME/env-bash"',
      ].join(' && '),
      excludeFromContext: true,
    });
    await writeFile(
      resolve(home, 'pi-proof.sh'),
      `{ printf '%s\\n' ${bashQuote(request)}; sleep 3; } | pi --offline --mode rpc --no-session --no-extensions --agent-dir "$HOME/pi-agent" > "$HOME/pi-proof.jsonl"\n`,
    );
    app = await launchLevel3Desktop({
      executablePath: createRequire(resolve('apps/desktop/package.json'))('electron') as string,
      args: [`--user-data-dir=${home}`],
      env: { ...process.env },
    });
    const page = await app.firstWindow();
    const terminal = page.locator('[data-terminal-channel=ready]:visible');
    await expect(terminal).toHaveAttribute('data-terminal-capabilities', 'ready');
    const input = terminal.locator('.xterm-helper-textarea');
    await input.pressSequentially('source "$HOME/pi-proof.sh"', { delay: 4 });
    await input.press('Enter');
    const appPath = await app.evaluate(({ app }) => app.getAppPath());
    const shell = resolve(appPath, '../../Helpers/bash');
    await expect
      .poll(
        async () => {
          const output = await readFile(resolve(home, 'pi-proof.jsonl'), 'utf8').catch(() => '');
          const response = output
            .split('\n')
            .slice(0, -1)
            .map((line) => JSON.parse(line))
            .find(({ type, id }) => type === 'response' && id === 'axterm-pi-shell');
          return response?.data?.output;
        },
        { timeout: 15_000 },
      )
      .toBe(`${shell}\n5.3.20(1)-release\n`.repeat(4));
  } finally {
    try {
      if (app) await closeLevel3Desktop(app);
    } finally {
      await rm(home, { recursive: true, force: true, maxRetries: 3 });
    }
  }
});

test('the terminal keeps its last row visible after resizing', async () => {
  const home = await mkdtemp(resolve(tmpdir(), 'axterm-terminal-fit-'));
  let app: Awaited<ReturnType<typeof launchLevel3Desktop>> | undefined;
  try {
    app = await launchLevel3Desktop({
      executablePath: createRequire(resolve('apps/desktop/package.json'))('electron') as string,
      args: [`--user-data-dir=${home}`],
      env: { ...process.env },
    });
    const page = await app.firstWindow();
    const terminal = page.locator('[data-terminal-channel=ready]:visible');
    await expect(terminal).toHaveAttribute('data-terminal-capabilities', 'ready');
    const canvas = terminal.locator('.terminal-canvas');
    await canvas.locator('.xterm-rows > div').first().waitFor();
    const measure = () =>
      canvas.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const paddingBottom = Number.parseFloat(style.paddingBottom);
        const rows = element.querySelectorAll('.xterm-rows > div');
        const lastRow = rows[rows.length - 1]!.getBoundingClientRect();
        return {
          canvasHeight: bounds.height,
          availableHeight: bounds.height - Number.parseFloat(style.paddingTop) - paddingBottom,
          rowHeight: lastRow.height,
          rows: rows.length,
          bottomGap: bounds.bottom - paddingBottom - lastRow.bottom,
        };
      });

    const width = 1100;
    const initialHeight = 780;
    await page.setViewportSize({ width, height: initialHeight });
    const { canvasHeight, rowHeight } = await measure();
    expect(rowHeight).toBeGreaterThan(0);
    // Choose a height where the outer box fits another row, but the padded content does not.
    const wholeRows = Math.floor(canvasHeight / rowHeight) - 1;
    const height = Math.ceil(initialHeight - canvasHeight + wholeRows * rowHeight);
    await page.setViewportSize({ width, height });

    await expect
      .poll(async () => {
        const { availableHeight, rowHeight, rows } = await measure();
        return rows - Math.floor(Math.floor(availableHeight) / rowHeight);
      })
      .toBe(0);
    expect((await measure()).bottomGap).toBeGreaterThanOrEqual(-0.5);
  } finally {
    try {
      if (app) await closeLevel3Desktop(app);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('the close control remains hittable and applies the platform policy with multiple tabs', async () => {
  test.skip(process.platform === 'darwin', 'Custom native title-bar controls are Windows/Linux.');
  const home = await mkdtemp(resolve(tmpdir(), 'axterm-platform-close-'));
  const app = await launchLevel3Desktop({
    executablePath: createRequire(resolve('apps/desktop/package.json'))('electron') as string,
    args: [`--user-data-dir=${home}`],
    env: { ...process.env },
  });
  const child = app.process();
  try {
    const page = await app.firstWindow();
    await expect(page.getByTestId('runtime-state')).toHaveAttribute('data-state', 'ready');
    await page.locator('[data-terminal-channel=ready]').waitFor();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.setBounds({ x: 100, y: 100, width: 800, height: 700 }),
    );
    const tabs = page.locator('[data-workspace-global-tabs]').getByRole('tab');
    for (let index = 0; index < 2; index++) {
      await page.locator('[data-terminal-new]').click();
      await expect(tabs).toHaveCount(index + 2);
    }
    const terminal = page.locator('[data-terminal-id]:visible');
    await expect(terminal).toHaveAttribute('data-terminal-channel', 'ready');
    const terminalId = await terminal.getAttribute('data-terminal-id');
    const close = page.locator('[data-window-action=close]');
    const geometry = await close.evaluate((element) => {
      const controls = element.closest('[data-desktop-window-controls]')!;
      const scroll = document.querySelector('[data-workspace-global-tabs]')!;
      const rect = element.getBoundingClientRect();
      return {
        controlsLeft: controls.getBoundingClientRect().left,
        scrollRight: scroll.getBoundingClientRect().right,
        closeHit: element.contains(
          document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2),
        ),
      };
    });
    expect(geometry.scrollRight).toBeLessThanOrEqual(geometry.controlsLeft + 1);
    expect(geometry.closeHit).toBe(true);
    await close.hover();
    await expect.poll(() => close.evaluate((button) => button.matches(':hover'))).toBe(true);
    if (process.platform === 'win32') {
      await page.locator('.app-statusbar [data-runtime-details-trigger]').click();
      const hostPid = Number(await page.getByTestId('runtime-process-id').innerText());
      expect(hostPid).toBeGreaterThan(0);
      expect(process.kill(hostPid, 0)).toBe(true);
      await page.keyboard.press('Escape');
      await app.evaluate(({ BrowserWindow, dialog }) => {
        const state = globalThis as typeof globalThis & { quitPrompts: number };
        state.quitPrompts = 0;
        dialog.showMessageBox = (async (options: Electron.MessageBoxOptions) => {
          if (
            options.message !== 'Active tasks may be interrupted.' ||
            options.buttons?.join(',') !== 'Cancel,Quit'
          )
            throw new Error('Unexpected native quit prompt');
          return { response: state.quitPrompts++, checkboxChecked: false };
        }) as typeof dialog.showMessageBox;
        BrowserWindow.getAllWindows()[0]!.focus();
      });
      await expect
        .poll(() =>
          app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isFocused()),
        )
        .toBe(true);
      await close.click();
      await expect
        .poll(() =>
          app.evaluate(
            () => (globalThis as typeof globalThis & { quitPrompts: number }).quitPrompts,
          ),
        )
        .toBe(1);
      expect(
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isVisible()),
      ).toBe(true);
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(tabs).toHaveCount(3);
      expect(process.kill(hostPid, 0)).toBe(true);

      const exited = app.waitForEvent('close');
      await close.click();
      await exited;
      await expect.poll(() => child.exitCode).toBe(0);
      assert.throws(() => process.kill(hostPid, 0), { code: 'ESRCH' });
      return;
    }

    await close.click();
    await page.getByRole('alertdialog').locator('button.danger').click();
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isVisible()),
      )
      .toBe(false);
    expect(page.isClosed()).toBe(false);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.show());
    await expect(tabs).toHaveCount(3);
    await expect(terminal).toHaveAttribute('data-terminal-id', terminalId!);
    await expect(terminal).toHaveAttribute('data-terminal-channel', 'ready');
    const input = terminal.locator('.xterm-helper-textarea');
    await input.pressSequentially("printf 'PLATFORM_%s\\n' HOST_ALIVE");
    await input.press('Enter');
    await expect(terminal.locator('.xterm-rows')).toContainText('PLATFORM_HOST_ALIVE');
  } finally {
    if (child.exitCode === null && child.signalCode === null) await closeLevel3Desktop(app);
    await rm(home, { recursive: true, force: true });
  }
});
