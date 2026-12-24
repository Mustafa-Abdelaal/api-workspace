<?php

namespace App\Http\Requests\Proxy;

use App\DataTransferObjects\EndpointDTO;
use App\DataTransferObjects\ProxyRequestDTO;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Validator;

class ProxyRequestRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * A multipart send can't carry a nested object in a form field, so its headers arrive as one JSON
     * text; they are read back into the same array a JSON send holds.
     */
    protected function prepareForValidation(): void
    {
        $headers = $this->input('headers');
        if (is_string($headers)) {
            $decoded = json_decode($headers, true);
            $this->merge(['headers' => is_array($decoded) ? $decoded : $headers]);
        }
    }

    public function rules(): array
    {
        return [
            /** @example GET */
            'method' => ['required', 'string', 'in:GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS'],
            /** @example https://api.example.com/orders */
            'url' => ['required', 'string', 'url:http,https'],
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'headers' => ['array'],
            /**
             * Names of the `headers` that carry a credential. They are not sent on when the target redirects to another origin; common names such as Authorization and X-API-Key never are.
             *
             * @example ["X-Access-Code"]
             */
            'credential_headers' => ['nullable', 'array'],
            'credential_headers.*' => ['nullable', 'string'],
            /** @example quantity=2&sku=ABC-123 */
            'body' => ['nullable', 'string', 'prohibits:parts,binary'],
            /**
             * Seconds to wait for the whole reply, redirects included, up to 300; 30 when left out.
             *
             * @example 60
             */
            'timeout_seconds' => ['nullable', 'integer', 'min:1', 'max:'.EndpointDTO::MAX_WAIT_SECONDS],
            /**
             * One file sent as the whole body (a Binary send, as a multipart/form-data upload), up to 10 MB; its Content-Type goes in `headers`.
             *
             * @example report.pdf
             */
            'binary' => ['nullable', 'file', 'max:'.ProxyRequestDTO::MAX_FILE_KB, 'prohibits:parts'],
            /**
             * Form-data parts, in order, for a multipart upload (send the request as multipart/form-data).
             *
             * @example [{"name":"title","value":"Holiday"}]
             */
            'parts' => ['nullable', 'array', 'max:'.ProxyRequestDTO::MAX_PARTS],
            /** @example avatar */
            'parts.*.name' => ['required', 'string', 'max:255'],
            /** The text of a Text part; leave out for a File part. */
            'parts.*.value' => ['nullable', 'string'],
            /** The file of a File part, up to 10 MB; all files of one send together up to 20 MB. */
            'parts.*.file' => ['nullable', 'file', 'max:'.ProxyRequestDTO::MAX_FILE_KB],
        ];
    }

    /** @return array<int, \Closure(Validator): void> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            $total = collect($this->file('parts') ?? [])
                ->sum(fn ($part) => ($part['file'] ?? null) instanceof UploadedFile ? $part['file']->getSize() : 0);
            if ($total > ProxyRequestDTO::MAX_TOTAL_BYTES) {
                $validator->errors()->add('parts', 'The files together may not be larger than 20 MB.');
            }
        }];
    }
}
