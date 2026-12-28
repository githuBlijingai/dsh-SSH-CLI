import { RemoteCliService } from './lib/service.js';
import { makeTools } from './lib/tools.js';
import { createRemoteService } from './lib/remote.js';

/** Host half of the SSH CLI bundle. */
export const inject = ['tools', 'credentials'];

export function apply(ctx, config) {
  const service = new RemoteCliService(ctx, config);

  ctx.effect(() => () => service.dispose(), 'ssh-cli: remote session');
  const remote = createRemoteService(service);
  ctx.effect(() => ctx.provide('sshCli', remote), 'ssh-cli: settings RPC');

  for (const tool of makeTools(service)) {
    ctx.effect(() => ctx.tools.register(tool), `ssh-cli: tool ${tool.name}`);
  }
}
