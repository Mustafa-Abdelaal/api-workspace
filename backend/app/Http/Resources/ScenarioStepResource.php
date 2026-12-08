<?php

namespace App\Http\Resources;

use App\Models\ScenarioStep;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ScenarioStepResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var ScenarioStep $step */
        $step = $this->resource;

        return [
            /** @example 01JDMKJ18KJ1PSJVRBA9E3WDRN */
            'id' => $this->id,
            /** @example 01JDYD0V8HCVPQ85MDG10DJFJH */
            'scenario_suite_id' => $this->scenario_suite_id,
            /** @example 01JDM14X0S2FJF89AB6SR5T7J5 */
            'endpoint_id' => $this->endpoint_id,
            /** @example 3 */
            'sort_order' => $this->sort_order,
            /** @example Place an order */
            'label' => $this->label,
            /** @example GET */
            'method' => $this->method,
            /** @example https://api.example.com/orders */
            'url' => $this->url,
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'headers' => $this->headers,
            /** @example [{"key":"id","value":"01JD5Z8Q3K7M2N4P6R8T0V2X4Y"}] */
            'path_params' => $this->path_params,
            /** @example quantity=2&sku=ABC-123 */
            'body' => $this->body,
            // How `body` is read: null/form/raw is the JSON body; multipart is a list of Form-data parts and
            // binary is {file_name}. A file is never stored, only its name (UX-workflow-file-upload).
            /** @example multipart */
            'body_mode' => $step->body_mode,
            /** @example [] */
            'assertions' => $this->assertions,
            /** @example [] */
            'extract' => $this->extract,
            /** @example 3 */
            'thread_count' => $this->thread_count,
            /** @example 142 */
            'delay_ms' => $this->delay_ms,
            /** @example bearer */
            'auth_type' => $this->auth_type,
            /** @example {"token":"{{token}}"} */
            'auth_config' => $this->auth_config,
            /** @example true */
            'blocking' => $this->blocking,
            // "Run as" (ADR 039 §7): null follows the runner's active login in the step's area.
            /** @example 01JDRNP98BA5G1ANJVP9RNYXGD */
            'auth_login_id' => $step->auth_login_id,
            // `false`: runs skip this step (UX-workflow-postman-runner-parity).
            /** @example true */
            'enabled' => $step->enabled,
            // Bound to a member's local-only endpoint (ADR 037 §6.3): their name, shown to everyone,
            // including members who can't open the endpoint. Null for a shared or no endpoint.
            /** @example Maya Cohen */
            'endpoint_private_to' => $step->endpoint?->localOwner?->name,
            // Set when sync deleted the endpoint this step was bound to (ADR 037 §5, §6.4): that
            // endpoint's method and path. Cleared only by binding the step again. Who dismissed the
            // editor's note, and when; null until someone does.
            /** @example POST /orders */
            'detached_from' => $step->detached_from,
            /** @example Maya Cohen */
            'detached_dismissed_by_name' => $step->detachedDismissedBy?->name,
            /** @example 2026-11-24T09:30:00.000000Z */
            'detached_dismissed_at' => $step->detached_dismissed_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
