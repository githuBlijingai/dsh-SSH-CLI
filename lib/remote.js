const REMOTE_METHODS = '@deepseek-ai/dsh-typert-protocol/remote-methods';
const DIRECT = Object.freeze({ kind: 'direct' });
const METHOD_NAMES = [
  'list',
  'save',
  'delete',
  'start',
  'stop',
  'terminate',
  'send',
  'interrupt',
  'forgetHostKey',
  'clusterStatus',
  'listJobs',
  'submitJob',
  'jobSnapshot',
  'cancelJob',
  'retryJob',
  'cleanupJobs',
];

/**
 * DSH 0.4's Gateway exposes plain Cordis services in SRC mode when the service
 * carries a typertRemote binding and the protocol's versioned method marker.
 * Keeping this bridge on the Host makes the settings page work on Desktop's
 * IPC transport as well as in the browser.
 */
class SshCliRemote {
  constructor(service) {
    this.ctx = service.ctx;
    this.service = service;
    this.typertRemote = Object.freeze({
      service: this,
      serviceKey: 'sshCli',
      namespace: 'sshCli',
    });
  }

  async list() {
    return this.service.listStatuses();
  }

  async save(request) {
    return this.service.saveTarget(request ?? {});
  }

  async delete(request) {
    return this.service.deleteTarget(request?.id);
  }

  async start(request) {
    const session = this.service.sessionFor(request?.id);
    await session.start();
    return session.status();
  }

  async stop(request) {
    const session = this.service.sessionFor(request?.id);
    await session.stop();
    return session.status();
  }

  async terminate(request) {
    const session = this.service.sessionFor(request?.id);
    await session.terminate();
    return session.status();
  }

  async send(request) {
    const session = this.service.sessionFor(request?.id);
    await session.send(request ?? {});
    return session.status();
  }

  async interrupt(request) {
    const session = this.service.sessionFor(request?.id);
    await session.interrupt(request ?? {});
    return session.status();
  }

  async forgetHostKey(request) {
    return this.service.forgetHostKey(request?.id);
  }

  async clusterStatus() {
    return this.service.jobs.status();
  }

  async listJobs(request) {
    return this.service.jobs.list(request ?? {});
  }

  async submitJob(request) {
    return this.service.jobs.submit(request ?? {});
  }

  async jobSnapshot(request) {
    return this.service.jobs.snapshot(request?.job);
  }

  async cancelJob(request) {
    return this.service.jobs.cancel(request?.job);
  }

  async retryJob(request) {
    return this.service.jobs.retry(request?.job);
  }

  async cleanupJobs() {
    return this.service.jobs.cleanup();
  }
}

Object.defineProperty(SshCliRemote.prototype, REMOTE_METHODS, {
  value: Object.freeze({
    version: 1,
    methods: Object.freeze(METHOD_NAMES.map(method => Object.freeze({
      method,
      invocation: DIRECT,
    }))),
  }),
});

export function createRemoteService(service) {
  return new SshCliRemote(service);
}
