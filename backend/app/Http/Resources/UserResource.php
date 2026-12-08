<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class UserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            /** @example 01JDE9GNE32H456Z29MN8ST567 */
            'id' => $this->id,
            /** @example Maya Cohen */
            'name' => $this->name,
            /** @example maya.cohen@example.com */
            'email' => $this->email,
            /** @example false */
            'is_admin' => (bool) $this->is_admin,
            /** @example true */
            'must_change_password' => (bool) $this->must_change_password,
            /** @example true */
            'has_password' => $this->resource->password !== null,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
        ];
    }
}
