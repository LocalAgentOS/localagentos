/** Nexus revalidates a one-use Sentinel grant immediately before dispatch. */
export class Nexus {
  #registry;
  #archive;
  constructor(sentinel, registry, archive) { this.sentinel = sentinel; this.#registry = new Map(registry); this.#archive = archive; }
  async execute(proposal, grant) {
    const capability = this.#registry.get(proposal.name);
    if (!capability) throw new Error('capability_unavailable');
    if (!this.sentinel.consume(grant, { ...proposal, capability })) throw new Error('authorization_rejected');
    return capability(proposal.args);
  }
  async executeArchive(proposal, grant) {
    if (!this.sentinel.consume(grant, proposal)) throw new Error('authorization_rejected');
    if (!this.#archive) throw new Error('archive_unavailable');
    if (proposal.command === 'stage') return this.#archive.stage(proposal.text);
    if (proposal.command === 'confirm') return this.#archive.decide(proposal.candidateId, true);
    if (proposal.command === 'dismiss') return this.#archive.decide(proposal.candidateId, false);
    throw new Error('archive_command_unavailable');
  }
}
