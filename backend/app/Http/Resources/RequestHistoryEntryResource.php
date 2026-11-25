<?php

namespace App\Http\Resources;

use App\Models\RequestHistoryEntry;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RequestHistoryEntryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var RequestHistoryEntry $entry */
        $entry = $this->resource;

        return [
            /** @example 01JDAZ0HM50DEVAVJXPV8HJ90X */
            'id' => $this->id,
            /** @example 01JDJDMX8387M1TS4DPQWKWDMQ */
            'endpoint_id' => $this->endpoint_id,
            /** @example request */
            'kind' => $entry->kind->value,
            /** @example GET */
            'method' => $this->method,
            /** @example https://api.example.com/orders */
            'url' => $this->url,
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'request_headers' => $this->request_headers,
            /** @example quantity=2&sku=ABC-123 */
            'request_body' => $this->request_body,
            /** @example 200 */
            'response_status_code' => $this->response_status_code,
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'response_headers' => $this->response_headers,
            /** @example quantity=2&sku=ABC-123 */
            'response_body' => $this->response_body,
            /** @example 142 */
            'duration_ms' => $this->duration_ms,
            // Null on rows saved before ADR 039 §8, and on requests sent without a named login.
            /** @example Seller */
            'auth_login_name' => $entry->auth_login_name,
            // Who sent it (UX-history-no-sender): the sender's id and name; null on rows saved before it,
            // and after the member's account is deleted (removal from a project keeps the name).
            /** @example 01JDAFM1YV8DE5WVEQMZMB258S */
            'sent_by' => $entry->sent_by,
            /** @example Maya Cohen */
            'sent_by_name' => $entry->sender?->name,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
        ];
    }
}
