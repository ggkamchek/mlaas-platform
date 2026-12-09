import type {
  ApiKey,
  ApiKeyCreated,
  Dataset,
  MLModel,
  PredictionResponse,
  TrainingJob,
  User,
} from "./types";

const CORE =
  (import.meta.env.VITE_CORE_API_URL as string | undefined) ||
  "http://localhost:8000";
const INFERENCE =
  (import.meta.env.VITE_INFERENCE_URL as string | undefined) ||
  "http://localhost:8001";

const TOKEN_KEY = "automl_token";
const LAST_KEY = "automl_last_key";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getLastApiKey(): string {
  return localStorage.getItem(LAST_KEY) || "";
}

export function setLastApiKey(key: string): void {
  localStorage.setItem(LAST_KEY, key);
}

async function parse<T>(res: Response): Promise<T> {
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const detail = data?.detail ?? res.statusText;
    throw new Error(
      typeof detail === "string" ? detail : JSON.stringify(detail)
    );
  }
  return data as T;
}

async function core<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${CORE}${path}`, { ...options, headers });
  return parse<T>(res);
}

export const api = {
  register: (email: string, password: string) =>
    core<User>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  login: (email: string, password: string) =>
    core<{ access_token: string; token_type: string }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => core<User>("/api/v1/auth/me"),

  listKeys: () => core<ApiKey[]>("/api/v1/api-keys"),
  createKey: (name: string) =>
    core<ApiKeyCreated>("/api/v1/api-keys", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteKey: (id: string) =>
    core<null>(`/api/v1/api-keys/${id}`, { method: "DELETE" }),

  listDatasets: () => core<Dataset[]>("/api/v1/datasets"),
  uploadDataset: (file: File, name: string) => {
    const form = new FormData();
    form.append("file", file);
    if (name) form.append("name", name);
    return core<Dataset>("/api/v1/datasets", { method: "POST", body: form });
  },
  deleteDataset: (id: string) =>
    core<null>(`/api/v1/datasets/${id}`, { method: "DELETE" }),

  listJobs: () => core<TrainingJob[]>("/api/v1/training-jobs"),
  createJob: (payload: {
    dataset_id: string;
    task_type: string;
    target_column: string;
    training_config: {
      feature_columns: string[] | null;
      cv_folds: number;
      sort_metric: string | null;
      time_budget_sec: number;
      allowed_models: string[];
    };
  }) =>
    core<TrainingJob>("/api/v1/training-jobs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listModels: () => core<MLModel[]>("/api/v1/models"),

  predict: (modelId: string, apiKey: string, features: Record<string, unknown>) =>
    fetch(`${INFERENCE}/v1/predict/${modelId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(features),
    }).then((res) => parse<PredictionResponse>(res)),
};
