import { API_BASE_URL } from "@/lib/config";

export type HealthResponse = {
  status: string;
  service: string;
  version: string;
};

const HEALTH_TIMEOUT_MS = 5000;

export type MeResponse = {
  id: string;
  clerk_user_id: string;
  created_at: string;
};

export async function fetchMe(token: string): Promise<MeResponse> {
  const response = await fetch(`${API_BASE_URL}/api/v1/me`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Backend responded with HTTP ${response.status}`);
  }

  return (await response.json()) as MeResponse;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/v1/health`, {
    cache: "no-store",
    signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Backend responded with HTTP ${response.status}`);
  }

  return (await response.json()) as HealthResponse;
}
