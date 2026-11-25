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
            /** @example 01JDYZR7YZ8B876VWXEFYZ6BAB */
            'id' => $area->id,
            /** @example 01JDTBTNWHJQG1M9MKM3E9PNJN */
            'project_id' => $area->project_id,
            /** @example Seller app */
            'name' => $area->name,
            /** @example 2 */
            'position' => $area->position,
            /** @example true */
            'is_default' => $area->is_default,
            /** @example ["01JDAD0S0NJZJQT10F45CV67GD","01JD2HR5E981MX4XW72BEV8DPB"] */
            'folder_ids' => $area->targets->whereNotNull('folder_id')->map(fn (AuthAreaTarget $target) => $target->folder_id)->values(),
            /** @example ["01JD252FMNYKGS050BM72Z67R5","01JDG9CHEVJHJVM5A3YDPBJ9WZ"] */
            'endpoint_ids' => $area->targets->whereNotNull('endpoint_id')->map(fn (AuthAreaTarget $target) => $target->endpoint_id)->values(),
            /** @example [] */
            'logins' => AuthLoginResource::collection($logins),
            // The viewer's own active login; with no selection, the area's first login (null with none).
            /** @example 01JDY14F0DYD07CHJZ614XJ5WF */
            'active_login_id' => $selected ?? $logins->first()?->id,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $area->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $area->updated_at,
        ];
    }
}
