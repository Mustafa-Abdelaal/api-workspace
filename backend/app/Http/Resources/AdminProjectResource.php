<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AdminProjectResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'is_verified' => (bool) $this->is_verified,
            'created_by' => $this->createdBy ? [
                'id' => $this->createdBy->id,
                'name' => $this->createdBy->name,
                'email' => $this->createdBy->email,
            ] : null,
            'endpoint_count' => $this->endpoints_count,
            'member_count' => $this->members_count,
            'folder_count' => $this->folders_count,
            'environment_count' => $this->environments_count,
            'dto_count' => $this->dtos_count,
            'created_at' => $this->created_at,
        ];
    }
}
