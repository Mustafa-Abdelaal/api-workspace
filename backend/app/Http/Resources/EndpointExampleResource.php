<?php

namespace App\Http\Resources;

use App\Models\EndpointExample;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EndpointExampleResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var EndpointExample $example */
        $example = $this->resource;

        return [
            /** @example 01JDE1ANYB8V25T5TZRXM1WSE3 */
            'id' => $this->id,
            /** @example 01JDGSTD4KW92QT36FJXR7YH8K */
            'endpoint_id' => $this->endpoint_id,
            /** @example Order found */
            'name' => $this->name,
            /** @example GET */
            'request_method' => $this->request_method,
            /** @example https://api.example.com/orders */
            'request_url' => $this->request_url,
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'request_headers' => $this->request_headers,
            /** @example [] */
            'request_query_params' => $this->request_query_params,
            /** @example quantity=2&sku=ABC-123 */
            'request_body' => $this->request_body,
            /** @example 200 */
            'response_status_code' => $this->response_status_code,
            /** @example quantity=2&sku=ABC-123 */
            'response_body' => $this->response_body,
            // UX-examples-text-headers: the documented response headers, and a body that isn't JSON.
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'response_headers' => $example->response_headers,
            /** @example quantity=2&sku=ABC-123 */
            'response_body_text' => $example->response_body_text,
            /** @example [] */
            'contract_snapshot' => $this->contract_snapshot,
            // A "From contract" example an import generated (UX-sync-no-examples): read-only in the UI
            // on a source-managed endpoint, rewritten by every import.
            /** @example true */
            'generated' => $example->generated,
            /** @example 2 */
            'order' => $this->order,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
