import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  Database,
  FileSpreadsheet,
  Key,
  Layers,
  Loader2,
  LogOut,
  Menu,
  Play,
  Plus,
  Sliders,
  Terminal,
  Trash2,
  UploadCloud,
  X,
  Zap,
} from "lucide-react";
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

const MODEL_OPTIONS = [
  { id: "lr", label: "lr (Logistic Regression)" },
  { id: "rf", label: "rf (Random Forest)" },
  { id: "lightgbm", label: "lightgbm" },
  { id: "xgboost", label: "xgboost" },
];

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

const CARD = "rounded-md border border-[#E2E5E9] bg-white";
const INPUT =
  "w-full rounded-md border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#111315] placeholder:text-[#98A2B3] outline-none transition-colors focus:border-[#111315] focus:ring-1 focus:ring-[#111315]";
const BTN =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#111315] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#2B2F36] disabled:cursor-not-allowed disabled:opacity-45";
const BTN_GHOST =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-medium text-[#344054] transition-colors hover:bg-[#F9FAFB] hover:border-[#98A2B3] disabled:opacity-45";
const BTN_DANGER =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-[#FECACA] bg-white px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] disabled:opacity-45";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

function taskTypeLabel(value: string): string {
  if (value === "classification") return "Классификация";
  if (value === "regression") return "Регрессия";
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
  const styles: Record<string, string> = {
    PENDING: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
    RUNNING: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]",
    COMPLETED: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
    FAILED: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
  };
  const labels: Record<string, string> = {
    PENDING: "в очереди",
    RUNNING: "в работе",
    COMPLETED: "готово",
    FAILED: "ошибка",
  };
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium",
        styles[status] ?? "border-[#E2E5E9] bg-[#F5F6F8] text-[#475467]"
      )}
    >
      {status === "COMPLETED" && <CheckCircle2 className="h-3 w-3" strokeWidth={2} />}
      {status === "FAILED" && <AlertCircle className="h-3 w-3" strokeWidth={2} />}
      {status === "PENDING" && <Clock className="h-3 w-3" strokeWidth={2} />}
      {status === "RUNNING" && (
        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
      )}
      {labels[status] ?? status}
    </span>
  );
}

function CopyButton({ text, label = "Копировать" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 rounded border border-[#344054] bg-[#1D2939] px-2.5 py-1 font-mono text-[11px] text-[#E4E7EC] transition-colors hover:bg-[#344054]"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-[#34D399]" strokeWidth={2} />
          Скопировано
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
          {label}
        </>
      )}
    </button>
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F6F8] p-4">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#111315] text-white">
          <Cpu className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div>
          <div className="text-base font-semibold tracking-tight text-[#111315]">
            AutoML Платформа
          </div>
          <div className="font-mono text-[11px] text-[#667085]">
            v1.2.0 · MLaaS · ONNX Runtime
          </div>
        </div>
      </div>

      <form
        onSubmit={submit}
        className={cx(CARD, "w-full max-w-sm space-y-4 p-6")}
      >
        <div className="space-y-1">
          <h1 className="text-lg font-semibold tracking-tight text-[#111315]">
            {mode === "login" ? "Вход в рабочее пространство" : "Регистрация тенанта"}
          </h1>
          <p className="text-xs text-[#667085]">
            {mode === "login"
              ? "Введите учётные данные для доступа к моделям и API"
              : "Создайте изолированный аккаунт для обучения моделей"}
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#344054]">
              Электронная почта
            </label>
            <input
              className={INPUT}
              placeholder="name@company.com"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#344054]">
              Пароль
            </label>
            <input
              className={INPUT}
              placeholder="Минимум 8 символов"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button className={cx(BTN, "w-full")} disabled={busy}>
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Подождите...
            </>
          ) : mode === "login" ? (
            <>
              Войти
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </>
          ) : (
            "Зарегистрироваться"
          )}
        </button>

        <div className="border-t border-[#EAECF0] pt-3 text-center">
          <button
            type="button"
            className="text-xs font-medium text-[#475467] hover:text-[#111315]"
            onClick={() => {
              setError(null);
              setMode(mode === "login" ? "register" : "login");
            }}
          >
            {mode === "login"
              ? "Нет аккаунта? Зарегистрироваться"
              : "Уже есть аккаунт? Войти"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ApiKeysPanel({ onCountChange }: { onCountChange?: (n: number) => void }) {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api.listKeys();
      setKeys(list);
      onCountChange?.(list.length);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [onCountChange]);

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
    <div className="space-y-5">
      <form
        onSubmit={create}
        className={cx(CARD, "flex flex-wrap items-end gap-3 p-5")}
      >
        <div className="min-w-[240px] flex-1">
          <label className="mb-1.5 block text-xs font-medium text-[#344054]">
            Название нового ключа
          </label>
          <input
            className={INPUT}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="например, production-backend"
          />
        </div>
        <button className={BTN}>
          <Plus className="h-4 w-4" strokeWidth={2} />
          Создать API-ключ
        </button>
      </form>

      {created && (
        <div className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#065F46]">
              Ключ создан. Скопируйте его сейчас — повторно он показан не будет:
            </p>
            <CopyButton text={created.api_key} />
          </div>
          <code className="mt-2.5 block break-all rounded border border-[#A7F3D0] bg-white px-3 py-2 font-mono text-xs text-[#047857]">
            {created.api_key}
          </code>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className={cx(CARD, "overflow-hidden")}>
        <div className="border-b border-[#EAECF0] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-[#111315]">
            Активные ключи доступа
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
              <tr>
                <th className="px-5 py-2.5">Название</th>
                <th className="px-5 py-2.5">Префикс</th>
                <th className="px-5 py-2.5">Статус</th>
                <th className="px-5 py-2.5">Создан</th>
                <th className="px-5 py-2.5 text-right">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAECF0]">
              {keys.map((key) => (
                <tr key={key.id} className="hover:bg-[#F9FAFB]">
                  <td className="px-5 py-3 font-medium text-[#111315]">
                    {key.name}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-[#344054]">
                    {key.key_prefix}…
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={cx(
                        "inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px]",
                        key.is_active
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                          : "border-[#E2E5E9] bg-[#F5F6F8] text-[#667085]"
                      )}
                    >
                      {key.is_active ? "активен" : "отозван"}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-[#667085]">
                    {new Date(key.created_at).toLocaleString("ru-RU")}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      className={BTN_DANGER}
                      onClick={() => remove(key.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Удалить
                    </button>
                  </td>
                </tr>
              ))}
              {keys.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-8 text-center text-xs text-[#667085]"
                  >
                    Ключей доступа пока нет. Создайте первый ключ для вызова
                    эндпоинта инференса.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function DatasetsPanel({ onDatasetsLoaded }: { onDatasetsLoaded?: (ds: Dataset[]) => void }) {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api.listDatasets();
      setDatasets(list);
      onDatasetsLoaded?.(list);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [onDatasetsLoaded]);

  useEffect(() => {
    load();
  }, [load]);

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped && dropped.name.toLowerCase().endsWith(".csv")) {
      setFile(dropped);
    } else if (dropped) {
      setError("Поддерживаются только файлы формата .csv");
    }
  }

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await api.uploadDataset(file, name);
      setFile(null);
      setName("");
      if (fileInputRef.current) fileInputRef.current.value = "";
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
    <div className="space-y-5">
      <form onSubmit={upload} className={cx(CARD, "space-y-4 p-5")}>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#111315]">
              Загрузка CSV-датасета
            </h3>
            <p className="text-xs text-[#667085]">
              Файл автоматически профилируется и сохраняется в изолированном хранилище MinIO
            </p>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={cx(
            "flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed px-6 py-7 text-center transition-colors",
            dragOver
              ? "border-[#0F766E] bg-[#F0FDFA]"
              : file
              ? "border-[#0F766E] bg-[#F9FAFB]"
              : "border-[#D0D5DD] bg-[#F9FAFB] hover:border-[#98A2B3]"
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <>
              <FileSpreadsheet
                className="mb-2 h-7 w-7 text-[#0F766E]"
                strokeWidth={1.6}
              />
              <p className="font-mono text-sm font-medium text-[#111315]">
                {file.name}
              </p>
              <p className="mt-0.5 font-mono text-xs text-[#667085]">
                {formatBytes(file.size)} · нажмите, чтобы выбрать другой файл
              </p>
            </>
          ) : (
            <>
              <UploadCloud
                className="mb-2 h-7 w-7 text-[#667085]"
                strokeWidth={1.6}
              />
              <p className="text-sm font-medium text-[#344054]">
                Перетащите CSV-файл сюда или нажмите для выбора
              </p>
              <p className="mt-1 text-xs text-[#667085]">
                Табличные данные с заголовками колонок (.csv)
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1.5 block text-xs font-medium text-[#344054]">
              Название датасета (необязательно)
            </label>
            <input
              className={INPUT}
              placeholder="По умолчанию используется имя файла"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <button className={BTN} disabled={busy || !file}>
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Загрузка...
              </>
            ) : (
              <>
                <UploadCloud className="h-4 w-4" strokeWidth={1.75} />
                Загрузить датасет
              </>
            )}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {datasets.map((dataset) => {
          const isOpen = expanded === dataset.id;
          return (
            <div key={dataset.id} className={cx(CARD, "overflow-hidden")}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded border border-[#E2E5E9] bg-[#F9FAFB] text-[#344054]">
                    <FileSpreadsheet className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <p className="font-mono text-sm font-semibold text-[#111315]">
                      {dataset.name}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[#667085]">
                      {dataset.row_count} строк · {dataset.column_count} колонок ·{" "}
                      {formatBytes(dataset.file_size_bytes)} · разделитель "
                      {dataset.schema_metadata.delimiter}" ·{" "}
                      {dataset.schema_metadata.encoding}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className={BTN_GHOST}
                    onClick={() => setExpanded(isOpen ? null : dataset.id)}
                  >
                    {isOpen ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        Скрыть схему
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        Показать схему
                      </>
                    )}
                  </button>
                  <button
                    className={BTN_DANGER}
                    onClick={() => remove(dataset.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Удалить
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="overflow-x-auto border-t border-[#EAECF0] bg-[#F9FAFB]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#EAECF0] text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                      <tr>
                        <th className="px-5 py-2">Колонка</th>
                        <th className="px-5 py-2">Тип данных</th>
                        <th className="px-5 py-2">Пропуски</th>
                        <th className="px-5 py-2">Уникальных</th>
                        <th className="px-5 py-2">Примеры значений</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAECF0] bg-white">
                      {dataset.schema_metadata.columns.map((column) => (
                        <tr key={column.name} className="hover:bg-[#F9FAFB]">
                          <td className="px-5 py-2 font-mono font-medium text-[#111315]">
                            {column.name}
                          </td>
                          <td className="px-5 py-2 font-mono text-[#475467]">
                            {column.dtype}
                          </td>
                          <td className="px-5 py-2">
                            <span
                              className={cx(
                                "rounded px-1.5 py-0.5 font-mono text-[11px]",
                                column.nullable
                                  ? "bg-[#FFFBEB] text-[#B45309]"
                                  : "bg-[#F2F4F7] text-[#475467]"
                              )}
                            >
                              {column.nullable ? "есть пропуски" : "нет"}
                            </span>
                          </td>
                          <td className="px-5 py-2 font-mono text-[#344054]">
                            {column.unique_count}
                          </td>
                          <td className="px-5 py-2 font-mono text-[#667085]">
                            {column.sample_values.slice(0, 3).join(", ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}

        {datasets.length === 0 && (
          <div className={cx(CARD, "p-8 text-center text-xs text-[#667085]")}>
            Датасеты ещё не загружены. Загрузите CSV-файл выше, чтобы перейти к обучению.
          </div>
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
    <div className="space-y-5">
      <form onSubmit={submit} className={cx(CARD, "p-5")}>
        <div className="mb-4 flex items-center justify-between border-b border-[#EAECF0] pb-3">
          <h3 className="text-sm font-semibold text-[#111315]">
            Конфигурация обучения
          </h3>
          <span className="font-mono text-[11px] text-[#667085]">
            PyCaret AutoML → ONNX Export
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#344054]">
              Датасет
            </label>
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
            {selectedDataset && (
              <p className="mt-1 font-mono text-[11px] text-[#667085]">
                {selectedDataset.row_count} строк ·{" "}
                {formatBytes(selectedDataset.file_size_bytes)}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#344054]">
              Тип задачи
            </label>
            <select
              className={INPUT}
              value={taskType}
              onChange={(e) => setTaskType(e.target.value)}
            >
              <option value="classification">Классификация</option>
              <option value="regression">Регрессия</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#344054]">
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
            <label className="mb-1.5 block text-xs font-medium text-[#344054]">
              Кросс-валидация (фолды)
            </label>
            <input
              type="number"
              min={2}
              max={10}
              className={cx(INPUT, "font-mono")}
              value={cvFolds}
              onChange={(e) => setCvFolds(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#EAECF0] pt-4">
          <div>
            <label className="mb-2 block text-xs font-medium text-[#344054]">
              Разрешённые алгоритмы
            </label>
            <div className="flex flex-wrap gap-4">
              {MODEL_OPTIONS.map((model) => (
                <label
                  key={model.id}
                  className="flex cursor-pointer items-center gap-2 text-xs text-[#344054]"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-[#D0D5DD] accent-[#0F766E]"
                    checked={models.includes(model.id)}
                    onChange={() => toggleModel(model.id)}
                  />
                  <span className="font-mono">{model.label}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            className={BTN}
            disabled={busy || !datasetId || !target || models.length === 0}
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Отправка...
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" strokeWidth={2} />
                Запустить обучение
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}
      </form>

      <div className={cx(CARD, "overflow-hidden")}>
        <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-[#111315]">
            Задачи обучения
          </h3>
          <span className="font-mono text-[11px] text-[#667085]">
            автообновление · 4с
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
              <tr>
                <th className="px-5 py-2.5">ID</th>
                <th className="px-5 py-2.5">Тип задачи</th>
                <th className="px-5 py-2.5">Цель</th>
                <th className="px-5 py-2.5">Дата</th>
                <th className="px-5 py-2.5">Статус</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAECF0]">
              {jobs.map((job) => (
                <tr key={job.id} className="hover:bg-[#F9FAFB]">
                  <td className="px-5 py-3 font-mono text-xs text-[#475467]">
                    {job.id.slice(0, 8)}
                  </td>
                  <td className="px-5 py-3 text-xs font-medium text-[#111315]">
                    {taskTypeLabel(job.task_type)}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs font-medium text-[#111315]">
                    {job.target_column}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-[#667085]">
                    {new Date(job.created_at).toLocaleString("ru-RU")}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge status={job.status} />
                      {job.error_message && (
                        <span className="max-w-md font-mono text-[11px] text-[#B91C1C]">
                          {job.error_message}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {jobs.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-8 text-center text-xs text-[#667085]"
                  >
                    Задач обучения пока нет.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ModelsPanel({ onModelsLoaded }: { onModelsLoaded?: (ms: MLModel[]) => void }) {
  const [models, setModels] = useState<MLModel[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listModels()
      .then((list) => {
        setModels(list);
        onModelsLoaded?.(list);
      })
      .catch((err) => setError((err as Error).message));
  }, [onModelsLoaded]);

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
          {error}
        </div>
      )}

      {models.map((model) => {
        const primaryKey = model.metrics.primary_metric;
        const primaryVal = model.metrics.scores[primaryKey];

        return (
          <div key={model.id} className={cx(CARD, "p-5")}>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAECF0] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-[#111315]">
                    {model.algorithm_name}
                  </h3>
                  <span className="rounded border border-[#E2E5E9] bg-[#F5F6F8] px-2 py-0.5 font-mono text-[11px] text-[#475467]">
                    {taskTypeLabel(model.task_type)}
                  </span>
                  <span className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 font-mono text-[11px] text-[#047857]">
                    ONNX · {formatBytes(model.onnx_size_bytes)}
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs text-[#667085]">
                  {model.name} · ID: {model.id.slice(0, 8)} · основная метрика:{" "}
                  <span className="text-[#111315]">{primaryKey}</span>
                </p>
              </div>

              {primaryVal !== undefined && (
                <div className="rounded-md border border-[#E2E5E9] bg-[#F9FAFB] px-3.5 py-2 text-right">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#667085]">
                    {primaryKey}
                  </div>
                  <div className="font-mono text-lg font-semibold text-[#0F766E]">
                    {primaryVal.toFixed(4)}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {Object.entries(model.metrics.scores).map(([metric, value]) => {
                const isUnitMetric =
                  value >= 0 && value <= 1 && !metric.toLowerCase().includes("tt");
                return (
                  <div
                    key={metric}
                    className="rounded border border-[#EAECF0] bg-[#F9FAFB] px-3 py-2"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#667085]">
                        {metric}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#111315]">
                        {value.toFixed(4)}
                      </span>
                    </div>
                    {isUnitMetric && (
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#E2E5E9]">
                        <div
                          className="h-full bg-[#0F766E]"
                          style={{ width: `${Math.round(value * 100)}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 border-t border-[#EAECF0] pt-3.5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                Контракт входных признаков ({model.input_schema.features.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {model.input_schema.features.map((f) => (
                  <span
                    key={f.name}
                    className="inline-flex items-center gap-1 rounded border border-[#E2E5E9] bg-white px-2 py-0.5 font-mono text-[11px] text-[#344054]"
                  >
                    {f.name}
                    {f.encoding && (
                      <span className="text-[#98A2B3]">({f.encoding})</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>
        );
      })}

      {models.length === 0 && (
        <div className={cx(CARD, "p-8 text-center text-xs text-[#667085]")}>
          Обученных моделей пока нет. Запустите задачу во вкладке «Обучение».
        </div>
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

  const builtPayload = useMemo(() => {
    if (!model) return {};
    const payload: Record<string, unknown> = {};
    for (const feature of model.input_schema.features) {
      const raw = values[feature.name];
      if (raw === undefined || raw === "") continue;
      if (feature.type === "bool") payload[feature.name] = raw === "true";
      else if (feature.type === "float" || feature.type === "int")
        payload[feature.name] = Number(raw);
      else payload[feature.name] = raw;
    }
    return payload;
  }, [model, values]);

  const curlSnippet = useMemo(() => {
    const targetId = model?.id ?? "<MODEL_ID>";
    const keyPreview = apiKey ? `${apiKey.slice(0, 14)}...` : "sk_live_...";
    const body = JSON.stringify({ features: builtPayload }, null, 2);
    return `curl -X POST "${window.location.origin}/api/v1/models/${targetId}/predict" \\\n  -H "X-API-Key: ${keyPreview}" \\\n  -H "Content-Type: application/json" \\\n  -d '${body}'`;
  }, [model, apiKey, builtPayload]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!model) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.predict(model.id, apiKey, builtPayload));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <div className="space-y-5 lg:col-span-7">
        <div className={cx(CARD, "space-y-4 p-5")}>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#344054]">
              Модель для инференса
            </label>
            <select
              className={INPUT}
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
            >
              <option value="">Выберите обученную модель</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.algorithm_name} · {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#344054]">
              API-ключ (sk_live_...)
            </label>
            <input
              className={cx(INPUT, "font-mono text-xs")}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk_live_..."
            />
          </div>
        </div>

        {model && (
          <form onSubmit={submit} className={cx(CARD, "space-y-4 p-5")}>
            <div className="border-b border-[#EAECF0] pb-3">
              <h3 className="text-sm font-semibold text-[#111315]">
                Входные признаки
              </h3>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              {model.input_schema.features.map((feature) => (
                <FeatureInput
                  key={feature.name}
                  feature={feature}
                  value={values[feature.name] ?? ""}
                  onChange={(value) => setValue(feature.name, value)}
                />
              ))}
            </div>
            {error && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
                {error}
              </div>
            )}
            <div className="pt-1">
              <button className={BTN} disabled={busy || !apiKey}>
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Вычисление ONNX...
                  </>
                ) : (
                  <>
                    <Zap className="h-4 w-4" strokeWidth={1.75} />
                    Выполнить предсказание
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {result && (
          <div className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#047857]">
                Результат инференса (ONNX Runtime)
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-sm text-[#065F46]">Предсказание:</span>
              <span className="font-mono text-2xl font-bold text-[#111315]">
                {String(result.prediction)}
              </span>
            </div>
            {result.probabilities && (
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(result.probabilities).map(([label, prob]) => (
                  <span
                    key={label}
                    className="rounded border border-[#A7F3D0] bg-white px-2.5 py-1 font-mono text-xs text-[#065F46]"
                  >
                    Класс {label}: <b>{(prob * 100).toFixed(2)}%</b>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="lg:col-span-5">
        <div className={cx(CARD, "overflow-hidden")}>
          <div className="flex items-center justify-between border-b border-[#EAECF0] px-4 py-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#475467]" strokeWidth={1.75} />
              <h3 className="text-xs font-semibold text-[#111315]">
                Интеграция API (cURL пример)
              </h3>
            </div>
            <CopyButton text={curlSnippet} />
          </div>
          <div className="bg-[#111827] p-4">
            <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[#E5E7EB]">
              <code>{curlSnippet}</code>
            </pre>
          </div>
          <div className="border-t border-[#EAECF0] bg-[#F9FAFB] px-4 py-2.5 text-[11px] text-[#667085]">
            Запрос отправляется напрямую в ONNX-сервис инференса с авторизацией по API-ключу тенанта.
          </div>
        </div>
      </div>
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
    <label className="mb-1 block text-xs font-medium text-[#344054]">
      <span className="font-mono">{feature.name}</span>
      <span className="ml-1.5 font-mono text-[11px] font-normal text-[#98A2B3]">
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
        className={cx(INPUT, "font-mono text-xs")}
        type={
          feature.type === "float" || feature.type === "int" ? "number" : "text"
        }
        step={feature.type === "float" ? "any" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

const TABS = [
  {
    id: "datasets",
    label: "Датасеты",
    title: "Управление датасетами",
    subtitle: "Загрузка CSV, автоматическое профилирование схемы и хранение в MinIO",
    icon: Database,
  },
  {
    id: "training",
    label: "Обучение",
    title: "Обучение моделей",
    subtitle: "Автоматический подбор алгоритмов, кросс-валидация и экспорт в ONNX",
    icon: Sliders,
  },
  {
    id: "models",
    label: "Модели",
    title: "Реестр обученных моделей",
    subtitle: "Метрики качества, размер ONNX-артефакта и контракт входных признаков",
    icon: Box,
  },
  {
    id: "api-keys",
    label: "API-ключи",
    title: "Ключи доступа API",
    subtitle: "Управление токенами авторизации для защищённых запросов к инференсу",
    icon: Key,
  },
  {
    id: "predict",
    label: "Предсказание",
    title: "Интерактивный инференс",
    subtitle: "Тестирование ONNX-моделей в реальном времени и генерация cURL-запросов",
    icon: Zap,
  },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("datasets");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [datasetsSummary, setDatasetsSummary] = useState<Dataset[]>([]);
  const [modelsSummary, setModelsSummary] = useState<MLModel[]>([]);
  const [keysCount, setKeysCount] = useState<number | null>(null);

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then((u) => {
        setUser(u);
        Promise.all([
          api.listDatasets().then(setDatasetsSummary).catch(() => undefined),
          api.listModels().then(setModelsSummary).catch(() => undefined),
          api
            .listKeys()
            .then((k) => setKeysCount(k.length))
            .catch(() => undefined),
        ]);
      })
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  function logout() {
    setToken(null);
    setUser(null);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F6F8] text-sm text-[#667085]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Загрузка рабочего пространства...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthed={setUser} />;
  }

  const activeTab = TABS.find((t) => t.id === tab) ?? TABS[0];
  const latestDataset = datasetsSummary[0];
  const bestModel = modelsSummary[0];
  const bestMetricKey = bestModel?.metrics.primary_metric;
  const bestMetricVal =
    bestModel && bestMetricKey ? bestModel.metrics.scores[bestMetricKey] : null;

  const sidebarContent = (
    <>
      <div className="flex items-center justify-between border-b border-[#EAECF0] px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#111315] text-white">
            <Cpu className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-[#111315]">
              AutoML Платформа
            </div>
            <div className="font-mono text-[10px] text-[#667085]">
              v1.2.0 · MLaaS
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="rounded p-1 text-[#667085] hover:bg-[#F5F6F8] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-3">
        {TABS.map((item) => {
          const Icon = item.icon;
          const isActive = tab === item.id;
          const badgeCount =
            item.id === "datasets"
              ? datasetsSummary.length
              : item.id === "models"
              ? modelsSummary.length
              : item.id === "api-keys" && keysCount !== null
              ? keysCount
              : null;

          return (
            <button
              key={item.id}
              onClick={() => {
                setTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={cx(
                "flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-[#F0FDFA] text-[#0F766E]"
                  : "text-[#475467] hover:bg-[#F5F6F8] hover:text-[#111315]"
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={cx(
                    "h-4 w-4",
                    isActive ? "text-[#0F766E]" : "text-[#667085]"
                  )}
                  strokeWidth={1.75}
                />
                {item.label}
              </span>
              {badgeCount !== null && badgeCount > 0 && (
                <span
                  className={cx(
                    "rounded px-1.5 py-0.5 font-mono text-[10px]",
                    isActive
                      ? "bg-[#CCFBF1] text-[#0F766E]"
                      : "bg-[#F2F4F7] text-[#667085]"
                  )}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#EAECF0] p-3">
        <div className="mb-2.5 px-2">
          <div className="truncate text-xs font-medium text-[#111315]">
            {user.email}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[#667085]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            Сервер: 200 OK
          </div>
        </div>
        <button
          onClick={logout}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-medium text-[#344054] transition-colors hover:bg-[#F9FAFB]"
        >
          <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
          Выйти
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F6F8] text-[#111315]">
      {/* Десктопный Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-[#E2E5E9] bg-white lg:flex">
        {sidebarContent}
      </aside>

      {/* Мобильный выдвижной Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#111315]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-64 flex-col bg-white shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Основная рабочая область — тянется на всю ширину экрана */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Мобильная шапка */}
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E5E9] bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md border border-[#E2E5E9] p-1.5 text-[#344054]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-[#111315]">
              AutoML Платформа
            </span>
          </div>
          <span className="font-mono text-xs text-[#667085]">
            {activeTab.label}
          </span>
        </header>

        <div className="w-full max-w-[1680px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          {/* Верхний заголовок + KPI-карточки */}
          <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[#E2E5E9] pb-6 xl:flex-row xl:items-start">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-[#111315]">
                {activeTab.title}
              </h1>
              <p className="mt-1 text-sm text-[#667085]">{activeTab.subtitle}</p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className={cx(CARD, "min-w-[170px] px-4 py-3")}>
                <div className="text-[11px] font-medium text-[#667085]">
                  Активный датасет
                </div>
                <div className="mt-1 truncate font-mono text-xs font-semibold text-[#111315]">
                  {latestDataset ? latestDataset.name : "—"}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#667085]">
                  {latestDataset
                    ? `${latestDataset.row_count} строк · ${latestDataset.column_count} кол.`
                    : "не загружен"}
                </div>
              </div>

              <div className={cx(CARD, "min-w-[170px] px-4 py-3")}>
                <div className="text-[11px] font-medium text-[#667085]">
                  Обученные модели
                </div>
                <div className="mt-1 font-mono text-xs font-semibold text-[#111315]">
                  {modelsSummary.length} шт.
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#0F766E]">
                  {bestMetricVal !== null
                    ? `${bestMetricKey}: ${bestMetricVal.toFixed(4)}`
                    : "нет метрик"}
                </div>
              </div>

              <div className={cx(CARD, "min-w-[170px] px-4 py-3")}>
                <div className="text-[11px] font-medium text-[#667085]">
                  Инференс (ONNX)
                </div>
                <div className="mt-1 font-mono text-xs font-semibold text-[#111315]">
                  ONNX Runtime
                </div>
                <div className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-[#047857]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  активен
                </div>
              </div>
            </div>
          </div>

          {/* Контент активного раздела */}
          <main>
            {tab === "datasets" && (
              <DatasetsPanel onDatasetsLoaded={setDatasetsSummary} />
            )}
            {tab === "training" && <TrainingPanel />}
            {tab === "models" && (
              <ModelsPanel onModelsLoaded={setModelsSummary} />
            )}
            {tab === "api-keys" && <ApiKeysPanel onCountChange={setKeysCount} />}
            {tab === "predict" && <PredictPanel />}
          </main>
        </div>
      </div>
    </div>
  );
}