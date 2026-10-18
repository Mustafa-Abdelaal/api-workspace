<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** What removing a stored contract would do (ADR 037 §5), for the Integrations tab's confirm dialog:
 *  the endpoints sync would delete (key and name), the Workflow steps it would detach, how many shared
 *  synced endpoints the project has, and whether the removal needs `allow_mass_delete`. */
class ContractRemovalPreviewResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var array{deleted: list<array{key: string, name: string}>, detached_steps: list<array<string, string>>, synced: int, mass_delete: bool} $preview */
        $preview = $this->resource;

        return [
            'deleted' => $preview['deleted'],
            'detached_steps' => $preview['detached_steps'],
            'synced' => $preview['synced'],
            'mass_delete' => $preview['mass_delete'],
        ];
    }
}
