<?php

namespace App\Services;

use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

class TeamService extends BaseService
{
    public function __construct(private readonly Team $team) {}

    public function getModel(): Model
    {
        return $this->team;
    }

    public function list(): Collection
    {
        return $this->getQuery()->orderBy('name')->get();
    }

    public function getDefault(): ?Team
    {
        /** @var Team|null */
        return $this->getQuery()->where('name', 'Backend')->first();
    }

    public function addMember(Team $team, User $user): TeamMember
    {
        /** @var TeamMember */
        return $team->members()->create(['user_id' => $user->id]);
    }
}
