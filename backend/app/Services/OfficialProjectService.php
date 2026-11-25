<?php

namespace App\Services;

use App\Enums\ProjectRole;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;

/** The official "Postboy API" project (`docs/backlog.md` POSTBOY-API-PROJECT): the project whose
 *  source-sync integration carries `config('postboy.official_integration_key')` and was created by an
 *  admin. The key is reserved (no member can create it), and the admin check keeps a squatted key from
 *  ever counting. Every account is a member of it: view-only (role QA, no edit right), admins with edit
 *  rights (role Backend). Kept free of other services so the account-creating services can call it
 *  without a dependency cycle. */
class OfficialProjectService extends BaseService
{
    public function __construct(
        private readonly ProjectIntegration $projectIntegration,
        private readonly User $user,
    ) {}

    public function getModel(): Model
    {
        return $this->projectIntegration;
    }

    public static function officialKey(): string
    {
        return (string) config('postboy.official_integration_key');
    }

    /** Whether this integration marks the official project. Needs `createdBy` loaded. */
    public static function marksOfficialProject(?ProjectIntegration $integration): bool
    {
        return $integration !== null
            && $integration->key === self::officialKey()
            && $integration->createdBy?->is_admin === true;
    }

    /** The official project of this instance, or null before `postboy:official-project` has run. */
    public function officialProject(): ?Project
    {
        /** @var ProjectIntegration|null $integration */
        $integration = $this->getQuery()
            ->with('project')
            ->where('key', self::officialKey())
            ->whereHas('createdBy', fn ($q) => $q->where('is_admin', true))
            ->first();

        return $integration?->project;
    }

    /** True when an integration holds the official key but was not created by an admin (a squatted key). */
    public function officialKeyIsSquatted(): bool
    {
        return $this->getQuery()
            ->where('key', self::officialKey())
            ->whereDoesntHave('createdBy', fn ($q) => $q->where('is_admin', true))
            ->exists();
    }

    /** The account that will own the project on creation: the one with this email, else the oldest admin. */
    public function findOwnerCandidate(?string $email): ?User
    {
        $query = $this->user->newQuery();

        /** @var User|null */
        return $email !== null
            ? $query->where('email', $email)->first()
            : $query->where('is_admin', true)->orderBy('created_at')->orderBy('id')->first();
    }

    /** Adds a new account to the official project, if this instance has one. Idempotent. */
    public function addAccount(User $user): void
    {
        $project = $this->officialProject();

        if ($project !== null) {
            $this->ensureMember($project, $user);
        }
    }

    /** Adds every account that is not yet a member, and gives admins the edit right. Returns how many
     *  memberships were added. Idempotent, so it doubles as the repair step. */
    public function addAllAccounts(Project $project): int
    {
        $added = 0;

        $this->user->newQuery()->orderBy('id')->each(function (User $user) use ($project, &$added): void {
            $added += $this->ensureMember($project, $user) ? 1 : 0;
        });

        return $added;
    }

    private function ensureMember(Project $project, User $user): bool
    {
        $role = $user->is_admin ? ProjectRole::Backend : ProjectRole::Qa;

        /** @var ProjectMember|null $member */
        $member = $project->members()->where('user_id', $user->id)->first();

        if ($member === null) {
            $project->members()->create(['user_id' => $user->id, 'role' => $role]);

            return true;
        }

        if ($user->is_admin && $member->role === ProjectRole::Qa) {
            $member->update(['role' => ProjectRole::Backend]);
        }

        return false;
    }
}
