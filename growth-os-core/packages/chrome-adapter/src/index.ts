export type ExtensionMessageType =
  | 'start-or-resume' | 'stop-scan' | 'get-live-dossier' | 'request-ai-job' | 'get-ai-jobs'
  | 'cancel-ai-job' | 'export-html-report' | 'request-final-review' | 'get-workflow' | 'update-workflow';
export interface ExtensionMessage<T = unknown> { type: ExtensionMessageType; requestId: string; payload: T; }
export interface ExtensionResponse<T = unknown> { ok: boolean; requestId: string; data?: T; error?: { code: string; message: string } }
export interface ChromeRuntimeAdapter {
  send<TRequest, TResponse>(message: ExtensionMessage<TRequest>): Promise<ExtensionResponse<TResponse>>;
}
