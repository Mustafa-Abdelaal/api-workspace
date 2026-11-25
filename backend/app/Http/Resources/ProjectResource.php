<?php

namespace App\Http\Resources;

use App\Models\Project;
use App\Services\OfficialProjectService;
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
            /** @example 01JDYZ6DYNA3MV4F25GV8F0XWD */
            'id' => $this->id,
            /** @example Pharmacy API */
            'name' => $this->name,
            /** @example Orders, stock and prescriptions for the pharmacy app. */
            'description' => $this->description,
            /** @example https://staging.example.com */
            'base_url' => $this->base_url,
            /** @example bearer */
            'default_auth_type' => $this->default_auth_type?->value ?? 'none',
            /** @example {"token":"{{token}}"} */
            'default_auth_config' => $this->default_auth_config,
            /** @example false */
            'is_verified' => (bool) $this->is_verified,
            /** @example backend */
            'my_role' => $myMember?->role->value,
            /** @example true */
            'my_can_edit' => $myMember?->canEdit() ?? false,
            /** @example 3 */
            'member_count' => $members->count(),
            /** @example false */
            'is_official' => $this->isOfficial(),
            /**
             * The display name of the account that owns the project (its creator; ownership never moves).
             *
             * @example Sara Ali
             */
            'owner_name' => $this->ownerName(),
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }

    /** The list, find and create queries load `createdBy:id,name`; anywhere else it loads lazily. */
    private function ownerName(): string
    {
        /** @var Project $project */
        $project = $this->resource;

        return $project->createdBy->name;
    }

    /** Needs `integration.createdBy` loaded (the project list and find queries do); false otherwise. */
    private function isOfficial(): bool
    {
        /** @var Project $project */
        $project = $this->resource;

        return $project->relationLoaded('integration')
            && OfficialProjectService::marksOfficialProject($project->integration);
    }
}
