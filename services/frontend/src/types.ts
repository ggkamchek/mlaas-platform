export interface User {
  id: string;
  email: string;
  is_active: boolean;
  created_at: string;
}

export interface ApiKey {
  id: string;
  name: string;
  key_prefix: string;
  is_active: boolean;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface ApiKeyCreated extends ApiKey {
  api_key: string;
}

export interface ColumnMeta {
  name: string;
  dtype: string;
  nullable: boolean;
  null_count: number;
  unique_count: number;
  sample_values: unknown[];
}

export interface SchemaMetadata {
  delimiter: string;
  encoding: string;
  columns: ColumnMeta[];
}

export interface Dataset {
  id: string;
  name: string;
  original_filename: string;
  file_size_bytes: number;
  row_count: number;
  column_count: number;
  schema_metadata: SchemaMetadata;
  created_at: string;
}

export interface TrainingConfig {
  feature_columns: string[] | null;
  cv_folds: number;
  sort_metric: string | null;
  time_budget_sec: number;
  allowed_models: string[];
}

export type JobStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
export type TaskType = "classification" | "regression";

export interface TrainingJob {
  id: string;
  dataset_id: string | null;
  task_type: TaskType;
  target_column: string;
  status: JobStatus;
  training_config: TrainingConfig;
  celery_task_id: string | null;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface FeatureContract {
  name: string;
  type: "float" | "int" | "string" | "bool";
  required: boolean;
  default: unknown;
  encoding: "ordinal" | "onehot" | null;
  categories: string[] | null;
}

export interface ModelInputSchema {
  features: FeatureContract[];
  target_column: string;
  class_labels: Record<string, string> | null;
}

export interface ModelMetrics {
  primary_metric: string;
  scores: Record<string, number>;
}

export interface MLModel {
  id: string;
  training_job_id: string;
  name: string;
  algorithm_name: string;
  task_type: TaskType;
  metrics: ModelMetrics;
  input_schema: ModelInputSchema;
  is_active: boolean;
  onnx_size_bytes: number;
  created_at: string;
}

export interface PredictionResponse {
  model_id: string;
  task_type: TaskType;
  prediction: string | number;
  probabilities: Record<string, number> | null;
}
