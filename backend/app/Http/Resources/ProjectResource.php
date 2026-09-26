<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProjectResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $user = $request->user();
        $members = $this->relationLoaded('members') ? $this->members : collect();
        $myMember = $members->where('user_id', $user?->id)->first();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'description' => $this->description,
            'base_url' => $this->base_url,
            'default_auth_type' => $this->default_auth_type?->value ?? 'none',
            'default_auth_config' => $this->default_auth_config,
            'is_verified' => (bool) $this->is_verified,
            'my_role' => $myMember?->role->value,
            'my_can_edit' => $myMember?->canEdit() ?? false,
            'member_count' => $members->count(),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
