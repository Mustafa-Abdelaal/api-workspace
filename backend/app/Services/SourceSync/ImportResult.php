<?php

namespace App\Services\SourceSync;

/** What an import did, in the wire contract's shape (`docs/source-sync.md` §4). */
final class ImportResult
{
    public const STATUS_APPLIED = 'applied';

    public const STATUS_UNCHANGED = 'unchanged';

    public const STATUS_DRY_RUN = 'dry_run';

    public const STATUS_FAILED = 'failed';

    /** The safety net tripped (ADR 037 §5): the import was rolled back and the reply is a 409. */
    public const STATUS_REFUSED = 'refused';

    public function __construct(
        public readonly string $status,
        /** @var array{added: int, changed: int, removed: int, unchanged: int, deleted: int, detached_steps: int} */
        public readonly array $summary,
        /** @var list<array{key: string, change: string, name: string}> */
        public readonly array $changes,
        /** The project imported into; the file import reports it, the push doesn't. */
        public readonly ?string $projectId = null,
        /** The environment the push named (ADR 031 §1); null for the Manual push and the file import. */
        public readonly ?string $environment = null,
        /** @var list<array{key: string, name: string}> endpoints sync deleted (ADR 037 §5) */
        public readonly array $deleted = [],
        /** @var list<array{step_id: string, label: string, workflow_id: string, workflow: string, endpoint: string}> */
        public readonly array $detachedSteps = [],
        /** @var array{deleted: int, synced: int}|null set when the safety net tripped */
        public readonly ?array $refused = null,
        /** Whether this push, applied without `allow_mass_delete`, trips the safety net: lets a dry run
         *  say the real push would be refused. */
        public readonly bool $wouldBeRefused = false,
    ) {}

    public function asDryRun(): self
    {
        return $this->with(status: self::STATUS_DRY_RUN);
    }

    public function forProject(?string $projectId): self
    {
        return $this->with(projectId: $projectId);
    }

    public function forEnvironment(?string $environment): self
    {
        return $this->with(environment: $environment);
    }

    private function with(?string $status = null, string|false|null $projectId = false, string|false|null $environment = false): self
    {
        return new self(
            $status ?? $this->status,
            $this->summary,
            $this->changes,
            $projectId === false ? $this->projectId : $projectId,
            $environment === false ? $this->environment : $environment,
            $this->deleted,
            $this->detachedSteps,
            $this->refused,
            $this->wouldBeRefused,
        );
    }
}
