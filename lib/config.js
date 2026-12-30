export const TARGET_ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
const MAX_TARGETS = 24;
export const MAX_TARGET_CONCURRENCY = 16;

/** Validate the short identifier a DSH bot passes as target. */
export function validateTargetId(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  if (!TARGET_ID_PATTERN.test(id)) {
    throw new Error('目标 ID 必须以小写字母开头，只能包含小写字母、数字和连字符，最长 32 个字符。');
  }
  return id;
}

function normalizeFields(value) {
  const rawHost = typeof value?.host === 'string' ? value.host.trim() : '';
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  const portNumber = Number(value?.port);
  const rawConcurrency = Number(value?.maxConcurrency);
  return {
    host,
    port: Number.isInteger(portNumber) && portNumber >= 1 && portNumber <= 65535 ? portNumber : 22,
    username: typeof value?.username === 'string' && value.username.trim() !== '' ? value.username.trim() : 'root',
    launchCommand: typeof value?.launchCommand === 'string' ? value.launchCommand.trim() : '',
    persistent: value?.persistent !== false,
    maxConcurrency: Number.isInteger(rawConcurrency) && rawConcurrency >= 1 && rawConcurrency <= MAX_TARGET_CONCURRENCY
      ? rawConcurrency
      : 1,
  };
}

/**
 * Accept either the multi-target config or the previous single-target shape.
 * A previously configured host appears as the reserved target id "default".
 */
export function normalizeConfig(input) {
  const value = input && typeof input === 'object' ? input : {};
  const targets = [];
  if (Array.isArray(value.targets)) {
    const seen = new Set();
    for (const candidate of value.targets) {
      if (!TARGET_ID_PATTERN.test(candidate?.id) || seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      targets.push({ id: candidate.id, ...normalizeFields(candidate) });
      if (targets.length >= MAX_TARGETS) break;
    }
    return { targets };
  }
  const legacyHasValues = typeof value.host === 'string' && value.host.trim() !== ''
    || typeof value.launchCommand === 'string' && value.launchCommand.trim() !== '';
  if (legacyHasValues) targets.push({ id: 'default', ...normalizeFields(value) });
  return { targets };
}

/** Validate one target submitted from the settings page or RPC. */
export function prepareTarget(input) {
  const value = input && typeof input === 'object' ? input : {};
  const id = validateTargetId(value.id);
  const fields = normalizeFields(value);

  if (fields.host === '') throw new Error('请填写 SSH 主机（IP 地址或域名）。');
  if (fields.host.length > 253) throw new Error('SSH 主机名过长。');
  if (!/^[A-Za-z0-9._:[\]-]+$/.test(fields.host)) {
    throw new Error('SSH 主机格式不正确：请只填写 IP 地址或域名，不要包含 ssh://、用户名或斜杠。');
  }
  if (fields.host.includes(':')) {
    const ipv6Like = /^[0-9A-Fa-f:.]+$/.test(fields.host) && fields.host.split('::').length <= 2;
    if (!ipv6Like) throw new Error('SSH 主机格式不正确：请只填写 IP 地址或域名。');
  }

  const rawPort = value.port === undefined || value.port === null || value.port === '' ? 22 : Number(value.port);
  if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) {
    throw new Error('SSH 端口必须是 1 到 65535 之间的整数。');
  }

  const rawConcurrency = value.maxConcurrency === undefined || value.maxConcurrency === null || value.maxConcurrency === ''
    ? 1
    : Number(value.maxConcurrency);
  if (!Number.isInteger(rawConcurrency) || rawConcurrency < 1 || rawConcurrency > MAX_TARGET_CONCURRENCY) {
    throw new Error(`并发上限必须是 1 到 ${MAX_TARGET_CONCURRENCY} 之间的整数。`);
  }

  const username = typeof value.username === 'string' ? value.username.trim() : '';
  if (username === '') throw new Error('请填写 SSH 用户名。');
  if (username.length > 128 || /[\s\x00-\x1f\x7f]/.test(username)) {
    throw new Error('SSH 用户名格式不正确。');
  }

  const launchCommand = typeof value.launchCommand === 'string' ? value.launchCommand.trim() : '';
  if (launchCommand === '') throw new Error('请填写启动命令。');
  if (launchCommand.length > 4096) throw new Error('启动命令过长（上限 4096 个字符）。');
  if (/[\r\n]/.test(launchCommand)) throw new Error('启动命令只能填写一行。');

  return {
    id,
    host: fields.host,
    port: rawPort,
    username,
    launchCommand,
    persistent: value.persistent !== false,
    maxConcurrency: rawConcurrency,
  };
}

export function validatePassword(password, required) {
  const value = typeof password === 'string' ? password : '';
  if (required && value === '') throw new Error('请填写 SSH 密码。');
  if (value.length > 4096) throw new Error('SSH 密码过长（上限 4096 个字符）。');
  return value;
}

export function targetLimit() {
  return MAX_TARGETS;
}
