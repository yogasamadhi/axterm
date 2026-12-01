import { fileURLToPath } from 'node:url';
import {
  createBashToolDefinition,
  createLocalBashOperations,
  createPowerShellToolDefinition,
} from '@earendil-works/pi-coding-agent';
import { createBundledPowerShellOperations } from './powershell.mjs';

export default function useAxtermShell(pi) {
  const cwd = process.cwd();
  const withCommandPrefix = (operations) => ({
    exec(command, directory, options) {
      const prefix = pi.getSettings().shellCommandPrefix;
      return operations.exec(prefix ? `${prefix}\n${command}` : command, directory, options);
    },
  });
  if (process.platform === 'win32') {
    const shell = fileURLToPath(new URL('../powershell/pwsh.exe', import.meta.url));
    const operations = createBundledPowerShellOperations(shell);
    const definition = createPowerShellToolDefinition(cwd, {
      operations: withCommandPrefix(operations),
    });
    pi.registerTool({
      ...definition,
      name: 'bash',
      defaultActive: false,
      promptSnippet: 'Execute commands in Axterm’s PowerShell 7. Use PowerShell syntax.',
    });
    pi.registerTool({
      ...createPowerShellToolDefinition(cwd, { operations }),
      defaultActive: false,
    });
    pi.on('user_bash', () => ({ operations }));
    return;
  }

  const shellPath = fileURLToPath(new URL('../../../Helpers/bash', import.meta.url));
  const operations = createLocalBashOperations({ shellPath });
  pi.registerTool({
    ...createBashToolDefinition(cwd, { operations: withCommandPrefix(operations) }),
    defaultActive: false,
  });
  pi.on('user_bash', () => ({ operations }));
}
