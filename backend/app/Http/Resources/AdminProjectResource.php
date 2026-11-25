<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AdminProjectResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            /** @example 01JD2HJX2VA96F254QRQAH6D87 */
            'id' => $this->id,
            /** @example Pharmacy API */
            'name' => $this->name,
            /** @example false */
            'is_verified' => (bool) $this->is_verified,
            /** @example {"id":"01JDEKYXYHJBRQYBYKGNTQWQR5"} */
            'created_by' => $this->createdBy ? [
                'id' => $this->createdBy->id,
                'name' => $this->createdBy->name,
                'email' => $this->createdBy->email,
            ] : null,
            /** @example 3 */
            'endpoint_count' => $this->endpoints_count,
            /** @example 3 */
            'member_count' => $this->members_count,
            /** @example 3 */
            'folder_count' => $this->folders_count,
            /** @example 3 */
            'environment_count' => $this->environments_count,
            /** @example 3 */
            'dto_count' => $this->dtos_count,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
        ];
    }
}
