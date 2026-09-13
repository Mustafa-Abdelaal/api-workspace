<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AdminUserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'is_admin' => (bool) $this->is_admin,
            'must_change_password' => (bool) $this->must_change_password,
            'created_at' => $this->created_at,
            'projects' => $this->projectMemberships->map(fn ($membership) => [
                'id' => $membership->project->id,
                'name' => $membership->project->name,
                'role' => $membership->role->value,
                'is_verified' => (bool) $membership->project->is_verified,
            ])->values(),
        ];
    }
}
