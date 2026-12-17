<?php

namespace App\Services;

use App\Models\IntegrationUserToken;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Personal sync codes (ADR 037 §2). Each member who may edit the project (ADR 025) generates,
 *  rotates and revokes their own code; the project owner sees every member's code row (never the
 *  secret) and may revoke any of them. Removing a member revokes theirs (`ProjectMemberService`). */
class IntegrationUserTokenService extends BaseService
{
    /** Tells a personal code apart from the project code's `pbi_`. */
    public const PREFIX = 'pbu_';

    private const ONE_PER_MEMBER_MESSAGE = 'You already have a personal code for this integration. Rotate it to get a new one.';

    public function __construct(
        private readonly IntegrationUserToken $integrationUserToken,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->integrationUserToken;
    }

    /** The owner gets every member's code row; anyone else only their own. */
    public function list(ProjectIntegration $integration, User $actor): Collection
    {
        return $this->getQuery()
            ->with('user')
            ->where('project_integration_id', $integration->id)
            ->when($integration->project->created_by !== $actor->id, fn ($q) => $q->where('user_id', $actor->id))
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();
    }

    /** Generates the caller's own code; one per member and integration, so a second is a 422. */
    public function create(ProjectIntegration $integration, User $actor): IntegrationUserToken
    {
        $this->projectMemberService->assertCanEdit($integration->project, $actor);

        if ($this->getQuery()->where('project_integration_id', $integration->id)->where('user_id', $actor->id)->exists()) {
            throw ValidationException::withMessages(['code' => [self::ONE_PER_MEMBER_MESSAGE]]);
        }

        $token = $this->generateToken();

        // A concurrent generate passes the check above too; the unique index stops the second
        // insert, which then gets the same 422 instead of a 500.
        try {
            /** @var IntegrationUserToken $userToken */
            $userToken = $this->getQuery()->create([
                'project_integration_id' => $integration->id,
                'user_id' => $actor->id,
                'token_hash' => hash('sha256', $token),
                'token_last_four' => substr($token, -4),
            ]);
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['code' => [self::ONE_PER_MEMBER_MESSAGE]]);
        }
        $userToken->plainToken = $token;
        $userToken->setRelation('user', $actor);

        return $userToken;
    }

    /** The caller's own code, or any code of a project the caller owns; 404 otherwise. */
    public function findForActor(User $actor, string $id): IntegrationUserToken
    {
        /** @var IntegrationUserToken $userToken */
        $userToken = $this->getQuery()->with(['user', 'integration.project'])->findOrFail($id);
        if ($userToken->user_id !== $actor->id && $userToken->integration->project->created_by !== $actor->id) {
            throw new ModelNotFoundException;
        }

        return $userToken;
    }

    /** Only the code's own member rotates it, while they may still edit the project; the previous
     *  code stops authenticating immediately. */
    public function rotate(IntegrationUserToken $userToken, User $actor): IntegrationUserToken
    {
        if ($userToken->user_id !== $actor->id) {
            throw new ModelNotFoundException;
        }
        $this->projectMemberService->assertCanEdit($userToken->integration->project, $actor);

        $token = $this->generateToken();
        $userToken->update([
            'token_hash' => hash('sha256', $token),
            'token_last_four' => substr($token, -4),
        ]);
        $userToken->plainToken = $token;

        return $userToken;
    }

    /** The code's own member (even one whose edit right was withdrawn) or the project owner. */
    public function revoke(IntegrationUserToken $userToken, User $actor): void
    {
        if ($userToken->user_id !== $actor->id && $userToken->integration->project->created_by !== $actor->id) {
            throw new ModelNotFoundException;
        }
        $userToken->delete();
    }

    /** The ids of everyone who holds a personal code, for the daily iSupply recheck (ADR 040 §7). */
    public function holderIds(): \Illuminate\Support\Collection
    {
        return $this->getQuery()->distinct()->pluck('user_id');
    }

    /** Every personal code the member holds, in any project: IAM refused their access (ADR 040 §7). */
    public function revokeAllFor(User $user): void
    {
        $this->getQuery()->where('user_id', $user->id)->delete();
    }

    /** The push credential check for a personal code: like the project code, an unknown key and a
     *  wrong code are indistinguishable to the caller. A match records when the code was used. */
    public function authenticate(string $key, string $token): ?IntegrationUserToken
    {
        /** @var IntegrationUserToken|null $userToken */
        $userToken = $this->getQuery()
            ->with(['integration', 'user'])
            ->where('token_hash', hash('sha256', $token))
            ->whereHas('integration', fn ($q) => $q->where('key', $key))
            ->first();
        // Using a code isn't an edit of it, so `updated_at` stays as the last generate or rotate.
        if ($userToken !== null) {
            IntegrationUserToken::withoutTimestamps(fn () => $userToken->forceFill(['last_used_at' => now()])->save());
        }

        return $userToken;
    }

    private function generateToken(): string
    {
        return self::PREFIX.Str::random(40);
    }
}
