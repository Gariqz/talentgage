import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  deleteAiConfig,
  fetchAiConfig,
  fetchSession,
  saveAiConfig,
  startOpenRouterOAuth,
  testAiConnection,
  type AiConfigResponse,
  type AiConnectionSummary,
  type AiPreset,
  type Capabilities,
  type Session,
} from './session';

type AiSettingsProps = {
  csrf: string;
  capabilities?: Capabilities;
  onSessionChange?: (next: Session) => void;
};

type TestOutcome = {
  ok: boolean;
  message: string;
  latencyMs?: number;
};

export default function AiSettings({
  csrf,
  capabilities,
  onSessionChange,
}: AiSettingsProps) {
  const headingId = useId();
  const baseUrlId = useId();
  const modelId = useId();
  const apiKeyId = useId();

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<AiConfigResponse | null>(null);
  const [presets, setPresets] = useState<AiPreset[]>([]);
  const [connection, setConnection] = useState<AiConnectionSummary | null>(null);

  const [selectedProvider, setSelectedProvider] = useState('openrouter');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');

  const [busyAction, setBusyAction] = useState<'' | 'oauth' | 'test' | 'save' | 'delete'>('');
  const [testResult, setTestResult] = useState<TestOutcome | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function applyConfigState(data: AiConfigResponse, keepCurrentForm = false) {
    setConfig(data);
    setPresets(data.presets ?? []);
    setConnection(data.connection ?? null);

    if (keepCurrentForm) return;

    const currentConn = data.connection;
    const initialProvider = currentConn?.provider || data.presets[0]?.id || 'openrouter';
    const matchedPreset = data.presets.find(p => p.id === initialProvider) ?? data.presets[0];

    setSelectedProvider(initialProvider);
    setBaseUrl(currentConn?.baseUrl || matchedPreset?.baseUrl || '');
    setModel(currentConn?.model || matchedPreset?.defaultModel || '');
    setApiKey('');
  }

  async function reloadConfig(keepCurrentForm = false, signal?: AbortSignal) {
    const data = await fetchAiConfig(signal);
    if (signal?.aborted || !mounted.current) return;
    applyConfigState(data, keepCurrentForm);
  }

  async function refreshParentSession() {
    if (!onSessionChange) return;
    try {
      const nextSession = await fetchSession();
      if (mounted.current) onSessionChange(nextSession);
    } catch {
      // Keep current session when background refresh fails.
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    reloadConfig(false, controller.signal)
      .catch(err => {
        if (!controller.signal.aborted && mounted.current) {
          setError(
            err instanceof Error
              ? err.message
              : 'Pengaturan AI belum dapat dimuat.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && mounted.current) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  function handleSelectPreset(presetId: string) {
    const preset = presets.find(p => p.id === presetId);
    setSelectedProvider(presetId);
    setTestResult(null);
    setNotice('');
    setError('');
    if (preset) {
      setBaseUrl(preset.baseUrl);
      setModel(preset.defaultModel);
    }
    setApiKey('');
  }

  async function handleOpenRouterConnect() {
    if (busyAction) return;
    setBusyAction('oauth');
    setError('');
    setNotice('');
    try {
      const callbackUrl = `${window.location.origin}/`;
      const { authUrl } = await startOpenRouterOAuth(callbackUrl);
      window.location.assign(authUrl);
    } catch (err) {
      if (mounted.current) {
        setError(
          err instanceof Error
            ? err.message
            : 'Tautan masuk OpenRouter belum dapat disiapkan.',
        );
        setBusyAction('');
      }
    }
  }

  async function handleTestConnection() {
    if (busyAction) return;
    setBusyAction('test');
    setError('');
    setNotice('');
    setTestResult(null);
    try {
      const response = await testAiConnection(
        {
          provider: selectedProvider,
          baseUrl: baseUrl.trim() || undefined,
          model: model.trim() || undefined,
          apiKey: apiKey.trim() || undefined,
        },
        csrf,
      );
      if (!mounted.current) return;
      const serverMessage = (response as unknown as { message?: string }).message;
      const replyText =
        serverMessage ||
        response.reply ||
        (response.ok
          ? 'Koneksi AI aktif dan merespons.'
          : 'Koneksi AI belum merespons.');
      setTestResult({
        ok: Boolean(response.ok),
        message: replyText,
        latencyMs: response.latencyMs,
      });
    } catch (err) {
      if (mounted.current) {
        setTestResult({
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Uji koneksi AI belum berhasil.',
        });
      }
    } finally {
      if (mounted.current) setBusyAction('');
    }
  }

  async function handleSaveConnection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyAction) return;
    setBusyAction('save');
    setError('');
    setNotice('');
    setTestResult(null);
    try {
      await saveAiConfig(
        {
          provider: selectedProvider,
          baseUrl: baseUrl.trim(),
          model: model.trim(),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        },
        csrf,
      );
      if (!mounted.current) return;
      setApiKey('');
      await reloadConfig(false);
      await refreshParentSession();
      if (mounted.current) {
        setNotice('Koneksi AI berhasil disimpan.');
      }
    } catch (err) {
      if (mounted.current) {
        setError(
          err instanceof Error
            ? err.message
            : 'Koneksi AI belum dapat disimpan.',
        );
      }
    } finally {
      if (mounted.current) setBusyAction('');
    }
  }

  async function handleDisconnect() {
    if (busyAction) return;
    setBusyAction('delete');
    setError('');
    setNotice('');
    setTestResult(null);
    try {
      await deleteAiConfig(csrf);
      if (!mounted.current) return;
      setApiKey('');
      await reloadConfig(false);
      await refreshParentSession();
      if (mounted.current) {
        setNotice('Koneksi AI telah diputuskan. Skor lokal cerdas tetap aktif.');
      }
    } catch (err) {
      if (mounted.current) {
        setError(
          err instanceof Error
            ? err.message
            : 'Koneksi AI belum dapat diputuskan.',
        );
      }
    } finally {
      if (mounted.current) setBusyAction('');
    }
  }

  const activePreset = presets.find(p => p.id === selectedProvider);
  const showOpenRouterOAuth =
    (config?.openrouterOAuth ?? capabilities?.openrouterOAuth ?? true) === true;
  const showOpenAiOAuth = capabilities?.openaiOAuth === true;
  const hasSavedKeyForProvider =
    Boolean(connection?.connected) && connection?.provider === selectedProvider;
  const isCustom = selectedProvider === 'custom';

  const statusText = connection?.connected
    ? `Terhubung: ${connection.provider} (${connection.model})${connection.keyHint ? ` | ${connection.keyHint}` : ''}`
    : 'Skor lokal cerdas aktif (hubungkan AI untuk analisis mendalam)';

  return (
    <section className="tg-ai-hub" aria-labelledby={headingId}>
      <div>
        <h2 id={headingId}>Koneksi AI Pribadi (Opsional)</h2>
        <p className="tg-account-status">
          Hubungkan penyedia AI pilihanmu untuk analisis kecocokan lowongan dan pembacaan CV yang lebih mendalam.
        </p>
      </div>

      <div className="tg-ai-status" role="status">
        {loading ? 'Memeriksa status AI…' : statusText}
      </div>

      {notice && (
        <p className="tg-account-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="tg-account-error" role="alert">
          {error}
        </p>
      )}

      {(showOpenRouterOAuth || showOpenAiOAuth) && (
        <div className="tg-account-actions">
          {showOpenRouterOAuth && (
            <button
              type="button"
              className="tg-openrouter-btn"
              disabled={busyAction !== ''}
              onClick={() => void handleOpenRouterConnect()}
            >
              {busyAction === 'oauth'
                ? 'Menghubungkan OpenRouter…'
                : 'Hubungkan dengan OpenRouter (1 Klik)'}
            </button>
          )}
          {showOpenAiOAuth && (
            <button
              type="button"
              className="tg-ai-preset-btn"
              disabled={busyAction !== ''}
              onClick={() => handleSelectPreset('openai')}
            >
              Masuk dengan OpenAI
            </button>
          )}
        </div>
      )}

      {presets.length > 0 && (
        <div>
          <p className="tg-account-field">Pilih penyedia AI atau router</p>
          <div className="tg-ai-presets" role="group" aria-label="Preset penyedia AI">
            {presets.map(preset => {
              const active = selectedProvider === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`tg-ai-preset-btn${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  disabled={busyAction !== ''}
                  onClick={() => handleSelectPreset(preset.id)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {activePreset && (
        <p className="tg-account-status">
          {activePreset.helpText}
          {selectedProvider === 'gemini' &&
            ' Google Gemini menggunakan Gemini API Key langsung dari Google AI Studio atau melalui OpenRouter.'}
          {activePreset.docsUrl && (
            <>
              {' '}
              <a
                href={activePreset.docsUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Buka halaman kunci API {activePreset.label}
              </a>
            </>
          )}
        </p>
      )}

      <form className="tg-ai-form" onSubmit={handleSaveConnection}>
        <div className="tg-account-field">
          <label htmlFor={baseUrlId}>Base URL</label>
          <input
            id={baseUrlId}
            type="url"
            value={baseUrl}
            readOnly={!isCustom}
            placeholder="https://openrouter.ai/api/v1"
            onChange={event => setBaseUrl(event.target.value)}
            required
          />
          {!isCustom && (
            <small>
              Terisi otomatis untuk {activePreset?.label ?? selectedProvider}. Pilih Custom Router / Endpoint jika ingin memakai URL lain.
            </small>
          )}
        </div>

        <div className="tg-account-field">
          <label htmlFor={modelId}>Model AI</label>
          {activePreset && activePreset.models.length > 0 && (
            <div className="tg-ai-presets" role="group" aria-label="Pilihan model populer">
              {activePreset.models.map(item => (
                <button
                  key={item}
                  type="button"
                  className={`tg-ai-preset-btn${model === item ? ' is-active' : ''}`}
                  aria-pressed={model === item}
                  disabled={busyAction !== ''}
                  onClick={() => setModel(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          )}
          <input
            id={modelId}
            type="text"
            value={model}
            maxLength={160}
            placeholder="Masukkan nama model, misalnya google/gemini-2.5-flash"
            onChange={event => setModel(event.target.value)}
            required
          />
        </div>

        <div className="tg-account-field">
          <label htmlFor={apiKeyId}>
            API Key {activePreset && !activePreset.requiresKey ? '(opsional)' : ''}
          </label>
          <input
            id={apiKeyId}
            type="password"
            value={apiKey}
            autoComplete="off"
            maxLength={512}
            placeholder={
              hasSavedKeyForProvider
                ? 'Kosongkan untuk tetap memakai kunci tersimpan'
                : activePreset?.requiresKey
                  ? 'Tempel API key di sini'
                  : 'Opsional untuk layanan lokal'
            }
            onChange={event => setApiKey(event.target.value)}
          />
        </div>

        {testResult && (
          <div
            className={`tg-ai-test-result${testResult.ok ? '' : ' is-error'}`}
            role="status"
          >
            <strong>{testResult.ok ? 'Koneksi berhasil' : 'Uji koneksi gagal'}:</strong>{' '}
            {testResult.message}
            {typeof testResult.latencyMs === 'number' && testResult.latencyMs > 0
              ? ` (${testResult.latencyMs} ms)`
              : ''}
          </div>
        )}

        <div className="tg-account-actions">
          <button
            type="button"
            disabled={busyAction !== '' || loading}
            onClick={() => void handleTestConnection()}
          >
            {busyAction === 'test' ? 'Menguji…' : 'Tes Koneksi'}
          </button>

          <button
            type="submit"
            className="tg-account-primary"
            disabled={busyAction !== '' || loading}
          >
            {busyAction === 'save' ? 'Menyimpan…' : 'Simpan Koneksi'}
          </button>

          {connection?.connected && (
            <button
              type="button"
              className="tg-account-danger"
              disabled={busyAction !== '' || loading}
              onClick={() => void handleDisconnect()}
            >
              {busyAction === 'delete' ? 'Memutuskan…' : 'Putuskan'}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
