<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ProxyRequestDTO;
use App\Exceptions\SsrfViolationException;
use App\Http\Requests\Proxy\ProxyRequestRequest;
use App\Services\ProxyService;
use Illuminate\Http\JsonResponse;

class ProxyController extends BaseController
{
    public function __construct(private readonly ProxyService $proxyService) {}

    public function dispatch(ProxyRequestRequest $request): JsonResponse
    {
        try {
            $result = $this->proxyService->execute(ProxyRequestDTO::fromArray($request->validated()));
        } catch (SsrfViolationException $e) {
            return response()->json(['message' => $e->getMessage()], 403);
        }

        return response()->json($result);
    }
}
