<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Crypt;

class ProjectMemberResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $isPending = (bool) $this->user->must_change_password;
        $viewerIsOwner = $request->user()?->id === $this->project?->created_by;

        return [
            'id' => $this->id,
            'project_id' => $this->project_id,
            'user_id' => $this->user_id,
            'user' => [
                'id' => $this->user->id,
                'name' => $this->user->name,
                'email' => $this->user->email,
                'must_change_password' => $isPending,
            ],
            'role' => $this->role->value,
            'temp_password' => $this->when(
                $isPending && $viewerIsOwner,
                fn () => Crypt::decryptString($this->user->temp_password_encrypted)
            ),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
