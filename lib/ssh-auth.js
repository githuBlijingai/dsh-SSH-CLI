import { createHash } from 'node:crypto';

export const PASSWORD_KEY = 'ssh-cli/password';
export const HOST_KEY_KEY = 'ssh-cli/host-key';

export function passwordRecordKey(targetId) {
  return `ssh-cli/${targetId}-password`;
}

export function hostKeyRecordKey(targetId) {
  return `ssh-cli/${targetId}-host-key`;
}

export function fingerprintOf(key) {
  const buffer = Buffer.isBuffer(key) ? key : Buffer.from(key);
  return `SHA256:${createHash('sha256').update(buffer).digest('base64').replace(/=+$/, '')}`;
}

export function friendlySshError(error) {
  const message = error && typeof error === 'object' && typeof error.message === 'string'
    ? error.message
    : String(error ?? '');
  const code = error && typeof error === 'object' ? error.code : undefined;
  const level = error && typeof error === 'object' ? error.level : undefined;
  if (level === 'client-authentication' || /authentication methods failed|authentication failed/i.test(message)) {
    return 'SSH 认证失败：请检查用户名和密码，并确认服务器允许密码登录。';
  }
  if (code === 'ECONNREFUSED') return 'SSH 连接被拒绝：请检查主机 IP 和端口，以及远端 sshd 是否正在运行。';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return '无法解析 SSH 主机名，请检查 IP 地址或域名。';
  if (code === 'ETIMEDOUT' || /timed out/i.test(message)) return 'SSH 连接超时：请检查网络、防火墙和端口。';
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return '无法到达 SSH 主机：请检查网络连接。';
  if (/keepalive timeout/i.test(message)) return 'SSH 连接已因心跳超时而断开。';
  if (/host verification failed|host key/i.test(message)) {
    return 'SSH 主机密钥校验失败。若这是首次配置的主机，请先在「设置 → SSH 远端 CLI」中重置主机密钥。';
  }
  return message === '' ? 'SSH 操作失败。' : message;
}

export function validHostKeyPayload(record) {
  const payload = record?.payload;
  if (typeof payload?.host === 'string'
    && Number.isInteger(payload.port)
    && typeof payload?.fingerprint === 'string'
    && payload.fingerprint !== '') {
    return payload;
  }
  return null;
}

export async function readPassword(ctx, targetId) {
  const keys = targetId === 'default'
    ? [passwordRecordKey(targetId), PASSWORD_KEY]
    : [passwordRecordKey(targetId)];
  for (const key of keys) {
    const record = await ctx.credentials.readRecord(key);
    if (typeof record?.payload?.password === 'string' && record.payload.password !== '') {
      return record.payload.password;
    }
  }
  return '';
}

export async function readHostKey(ctx, targetId) {
  const keys = targetId === 'default'
    ? [hostKeyRecordKey(targetId), HOST_KEY_KEY]
    : [hostKeyRecordKey(targetId)];
  for (const key of keys) {
    const payload = validHostKeyPayload(await ctx.credentials.readRecord(key));
    if (payload) return payload;
  }
  return null;
}
