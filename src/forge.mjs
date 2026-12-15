import { verifyReadResult } from './pulse.mjs';

/** Fixed two-step read-only workflow; Forge cannot add capabilities or alter scope. */
export class Forge {
  constructor({ registry, sentinel, nexus, approveWorkspaceSearch }) { Object.assign(this, { registry, sentinel, nexus, approveWorkspaceSearch }); }
  async workspaceOverview(args) {
    if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).sort().join(',') !== 'query' || typeof args.query !== 'string' || args.query.length < 2 || args.query.length > 120) throw new TypeError('invalid_tool_arguments');
    if (!this.approveWorkspaceSearch || !(await this.approveWorkspaceSearch(args.query))) throw new Error('workspace_search_not_authorized');
    const steps = [
      { name: 'project_list', args: {} },
      { name: 'workspace_search', args: { query: args.query } },
    ];
    const results = [];
    for (const [index, step] of steps.entries()) {
      const proposal = { callId: `forge-step-${index + 1}`, name: step.name, args: step.args };
      const grant = this.sentinel.authorizeRead(proposal, this.registry, { approved: step.name === 'workspace_search' });
      if (!grant) throw new Error('tool_not_authorized');
      const result = await this.nexus.execute(proposal, grant);
      results.push({ step: step.name, result: verifyReadResult(result).value });
    }
    return JSON.stringify({ stepsCompleted: results.length, results });
  }
}
