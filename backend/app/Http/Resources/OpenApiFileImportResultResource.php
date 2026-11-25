<?php

namespace App\Http\Resources;

use App\Services\SourceSync\ImportResult;
use Illuminate\Http\Request;

/** The file import reply: the push's reply plus the project imported into (`null` after a dry run
 *  into a new project, which kept nothing). */
class OpenApiFileImportResultResource extends OpenApiImportResultResource
{
    public function toArray(Request $request): array
    {
        /** @var ImportResult $result */
        $result = $this->resource;

        return [
            ...parent::toArray($request),
            /** @example 01JDCZ2KCNGF2QMSRQ8KJV8QWF */
            'project_id' => $result->projectId,
        ];
    }
}
