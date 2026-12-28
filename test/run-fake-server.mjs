import { FakeSshServer } from './fake-ssh-server.mjs';

const port = Number(process.env.FAKE_SSH_PORT || 22222);
const server = new FakeSshServer({ username: 'tester', password: 'test-secret' });
await server.listen(port, '127.0.0.1');
console.log(`Fake SSH server listening on 127.0.0.1:${port} (user tester)`);
console.log('Fake CLI launches after any first shell line; enter "slow", "exit", or plain text.');

const shutdown = async () => {
  await server.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
