import { createHash, randomUUID } from 'node:crypto';

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Sentinel authorizes only registered read capabilities and explicit archive commands. */
export class Sentinel {
  #grants = new WeakMap();
  authorizeRead({ callId, name, args }, registry, { approved = false } = {}) {
    const capability = registry.get(name);
    if (typeof capability !== 'function') return undefined;
    const policies = {
      calculate: (value) => exactKeys(value, ['expression']) && typeof value.expression === 'string' && value.expression.length <= 120,
      current_datetime: (value) => exactKeys(value, []),
      system_specs: (value) => exactKeys(value, []),
      system_status: (value) => exactKeys(value, []),
      project_list: (value) => exactKeys(value, []),
      archive_search: (value) => exactKeys(value, ['query']) && typeof value.query === 'string' && value.query.trim().length >= 2 && value.query.length <= 120,
      workspace_search: (value) => approved && exactKeys(value, ['query']) && typeof value.query === 'string' && value.query.length >= 2 && value.query.length <= 120,
      workspace_overview: (value) => approved && exactKeys(value, ['query']) && typeof value.query === 'string' && value.query.length >= 2 && value.query.length <= 120,
      web_search: (value) => approved && exactKeys(value, ['query']) && typeof value.query === 'string' && value.query.trim().length >= 2 && value.query.length <= 240,
    };
    if (!policies[name]?.(args)) return undefined;
    const grant = Object.freeze({ id: randomUUID(), callId, name, digest: digest(args), kind: 'read' });
    this.#grants.set(grant, { capability });
    return grant;
  }
  authorizeExplicitArchive({ command, text, candidateId }) {
    if (!['stage', 'confirm', 'dismiss'].includes(command) || typeof text !== 'string' && command === 'stage') return undefined;
    const grant = Object.freeze({ id: randomUUID(), command, digest: digest({ text, candidateId }), kind: 'archive' });
    this.#grants.set(grant, true);
    return grant;
  }
  consume(grant, proposal) {
    if (!grant || !this.#grants.has(grant)) return false;
    const record = this.#grants.get(grant);
    this.#grants.delete(grant);
    if (grant.kind === 'read') return grant.name === proposal.name && grant.callId === proposal.callId && grant.digest === digest(proposal.args) && record.capability === proposal.capability;
    return grant.command === proposal.command && grant.digest === digest({ text: proposal.text, candidateId: proposal.candidateId });
  }
}

function exactKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === [...keys].sort().join(',');
}
