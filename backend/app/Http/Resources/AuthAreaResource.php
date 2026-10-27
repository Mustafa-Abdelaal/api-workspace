<?php

namespace App\Http\Resources;

use App\Models\AuthArea;
use App\Models\AuthAreaTarget;
use App\Models\AuthLogin;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** An auth area with its targets, its logins and the viewer's own active login (ADR 039 §1, §3).
 *  `AuthAreaService` loads `selections` with the viewer's row only. */
class AuthAreaResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var AuthArea $area */
        $area = $this->resource;
        /** @var Collection<int, AuthLogin> $logins */
        $logins = $area->logins;
        $selected = $area->selections->first()?->auth_login_id;

        return [
            'id' => $area->id,
            'project_id' => $area->project_id,
            'name' => $area->name,
            'position' => $area->position,
            'is_default' => $area->is_default,
            'folder_ids' => $area->targets->whereNotNull('folder_id')->map(fn (AuthAreaTarget $target) => $target->folder_id)->values(),
            'endpoint_ids' => $area->targets->whereNotNull('endpoint_id')->map(fn (AuthAreaTarget $target) => $target->endpoint_id)->values(),
            'logins' => AuthLoginResource::collection($logins),
            // The viewer's own active login; with no selection, the area's first login (null with none).
            'active_login_id' => $selected ?? $logins->first()?->id,
            'created_at' => $area->created_at,
            'updated_at' => $area->updated_at,
        ];
    }
}
