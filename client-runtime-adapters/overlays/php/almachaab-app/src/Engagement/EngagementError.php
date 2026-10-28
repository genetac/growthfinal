<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Raised for programming and validation errors (the TypeScript EngagementError). */
final class EngagementError extends \RuntimeException
{
    public string $errorCode;

    public function __construct(string $errorCode, ?string $message = null)
    {
        parent::__construct($message ?? $errorCode);
        $this->errorCode = $errorCode;
    }
}
