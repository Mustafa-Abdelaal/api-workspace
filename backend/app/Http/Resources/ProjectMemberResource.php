<?php

namespace App\Http\Resources;

use App\Models\ProjectMember;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Crypt;

class ProjectMemberResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var ProjectMember $member */
        $member = $this->resource;
        $isPending = (bool) $this->user->must_change_password;
        $viewerIsOwner = $request->user()?->id === $this->project?->created_by;

        return [
            /** @example 01JDYVT74VWN0SMNCSRDTS4BWK */
            'id' => $this->id,
            /** @example 01JD4B8Q0SJ3T5J5WZYNMNMBGX */
            'project_id' => $this->project_id,
            /** @example 01JD2DA121WFJX43P1MSE76581 */
            'user_id' => $this->user_id,
            /** @example {"id":"01JDAQCDAV858S4NRHWZ03AXRV"} */
            'user' => [
                'id' => $this->user->id,
                'name' => $this->user->name,
                'email' => $this->user->email,
                'must_change_password' => $isPending,
            ],
            /** @example owner */
            'role' => $this->role->value,
            /** @example true */
            'can_edit' => $member->canEdit(),
            /** @example true */
            'edit_override' => $member->edit_override,
            /** @example Tmp-7Kq2-xR9p */
            'temp_password' => $this->when(
                $isPending && $viewerIsOwner,
                fn () => Crypt::decryptString($this->user->temp_password_encrypted)
            ),
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
