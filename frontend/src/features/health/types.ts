export interface HealthPayload {
  status: string;
  service: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface DatabaseHealthPayload {
  status: string;
  engine: string;
  version: string;
  latencyMs: number;
}
