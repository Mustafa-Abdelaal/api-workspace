<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProjectDefaultHeaderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            /** @example 01JD29CDYSA7JFTQ6HG7J3AKPN */
            'id' => $this->id,
            /** @example 01JD0XM12DPKWQRDWZRBE9A30Q */
            'project_id' => $this->project_id,
            /** @example Accept */
            'key' => $this->key,
            /** @example application/json */
            'value' => $this->value,
            /** @example 2 */
            'order' => $this->order,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
