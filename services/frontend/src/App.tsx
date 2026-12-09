import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  getLastApiKey,
  getToken,
  setLastApiKey,
  setToken,
} from "./api";
import type {
  ApiKey,
  ApiKeyCreated,
  Dataset,
  FeatureContract,
  MLModel,
  PredictionResponse,
  TrainingJob,
  User,
} from "./types";

const MODEL_OPTIONS = ["lr", "rf", "lightgbm", "xgboost"];

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

const CARD =
  "rounded-xl border border-slate-800 bg-slate-900/60 p-4 shadow-sm";
const INPUT =
  "w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500";
const BTN =
  "rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50";
const BTN_GHOST =
  "rounded-md border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50";
const BTN_DANGER =
  "rounded-md border border-red-800 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950 disabled:opacity-50";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

function taskTypeLabel(value: string): string {
  if (value === "classification") return "классификация";
  if (value === "regression") return "регрессия";
  return value;
}

function featureTypeLabel(value: string): string {
  const map: Record<string, string> = {
    float: "вещественный",
    int: "целый",
    string: "строка",
    bool: "логический",
  };
  return map[value] ?? value;
}

function StatusBadge({ status }: { status: TrainingJob["status"] }) {
  const colors: Record<string, string> = {
    PENDING: "bg-amber-900/50 text-amber-300",
    RUNNING: "bg-blue-900/50 text-blue-300",
    COMPLETED: "bg-emerald-900/50 text-emerald-300",
    FAILED: "bg-red-900/50 text-red-300",
  };
  const labels: Record<string, string> = {
    PENDING: "в очереди",
    RUNNING: "в работе",
    COMPLETED: "готово",
    FAILED: "ошибка",
  };
  return (
    <span className={cx("rounded px-2 py-0.5 text-xs", colors[status])}>
      {labels[status] ?? status}
    </span>
  );
}

function AuthScreen({ onAuthed }: { onAuthed: (user: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "register") await api.register(email, password);
      const tokens = await api.login(email, password);
      setToken(tokens.access_token);
      onAuthed(await api.me());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className={cx(CARD, "w-full max-w-sm space-y-4")}>
        <h1 className="text-xl font-semibold">AutoML Платформа</h1>
        <p className="text-sm text-slate-400">
          {mode === "login"
            ? "Войдите, чтобы продолжить"
            : "Создайте аккаунт"}
        </p>
        <input
          className={INPUT}
          placeholder="Электронная почта"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          className={INPUT}
          placeholder="Пароль (минимум 8 символов)"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button className={cx(BTN, "w-full")} disabled={busy}>
          {busy
            ? "Подождите..."
            : mode === "login"
            ? "Войти"
            : "Зарегистрироваться"}
        </button>
        <button
          type="button"
          className="w-full text-xs text-slate-400 hover:text-slate-200"
          onClick={() => setMode(mode === "login" ? "register" : "login")}
        >
          {mode === "login"
            ? "Нет аккаунта? Зарегистрироваться"
            : "Есть аккаунт? Войти"}
        </button>
      </form>
    </div>
  );
}

function ApiKeysPanel() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setKeys(await api.listKeys());
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const key = await api.createKey(name || "по умолчанию");
      setCreated(key);
      setLastApiKey(key.api_key);
      setName("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(id: string) {
    try {
      await api.deleteKey(id);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={create} className={cx(CARD, "flex flex-wrap items-end gap-3")}>
        <div className="flex-1">
          <label className="mb-1 block text-xs text-slate-400">
            Название ключа
          </label>
          <input
            className={INPUT}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="например, production"
          />
        </div>
        <button className={BTN}>Создать API-ключ</button>
      </form>

      {created && (
        <div className="rounded-xl border border-emerald-800 bg-emerald-950/40 p-4">
          <p className="text-sm text-emerald-300">
            Скопируйте ключ сейчас — он показывается только один раз:
          </p>
          <code className="mt-2 block break-all rounded bg-slate-950 p-2 text-xs text-emerald-200">
            {created.api_key}
          </code>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className={CARD}>
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2">Название</th>
              <th>Префикс</th>
              <th>Активен</th>
              <th>Создан</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key.id} className="border-t border-slate-800">
                <td className="py-2">{key.name}</td>
                <td className="font-mono text-xs">{key.key_prefix}…</td>
                <td>{key.is_active ? "да" : "нет"}</td>
                <td className="text-xs text-slate-400">
                  {new Date(key.created_at).toLocaleString("ru-RU")}
                </td>
                <td className="text-right">
                  <button className={BTN_DANGER} onClick={() => remove(key.id)}>
                    Удалить
                  </button>
                </td>
              </tr>
            ))}
            {keys.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-center text-slate-500">
                  Ключей пока нет
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DatasetsPanel() {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDatasets(await api.listDatasets());
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await api.uploadDataset(file, name);
      setFile(null);
      setName("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Удалить этот датасет?")) return;
    try {
      await api.deleteDataset(id);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={upload} className={cx(CARD, "flex flex-wrap items-end gap-3")}>
        <div className="flex-1">
          <label className="mb-1 block text-xs text-slate-400">CSV-файл</label>
          <input
            type="file"
            accept=".csv"
            className={INPUT}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
        <div className="w-48">
          <label className="mb-1 block text-xs text-slate-400">
            Название (необязательно)
          </label>
          <input
            className={INPUT}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <button className={BTN} disabled={busy || !file}>
          {busy ? "Загрузка..." : "Загрузить"}
        </button>
      </form>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="space-y-3">
        {datasets.map((dataset) => (
          <div key={dataset.id} className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium">{dataset.name}</p>
                <p className="text-xs text-slate-400">
                  {dataset.row_count} строк · {dataset.column_count} колонок ·{" "}
                  {formatBytes(dataset.file_size_bytes)} · разделитель "
                  {dataset.schema_metadata.delimiter}" · кодировка{" "}
                  {dataset.schema_metadata.encoding}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  className={BTN_GHOST}
                  onClick={() =>
                    setExpanded(expanded === dataset.id ? null : dataset.id)
                  }
                >
                  {expanded === dataset.id ? "Скрыть схему" : "Показать схему"}
                </button>
                <button className={BTN_DANGER} onClick={() => remove(dataset.id)}>
                  Удалить
                </button>
              </div>
            </div>
            {expanded === dataset.id && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="py-1">Колонка</th>
                      <th>Тип</th>
                      <th>Пропуски</th>
                      <th>Уникальных</th>
                      <th>Примеры</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dataset.schema_metadata.columns.map((column) => (
                      <tr key={column.name} className="border-t border-slate-800">
                        <td className="py-1 font-mono">{column.name}</td>
                        <td>{column.dtype}</td>
                        <td>{column.nullable ? "да" : "нет"}</td>
                        <td>{column.unique_count}</td>
                        <td className="text-slate-400">
                          {column.sample_values.slice(0, 3).join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
        {datasets.length === 0 && (
          <p className="text-sm text-slate-500">Датасеты ещё не загружены.</p>
        )}
      </div>
    </div>
  );
}

function TrainingPanel() {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [taskType, setTaskType] = useState("classification");
  const [target, setTarget] = useState("");
  const [models, setModels] = useState<string[]>(["lr", "rf"]);
  const [cvFolds, setCvFolds] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ds, js] = await Promise.all([api.listDatasets(), api.listJobs()]);
      setDatasets(ds);
      setJobs(js);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      api.listJobs().then(setJobs).catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [load]);

  const selectedDataset = useMemo(
    () => datasets.find((d) => d.id === datasetId) ?? null,
    [datasets, datasetId]
  );
  const columns = selectedDataset?.schema_metadata.columns ?? [];

  function toggleModel(model: string) {
    setModels((current) =>
      current.includes(model)
        ? current.filter((m) => m !== model)
        : [...current, model]
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.createJob({
        dataset_id: datasetId,
        task_type: taskType,
        target_column: target,
        training_config: {
          feature_columns: null,
          cv_folds: cvFolds,
          sort_metric: null,
          time_budget_sec: 300,
          allowed_models: models,
        },
      });
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className={cx(CARD, "grid gap-3 md:grid-cols-2")}>
        <div>
          <label className="mb-1 block text-xs text-slate-400">Датасет</label>
          <select
            className={INPUT}
            value={datasetId}
            onChange={(e) => {
              setDatasetId(e.target.value);
              setTarget("");
            }}
            required
          >
            <option value="">Выберите датасет</option>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-400">Тип задачи</label>
          <select
            className={INPUT}
            value={taskType}
            onChange={(e) => setTaskType(e.target.value)}
          >
            <option value="classification">классификация</option>
            <option value="regression">регрессия</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-400">
            Целевая колонка
          </label>
          <select
            className={INPUT}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            required
          >
            <option value="">Выберите целевую колонку</option>
            {columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.dtype})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-400">
            Кросс-валидация (фолды)
          </label>
          <input
            type="number"
            min={2}
            max={10}
            className={INPUT}
            value={cvFolds}
            onChange={(e) => setCvFolds(Number(e.target.value))}
          />
        </div>
        <div className="md:col-span-2">
          <label className="mb-1 block text-xs text-slate-400">
            Разрешённые модели
          </label>
          <div className="flex flex-wrap gap-3">
            {MODEL_OPTIONS.map((model) => (
              <label key={model} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={models.includes(model)}
                  onChange={() => toggleModel(model)}
                />
                {model}
              </label>
            ))}
          </div>
        </div>
        {error && (
          <p className="text-sm text-red-400 md:col-span-2">{error}</p>
        )}
        <div className="md:col-span-2">
          <button className={BTN} disabled={busy || !datasetId || !target}>
            {busy ? "Отправка..." : "Запустить обучение"}
          </button>
        </div>
      </form>

      <div className={CARD}>
        <h3 className="mb-2 text-sm font-semibold">Задачи обучения</h3>
        <div className="space-y-2">
          {jobs.map((job) => (
            <div
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-sm"
            >
              <div>
                <span className="font-mono text-xs text-slate-400">
                  {job.id.slice(0, 8)}
                </span>{" "}
                · {taskTypeLabel(job.task_type)} · цель <b>{job.target_column}</b>
                {job.error_message && (
                  <p className="text-xs text-red-400">{job.error_message}</p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={job.status} />
                <span className="text-xs text-slate-500">
                  {new Date(job.created_at).toLocaleString("ru-RU")}
                </span>
              </div>
            </div>
          ))}
          {jobs.length === 0 && (
            <p className="text-sm text-slate-500">Задач пока нет.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function ModelsPanel() {
  const [models, setModels] = useState<MLModel[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listModels()
      .then(setModels)
      .catch((err) => setError((err as Error).message));
  }, []);

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-red-400">{error}</p>}
      {models.map((model) => (
        <div key={model.id} className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium">
                {model.algorithm_name}{" "}
                <span className="text-xs text-slate-500">
                  ({taskTypeLabel(model.task_type)})
                </span>
              </p>
              <p className="text-xs text-slate-400">
                {model.name} · {formatBytes(model.onnx_size_bytes)} · основная
                метрика {model.metrics.primary_metric}
              </p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            {Object.entries(model.metrics.scores).map(([metric, value]) => (
              <span
                key={metric}
                className="rounded bg-slate-800 px-2 py-0.5 text-slate-300"
              >
                {metric}: {value.toFixed(4)}
              </span>
            ))}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Признаки:{" "}
            {model.input_schema.features
              .map((f) => `${f.name}${f.encoding ? ` (${f.encoding})` : ""}`)
              .join(", ")}
          </div>
        </div>
      ))}
      {models.length === 0 && (
        <p className="text-sm text-slate-500">Обученных моделей пока нет.</p>
      )}
    </div>
  );
}

function PredictPanel() {
  const [models, setModels] = useState<MLModel[]>([]);
  const [modelId, setModelId] = useState("");
  const [apiKey, setApiKey] = useState(getLastApiKey());
  const [values, setValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .listModels()
      .then(setModels)
      .catch((err) => setError((err as Error).message));
  }, []);

  const model = useMemo(
    () => models.find((m) => m.id === modelId) ?? null,
    [models, modelId]
  );

  useEffect(() => {
    if (!model) return;
    const initial: Record<string, string> = {};
    for (const feature of model.input_schema.features) {
      initial[feature.name] =
        feature.default === null || feature.default === undefined
          ? ""
          : String(feature.default);
    }
    setValues(initial);
    setResult(null);
  }, [model]);

  function setValue(name: string, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!model) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const payload: Record<string, unknown> = {};
      for (const feature of model.input_schema.features) {
        const raw = values[feature.name];
        if (raw === undefined || raw === "") continue;
        if (feature.type === "bool") payload[feature.name] = raw === "true";
        else if (feature.type === "float" || feature.type === "int")
          payload[feature.name] = Number(raw);
        else payload[feature.name] = raw;
      }
      setResult(await api.predict(model.id, apiKey, payload));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className={cx(CARD, "space-y-3")}>
        <div>
          <label className="mb-1 block text-xs text-slate-400">Модель</label>
          <select
            className={INPUT}
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
          >
            <option value="">Выберите модель</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.algorithm_name} · {m.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-400">
            API-ключ (sk_live_...)
          </label>
          <input
            className={INPUT}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk_live_..."
          />
        </div>
      </div>

      {model && (
        <form onSubmit={submit} className={cx(CARD, "space-y-3")}>
          <h3 className="text-sm font-semibold">Входные признаки</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {model.input_schema.features.map((feature) => (
              <FeatureInput
                key={feature.name}
                feature={feature}
                value={values[feature.name] ?? ""}
                onChange={(value) => setValue(feature.name, value)}
              />
            ))}
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button className={BTN} disabled={busy || !apiKey}>
            {busy ? "Предсказание..." : "Предсказать"}
          </button>
        </form>
      )}

      {result && (
        <div className="rounded-xl border border-indigo-800 bg-indigo-950/40 p-4">
          <p className="text-sm text-indigo-200">
            Предсказание:{" "}
            <b className="text-lg text-white">{String(result.prediction)}</b>
          </p>
          {result.probabilities && (
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {Object.entries(result.probabilities).map(([label, prob]) => (
                <span
                  key={label}
                  className="rounded bg-slate-900 px-2 py-0.5 text-indigo-200"
                >
                  {label}: {(prob * 100).toFixed(2)}%
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FeatureInput({
  feature,
  value,
  onChange,
}: {
  feature: FeatureContract;
  value: string;
  onChange: (value: string) => void;
}) {
  const label = (
    <label className="mb-1 block text-xs text-slate-400">
      {feature.name}
      <span className="ml-1 text-slate-600">
        ({featureTypeLabel(feature.type)})
      </span>
    </label>
  );

  if (feature.encoding && feature.categories && feature.categories.length > 0) {
    return (
      <div>
        {label}
        <select
          className={INPUT}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">(по умолчанию)</option>
          {feature.categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (feature.type === "bool") {
    return (
      <div>
        {label}
        <select
          className={INPUT}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">(по умолчанию)</option>
          <option value="true">истина</option>
          <option value="false">ложь</option>
        </select>
      </div>
    );
  }

  return (
    <div>
      {label}
      <input
        className={INPUT}
        type={feature.type === "float" || feature.type === "int" ? "number" : "text"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

const TABS = [
  { id: "datasets", label: "Датасеты" },
  { id: "training", label: "Обучение" },
  { id: "models", label: "Модели" },
  { id: "api-keys", label: "API-ключи" },
  { id: "predict", label: "Предсказание" },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("datasets");

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  function logout() {
    setToken(null);
    setUser(null);
  }

  if (loading) {
    return <div className="p-8 text-slate-400">Загрузка...</div>;
  }
  if (!user) {
    return <AuthScreen onAuthed={setUser} />;
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-800 bg-slate-900/40">
        <div className="mx-auto flex max-w-6xl items-center justify-between p-4">
          <h1 className="text-lg font-semibold">AutoML Платформа</h1>
          <div className="flex items-center gap-3 text-sm text-slate-400">
            <span>{user.email}</span>
            <button className={BTN_GHOST} onClick={logout}>
              Выйти
            </button>
          </div>
        </div>
      </header>
      <nav className="border-b border-slate-800">
        <div className="mx-auto flex max-w-6xl gap-1 p-2">
          {TABS.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={cx(
                "rounded-md px-3 py-1.5 text-sm",
                tab === item.id
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:bg-slate-800"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>
      <main className="mx-auto max-w-6xl p-4">
        {tab === "datasets" && <DatasetsPanel />}
        {tab === "training" && <TrainingPanel />}
        {tab === "models" && <ModelsPanel />}
        {tab === "api-keys" && <ApiKeysPanel />}
        {tab === "predict" && <PredictPanel />}
      </main>
    </div>
  );
}
