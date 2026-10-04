<?php

namespace App\Services\SourceSync;

/** What an import did, in the wire contract's shape (`docs/source-sync.md` §4). */
final class ImportResult
{
    public const STATUS_APPLIED = 'applied';

    public const STATUS_UNCHANGED = 'unchanged';

    public const STATUS_DRY_RUN = 'dry_run';

    public const STATUS_FAILED = 'failed';

    public function __construct(
        public readonly string $status,
        /** @var array{added: int, changed: int, removed: int, unchanged: int} */
        public readonly array $summary,
        /** @var list<array{key: string, change: string, name: string}> */
        public readonly array $changes,
        /** The project imported into; the file import reports it, the push doesn't. */
        public readonly ?string $projectId = null,
        /** The environment the push named (ADR 031 §1); null for the Manual push and the file import. */
        public readonly ?string $environment = null,
    ) {}

    public function asDryRun(): self
    {
        return new self(self::STATUS_DRY_RUN, $this->summary, $this->changes, $this->projectId, $this->environment);
    }

    public function forProject(?string $projectId): self
    {
        return new self($this->status, $this->summary, $this->changes, $projectId, $this->environment);
    }

    public function forEnvironment(?string $environment): self
    {
        return new self($this->status, $this->summary, $this->changes, $this->projectId, $environment);
    }
}
