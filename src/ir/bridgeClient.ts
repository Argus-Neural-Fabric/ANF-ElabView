import type { DesignIR } from './types';
import { validateDesignIR } from './validate';

export interface BridgeConfig {
  /** Base URL of a local or remote Slang/pyslang elaboration bridge server. */
  baseUrl: string;
  /** Optional top module override passed to the bridge. */
  topModule?: string;
  /** Optional filelist or source root known to the bridge server. */
  filelistPath?: string;
}

export interface BridgeHealth {
  ok: boolean;
  backend?: string;
  slangVersion?: string;
  error?: string;
}

export interface ElaborateRequest {
  topModule: string;
  filelistPath?: string;
  files?: string[];
  includeDirs?: string[];
  svCode?: string;
  defines?: Record<string, string>;
  parameterOverrides: Record<string, number | string>;
}

/**
 * Probes the HTTP JSON health endpoint (`GET /api/v1/health`) of a Slang/pyslang Bridge.
 */
export async function checkBridgeHealth(config: BridgeConfig): Promise<BridgeHealth> {
  const url = `${config.baseUrl.replace(/\/$/, '')}/api/v1/health`;
  try {
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} ${res.statusText}` };
    }
    const data = (await res.json()) as { backend?: string; slangVersion?: string };
    return { ok: true, backend: data.backend ?? 'slang-bridge', slangVersion: data.slangVersion };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Sends a parameterized elaboration request (`POST /api/v1/elaborate`) to a Slang Bridge
 * and validates the returned Elaborated Design IR v1 document.
 */
export async function elaborateViaBridge(
  config: BridgeConfig,
  request: ElaborateRequest
): Promise<{ ok: true; design: DesignIR } | { ok: false; errors: string[] }> {
  const url = `${config.baseUrl.replace(/\/$/, '')}/api/v1/elaborate`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    if (!res.ok) {
      const body = await res.text();
      return { ok: false, errors: [`Bridge error HTTP ${res.status}: ${body || res.statusText}`] };
    }
    const raw: unknown = await res.json();
    return validateDesignIR(raw);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }
}

export function parseIRJsonText(
  jsonText: string
): { ok: true; design: DesignIR } | { ok: false; errors: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, errors: [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`] };
  }
  return validateDesignIR(parsed);
}

export function exportIRJson(design: DesignIR): string {
  return JSON.stringify(design, null, 2);
}
