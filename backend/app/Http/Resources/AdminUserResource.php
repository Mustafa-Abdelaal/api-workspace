<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AdminUserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            /** @example 01JDAB4FYD65G1JSTKMFTXAX0Q */
            'id' => $this->id,
            /** @example Maya Cohen */
            'name' => $this->name,
            /** @example maya.cohen@example.com */
            'email' => $this->email,
            /** @example false */
            'is_admin' => (bool) $this->is_admin,
            /** @example true */
            'must_change_password' => (bool) $this->must_change_password,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example [{"id":"01JD8DYHCZMNCQPZJNRK8NEX8B","name":"Pharmacy API","role":"editor"}] */
            'projects' => $this->projectMemberships->map(fn ($membership) => [
                'id' => $membership->project->id,
                'name' => $membership->project->name,
                'role' => $membership->role->value,
                'is_verified' => (bool) $membership->project->is_verified,
            ])->values(),
        ];
    }
}
