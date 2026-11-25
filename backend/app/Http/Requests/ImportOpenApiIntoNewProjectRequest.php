<?php

namespace App\Http\Requests;

/** The file import into a new project: the import body plus the new project's name. */
class ImportOpenApiIntoNewProjectRequest extends ImportOpenApiRequest
{
    public function rules(): array
    {
        $rules = parent::rules();

        // The parent's rules, keyed here so the API document carries each field's example.
        return [
            ...$rules,
            /** @example false */
            'dry_run' => $rules['dry_run'],
            /** @example false */
            'override' => $rules['override'],
            /** @example null */
            'environment' => $rules['environment'],
            /** @example {"generator":"dedoc/scramble","commit":"4f2a9c1"} */
            'source' => $rules['source'],
            /** @example {"openapi":"3.1.0","info":{"title":"Orders API","version":"1.0.0"},"paths":{"/orders":{"get":{"summary":"List orders","responses":{"200":{"description":"The shop's orders.","content":{"application/json":{"example":{"data":[{"id":"01JD5Z8Q3K7M2N4P6R8T0V2X4Y","status":"paid"}]}}}}}}}}} */
            'spec' => $rules['spec'],
            /** @example Pharmacy API */
            'name' => ['required', 'string', 'max:255'],
        ];
    }
}
