'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { voiceSource, type QuestionVoice } from '@/lib/question-voice';
import { onValue, ref } from 'firebase/database';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  LibraryBig,
  Mic,
  LoaderCircle,
  LogOut,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Brand } from '@/components/game-screens';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  CATALOG_PATH,
  CATEGORIES_PATH,
  managerServices,
  saveCatalog,
  signInManager,
  signOutManager,
  verifyManager,
} from '@/lib/manager-firebase';
import {
  CATEGORIES,
  DIFFICULTIES,
  IMPORT_EXAMPLE,
  MAX_CATEGORY_LENGTH,
  MAX_JSON_BYTES,
  listCategories,
  normalizeQuestionText,
  previewImport,
  validateQuestion,
  type CatalogQuestion,
  type CategoryRecord,
  type ImportPreview,
  type QuestionCatalog,
} from '@/lib/question-catalog';

function managerError(error: unknown) {
  const code = (error as { code?: string })?.code ?? '';
  if (
    error instanceof Error &&
    error.message === 'That password is not correct.'
  )
    return error.message;
  if (code.includes('operation-not-allowed'))
    return 'Password sign-in is not enabled for this project yet.';
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found') ||
    code.includes('invalid-login')
  )
    return 'Could not open the manager account. Try the password again.';
  if (/permission/i.test(String(error)))
    return 'This sign-in cannot edit the shared question bank.';
  if (code.includes('network'))
    return 'Couldn’t connect. Your work is still here. Check your connection and try again.';
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.';
}
function CatalogSelect({
  label,
  value,
  values,
  onChange,
}: {
  label: string;
  value: string;
  values: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select
      value={value}
      items={values}
      onValueChange={(v) => v !== null && onChange(v)}
    >
      <SelectTrigger className="manager-select" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="manager-menu">
        {values.map((v) => (
          <SelectItem key={v.value} value={v.value}>
            {v.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
const pretty = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);
function Notice({
  children,
  error = false,
}: {
  children: React.ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={`manager-notice ${error ? 'notice-error' : ''}`}
      role={error ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}
function downloadJson(data: unknown, filename: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function freshQuestion(): CatalogQuestion {
  return {
    id: `q-${crypto.getRandomValues(new Uint32Array(2)).join('-')}`,
    category: 'Old Testament',
    difficulty: 'easy',
    question: '',
    options: ['', '', '', ''],
    correctIndex: 0,
    reference: '',
    explanation: '',
    enabled: true,
  };
}

export default function QuestionManager() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [catalog, setCatalog] = useState<QuestionCatalog | null>(null);
  const [knownCategories, setKnownCategories] = useState<string[]>([
    ...CATEGORIES,
  ]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [voices, setVoices] = useState<Record<string, QuestionVoice> | null>(
    null,
  );
  const [voiceStatusError, setVoiceStatusError] = useState('');
  const [voiceProgress, setVoiceProgress] = useState('');
  const [password, setPassword] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{
    original: CatalogQuestion | null;
    initial: CatalogQuestion;
    value: CatalogQuestion;
    revision: number;
  } | null>(null);
  const [editorError, setEditorError] = useState<string[]>([]);
  const [discard, setDiscard] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<CatalogQuestion | null>(
    null,
  );
  const [removeRevision, setRemoveRevision] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const previousUser = useRef<string | null>(null);
  const editorDirty =
    !!editor && JSON.stringify(editor.value) !== JSON.stringify(editor.initial);
  useEffect(() => {
    const { auth } = managerServices();
    let generation = 0;
    const stop = onAuthStateChanged(auth, (current) => {
      const token = ++generation;
      if (
        current &&
        !current.providerData.some(
          (provider) => provider.providerId === 'password',
        )
      ) {
        void signOutManager();
        return;
      }
      if (previousUser.current && previousUser.current !== current?.uid) {
        setEditor(null);
        setImportOpen(false);
        setRemoveTarget(null);
      }
      previousUser.current = current?.uid ?? null;
      setUser(current);
      setAllowed(false);
      setCatalog(null);
      setVoices(null);
      setVoiceStatusError('');
      setError('');
      setAuthReady(false);
      setConnected(false);
      if (!current) {
        setAuthReady(true);
        return;
      }
      void verifyManager()
        .then(() => {
          if (token === generation) setAllowed(true);
        })
        .catch((e) => {
          if (token === generation) setError(managerError(e));
        })
        .finally(() => {
          if (token === generation) setAuthReady(true);
        });
    });
    return () => {
      generation++;
      stop();
    };
  }, [attempt]);
  useEffect(() => {
    if (!allowed) return;
    const { db } = managerServices();
    const stopVoices = onValue(
      ref(db, 'bibleParty/questionVoices'),
      (snapshot) => {
        setVoices(snapshot.val() ?? {});
      },
      (error) => {
        setVoices(null);
        setVoiceStatusError(
          /permission.denied/i.test(error.message)
            ? 'Firebase denied access to voice recordings. Deploy the Realtime Database rules and refresh this page.'
            : 'Could not load voice recordings. Refresh this page to retry.',
        );
      },
    );
    const stopBank = onValue(
      ref(db, CATALOG_PATH),
      (snapshot) => {
        const bank = snapshot.val() as QuestionCatalog | null;
        setCatalog(bank);
        if (!bank) setError('The shared question bank is not initialized yet.');
      },
      (e) => setError(managerError(e)),
    );
    const stopCategories = onValue(
      ref(db, CATEGORIES_PATH),
      (snapshot) => {
        const records = (snapshot.val() ?? {}) as Record<
          string,
          CategoryRecord
        >;
        setKnownCategories(
          listCategories([...CATEGORIES, ...Object.keys(records)]),
        );
      },
      (e) => setError(managerError(e)),
    );
    const stopConnection = onValue(ref(db, '.info/connected'), (s) =>
      setConnected(s.val() === true),
    );
    return () => {
      stopVoices();
      stopBank();
      stopCategories();
      stopConnection();
    };
  }, [allowed]);
  useEffect(() => {
    if (!editorDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [editorDirty]);
  const questions = useMemo(
    () =>
      Object.values(catalog?.questions ?? {}).sort((a, b) =>
        a.id.localeCompare(b.id),
      ),
    [catalog],
  );
  const categories = useMemo(
    () => listCategories(knownCategories, questions),
    [knownCategories, questions],
  );
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return questions.filter(
      (q) =>
        (category === 'all' || q.category === category) &&
        (difficulty === 'all' || q.difficulty === difficulty) &&
        (status === 'all' || q.enabled === (status === 'active')) &&
        (!term ||
          `${q.id} ${q.question} ${q.reference} ${q.options.join(' ')}`
            .toLowerCase()
            .includes(term)),
    );
  }, [questions, search, category, difficulty, status]);
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * 20, currentPage * 20);
  const activeCount = questions.filter((q) => q.enabled).length;
  const disabled = busy || !connected || !catalog;
  const missingVoices = filtered.filter(
    (q) => q.enabled && voices?.[q.id]?.source !== voiceSource(q),
  );
  async function generateVoices(batch: CatalogQuestion[]) {
    if (!user || !voices || busy || !batch.length) return;
    setBusy(true);
    setError('');
    setNotice('');
    const generate = httpsCallable<{ id: string }, { skipped: boolean }>(
      getFunctions(managerServices().auth.app),
      'generateQuestionVoice',
      { timeout: 125000 },
    );
    let ready = 0;
    let current = '';
    try {
      for (const [i, q] of batch.entries()) {
        current = q.id;
        setVoiceProgress('Recording ' + (i + 1) + ' of ' + batch.length);
        const result = await generate({ id: q.id });
        if (!result.data.skipped) ready++;
      }
      setNotice('Audio ready for ' + ready + ' questions.');
    } catch (e) {
      setError(
        'Stopped at ' +
          current +
          '. ' +
          managerError(e) +
          ' Retry to continue with missing recordings.',
      );
    } finally {
      setVoiceProgress('');
      setBusy(false);
    }
  }
  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signInManager(password);
    } catch (e) {
      setError(managerError(e));
    } finally {
      setBusy(false);
    }
  }
  function openEditor(question?: CatalogQuestion) {
    if (!catalog) return;
    setEditorError([]);
    const initial = question
      ? { ...question, options: [...question.options] }
      : freshQuestion();
    setEditor({
      original: question ?? null,
      initial,
      value: initial,
      revision: catalog.revision,
    });
  }
  function requestClose() {
    if (busy) return;
    if (editorDirty) setDiscard(true);
    else setEditor(null);
  }
  async function saveEditor(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || disabled) return;
    const checked = validateQuestion(editor.value);
    const errors = [...checked.errors];
    if (
      checked.question &&
      questions.some(
        (q) =>
          q.id !== checked.question!.id &&
          normalizeQuestionText(q.question) ===
            normalizeQuestionText(checked.question!.question),
      )
    )
      errors.push('A question with this text already exists in the bank.');
    if (
      !editor.original &&
      Object.hasOwn(catalog?.questions ?? {}, editor.value.id)
    )
      errors.push('This id already exists. Choose a different id.');
    if (errors.length || !checked.question) {
      setEditorError(errors);
      return;
    }
    setBusy(true);
    setEditorError([]);
    try {
      await saveCatalog(
        { [checked.question.id]: checked.question },
        editor.revision,
      );
      setNotice(
        editor.original
          ? 'Question updated. New games will use this version.'
          : 'Question added to the bank.',
      );
      setEditor(null);
    } catch (e) {
      setEditorError([managerError(e)]);
    } finally {
      setBusy(false);
    }
  }
  async function toggleQuestion(question: CatalogQuestion) {
    if (disabled || !catalog) return;
    setBusy(true);
    setError('');
    try {
      await saveCatalog(
        { [question.id]: { ...question, enabled: !question.enabled } },
        catalog.revision,
      );
      setNotice(
        question.enabled
          ? 'Question paused. New games will skip it.'
          : 'Question is active and ready for new games.',
      );
    } catch (e) {
      setError(managerError(e));
    } finally {
      setBusy(false);
    }
  }
  async function deleteQuestion() {
    if (!removeTarget || disabled || !catalog) return;
    setBusy(true);
    setError('');
    try {
      await saveCatalog({ [removeTarget.id]: null }, removeRevision);
      setNotice('Question deleted. Games already running are unchanged.');
      setRemoveTarget(null);
    } catch (e) {
      setError(managerError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="manager-shell">
      <header className="manager-topbar">
        <Brand />
        <span className="manager-area">
          <LibraryBig size={17} /> QUESTION MANAGER
        </span>
        <button
          className="manager-back"
          onClick={() => {
            location.hash = '';
          }}
        >
          <ArrowLeft size={16} /> Back to game
        </button>
      </header>
      {!authReady || !allowed ? (
        <main className="manager-login">
          <span className="manager-lock">
            <ShieldCheck size={32} />
          </span>
          <span className="eyebrow">BEHIND THE SHOW</span>
          <h1>
            Your questions.
            <br />
            Your next great game.
          </h1>
          <p>
            Manage the shared question bank, write new questions, and bring in a
            whole collection from JSON.
          </p>
          {error && <Notice error>{error}</Notice>}
          {!authReady ? (
            <p className="manager-loading">
              <LoaderCircle className="spin" size={20} /> Checking your access…
            </p>
          ) : user ? (
            <>
              <p className="account-note">Signed in as {user.email}</p>
              <button
                className="primary-button full"
                disabled={busy}
                onClick={() => void signOutManager()}
              >
                Sign out <ArrowRight size={18} />
              </button>
              <button
                className="manager-text-button"
                onClick={() => setAttempt((n) => n + 1)}
              >
                Check access again
              </button>
            </>
          ) : (
            <form onSubmit={login}>
              <label htmlFor="manager-password">Manager password</label>
              <input
                id="manager-password"
                className="manager-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                autoFocus
              />
              <button
                className="primary-button full"
                type="submit"
                disabled={busy || password.length === 0}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={18} />
                ) : (
                  <ShieldCheck size={19} />
                )}{' '}
                Unlock question manager
              </button>
            </form>
          )}
          <small>Editing is limited to the manager password.</small>
        </main>
      ) : (
        <main className="manager-main">
          <div className="manager-heading">
            <div>
              <span className="eyebrow">THE QUESTION BANK</span>
              <h1>Build a better show.</h1>
              <p>
                Write, refine, and organize the questions behind every round.
              </p>
            </div>
            <div className="manager-heading-actions">
              <button
                className="secondary-button"
                onClick={() => void generateVoices(missingVoices)}
                disabled={disabled || !voices || !missingVoices.length}
              >
                {voiceProgress ||
                  (!voices
                    ? voiceStatusError
                      ? 'Voice status unavailable'
                      : 'Loading voice status…'
                    : missingVoices.length
                      ? 'Generate missing voices (' + missingVoices.length + ')'
                      : 'No missing voices')}
              </button>
              <button
                className="secondary-button"
                onClick={() => setImportOpen(true)}
                disabled={disabled}
              >
                <Upload size={18} /> Import JSON
              </button>
              <button
                className="primary-button"
                onClick={() => openEditor()}
                disabled={disabled}
              >
                <Plus size={19} /> New question
              </button>
            </div>
          </div>
          <div className="manager-summary">
            <div>
              <strong>{questions.length}</strong>
              <span>Total questions</span>
            </div>
            <div>
              <strong>{activeCount}</strong>
              <span>
                <i className="status-dot" /> Active in new games
              </span>
            </div>
            <div>
              <strong>{questions.length - activeCount}</strong>
              <span>Paused</span>
            </div>
            <div className="manager-account">
              <span>
                <i className={`status-dot ${connected ? '' : 'offline'}`} />{' '}
                {connected ? 'Connected to Firebase' : 'Reconnecting…'}
              </span>
              <small>{user?.email}</small>
              <button
                aria-label="Sign out of question manager"
                title="Sign out"
                onClick={() => void signOutManager()}
                disabled={busy}
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
          {error && <Notice error>{error}</Notice>}
          {voiceStatusError && <Notice error>{voiceStatusError}</Notice>}
          {notice && (
            <Notice>
              <CheckCircle2 size={18} /> {notice}
              <button aria-label="Dismiss notice" onClick={() => setNotice('')}>
                <X size={16} />
              </button>
            </Notice>
          )}
          {!connected && (
            <Notice error>
              Changes are disabled while offline. Keep this page open to
              reconnect.
            </Notice>
          )}
          <section className="manager-list">
            <div className="manager-filters">
              <div className="manager-search">
                <Search size={18} />
                <Input
                  aria-label="Search questions"
                  placeholder="Search questions, answers, or references…"
                  value={search}
                  onChange={(e) => {
                    setPage(1);
                    setSearch(e.target.value);
                  }}
                />
              </div>
              <CatalogSelect
                label="Filter by collection"
                value={category}
                onChange={(value) => {
                  setPage(1);
                  setCategory(value);
                }}
                values={[
                  { value: 'all', label: 'All collections' },
                  ...categories.map((value) => ({ value, label: value })),
                ]}
              />
              <CatalogSelect
                label="Filter by difficulty"
                value={difficulty}
                onChange={(value) => {
                  setPage(1);
                  setDifficulty(value);
                }}
                values={[
                  { value: 'all', label: 'All difficulties' },
                  ...DIFFICULTIES.map((value) => ({
                    value,
                    label: pretty(value),
                  })),
                ]}
              />
              <CatalogSelect
                label="Filter by status"
                value={status}
                onChange={(value) => {
                  setPage(1);
                  setStatus(value);
                }}
                values={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'active', label: 'Active' },
                  { value: 'paused', label: 'Paused' },
                ]}
              />
            </div>
            <div className="manager-list-caption">
              <span>
                {filtered.length}{' '}
                {filtered.length === 1 ? 'question' : 'questions'}
                {search ||
                category !== 'all' ||
                difficulty !== 'all' ||
                status !== 'all'
                  ? ' matching your filters'
                  : ' in your library'}
              </span>
              <button
                onClick={() =>
                  downloadJson(filtered, 'bible-party-questions.json')
                }
                disabled={!filtered.length}
              >
                <Download size={15} /> Export{' '}
                {filtered.length === questions.length ? 'all' : 'filtered'}
              </button>
            </div>
            {!catalog ? (
              <div className="manager-empty">
                <LoaderCircle className="spin" />
                <h2>Loading your questions…</h2>
              </div>
            ) : !filtered.length ? (
              <div className="manager-empty">
                <LibraryBig size={36} />
                <h2>
                  {questions.length
                    ? 'No questions match.'
                    : 'Your next round starts here.'}
                </h2>
                <p>
                  {questions.length
                    ? 'Try a different search or clear the filters.'
                    : 'Write your first question or import a collection from JSON.'}
                </p>
                {questions.length ? (
                  <button
                    className="secondary-button"
                    onClick={() => {
                      setSearch('');
                      setCategory('all');
                      setDifficulty('all');
                      setStatus('all');
                    }}
                  >
                    Clear filters
                  </button>
                ) : (
                  <button
                    className="primary-button"
                    onClick={() => openEditor()}
                    disabled={disabled}
                  >
                    New question <Plus size={18} />
                  </button>
                )}
              </div>
            ) : (
              <Table className="manager-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>QUESTION</TableHead>
                    <TableHead>COLLECTION</TableHead>
                    <TableHead>DIFFICULTY</TableHead>
                    <TableHead>STATUS</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((q) => (
                    <TableRow key={q.id}>
                      <TableCell>
                        <button
                          className="question-open"
                          onClick={() => openEditor(q)}
                        >
                          <span className="question-id">{q.id}</span>
                          <strong>{q.question}</strong>
                          <span className="question-reference">
                            {q.reference}
                          </span>
                        </button>
                      </TableCell>
                      <TableCell>
                        <span className="collection-tag">{q.category}</span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`difficulty-tag difficulty-${q.difficulty}`}
                        >
                          {pretty(q.difficulty)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <button
                          className={`question-status ${q.enabled ? 'is-active' : ''}`}
                          onClick={() => void toggleQuestion(q)}
                          disabled={disabled}
                          aria-label={`${q.enabled ? 'Pause' : 'Activate'} question ${q.id}`}
                        >
                          <i />
                          {q.enabled ? 'Active' : 'Paused'}
                        </button>
                      </TableCell>
                      <TableCell>
                        <div className="row-actions">
                          {q.enabled &&
                            voices &&
                            voices[q.id]?.source !== voiceSource(q) && (
                              <button
                                title="Generate voice"
                                aria-label={'Generate voice for ' + q.id}
                                disabled={disabled}
                                onClick={() => void generateVoices([q])}
                              >
                                <Mic size={17} />
                              </button>
                            )}
                          <button
                            aria-label={`Edit ${q.id}`}
                            onClick={() => openEditor(q)}
                          >
                            <Pencil size={17} />
                          </button>
                          <button
                            aria-label={`Delete ${q.id}`}
                            disabled={disabled}
                            onClick={() => {
                              setError('');
                              setRemoveRevision(catalog!.revision);
                              setRemoveTarget(q);
                            }}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <div className="manager-pagination">
              <span>
                {filtered.length
                  ? `${(currentPage - 1) * 20 + 1}–${Math.min(currentPage * 20, filtered.length)} of ${filtered.length}`
                  : '0 questions'}
              </span>
              <div>
                <button
                  aria-label="Previous page"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <span>
                  Page {currentPage} of {pages}
                </span>
                <button
                  aria-label="Next page"
                  disabled={currentPage === pages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </section>
          <p className="manager-footnote">
            <ShieldCheck size={15} /> Saved questions are shared across hosts.
            Games already in progress keep their original questions.
          </p>
        </main>
      )}
      <Sheet
        open={!!editor}
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <SheetContent className="manager-editor" showCloseButton={false}>
          {editor && (
            <form onSubmit={saveEditor}>
              <div className="editor-header">
                <div>
                  <span className="eyebrow">
                    {editor.original ? 'REFINE THE ROUND' : 'ADD TO THE SHOW'}
                  </span>
                  <SheetTitle>
                    {editor.original ? 'Edit question' : 'New question'}
                  </SheetTitle>
                  <SheetDescription>
                    Four answers. One correct choice.
                  </SheetDescription>
                </div>
                <button
                  type="button"
                  className="manager-icon"
                  aria-label="Close editor"
                  onClick={requestClose}
                >
                  <X size={21} />
                </button>
              </div>
              <fieldset disabled={busy} className="editor-body">
                <label className="manager-field">
                  Question ID
                  <Input
                    value={editor.value.id}
                    readOnly={!!editor.original}
                    maxLength={40}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        value: { ...editor.value, id: e.target.value },
                      })
                    }
                  />
                  <small>
                    {editor.original
                      ? 'The ID stays the same when you edit a question.'
                      : 'A unique ID links this question to future JSON updates.'}
                  </small>
                </label>
                <label className="manager-field">
                  Question{' '}
                  <span className="field-count">
                    {editor.value.question.length}/300
                  </span>
                  <Textarea
                    rows={3}
                    maxLength={300}
                    placeholder="What will you ask your contestants?"
                    value={editor.value.question}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        value: { ...editor.value, question: e.target.value },
                      })
                    }
                  />
                </label>
                <div className="editor-columns">
                  <label className="manager-field">
                    Collection
                    <Input
                      list="manager-category-options"
                      maxLength={MAX_CATEGORY_LENGTH}
                      placeholder="Miracles, Prophets, …"
                      value={editor.value.category}
                      onChange={(e) =>
                        setEditor({
                          ...editor,
                          value: {
                            ...editor.value,
                            category: e.target.value,
                          },
                        })
                      }
                    />
                    <datalist id="manager-category-options">
                      {categories.map((value) => (
                        <option key={value} value={value} />
                      ))}
                    </datalist>
                    <small>
                      New names are added to the shared collection list on save.
                    </small>
                  </label>
                  <div className="manager-field">
                    <span>Difficulty</span>
                    <CatalogSelect
                      label="Question difficulty"
                      value={editor.value.difficulty}
                      values={DIFFICULTIES.map((value) => ({
                        value,
                        label: pretty(value),
                      }))}
                      onChange={(value) =>
                        setEditor({
                          ...editor,
                          value: {
                            ...editor.value,
                            difficulty: value as CatalogQuestion['difficulty'],
                          },
                        })
                      }
                    />
                  </div>
                </div>
                <div className="answer-editor-heading">
                  <strong>Answer choices</strong>
                  <span>Select the correct answer</span>
                </div>
                <RadioGroup
                  value={String(editor.value.correctIndex)}
                  onValueChange={(value) =>
                    setEditor({
                      ...editor,
                      value: { ...editor.value, correctIndex: Number(value) },
                    })
                  }
                  aria-label="Correct answer"
                  className="editor-answers"
                >
                  {editor.value.options.map((option, i) => (
                    <div
                      className={`editor-option ${editor.value.correctIndex === i ? 'option-correct' : ''}`}
                      key={i}
                    >
                      <RadioGroupItem
                        value={String(i)}
                        aria-label={`Answer ${'ABCD'[i]} is correct`}
                      />
                      <span className="option-letter">{'ABCD'[i]}</span>
                      <Input
                        aria-label={`Answer ${'ABCD'[i]}`}
                        maxLength={150}
                        placeholder={`Answer ${'ABCD'[i]}`}
                        value={option}
                        onChange={(e) => {
                          const options = [...editor.value.options];
                          options[i] = e.target.value;
                          setEditor({
                            ...editor,
                            value: { ...editor.value, options },
                          });
                        }}
                      />
                      {editor.value.correctIndex === i && <Check size={17} />}
                    </div>
                  ))}
                </RadioGroup>
                <label className="manager-field" htmlFor="editor-reference">
                  Bible reference
                  <Input
                    id="editor-reference"
                    maxLength={100}
                    placeholder="e.g. John 3:16"
                    value={editor.value.reference}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        value: { ...editor.value, reference: e.target.value },
                      })
                    }
                  />
                </label>
                <label className="manager-field">
                  Answer explanation{' '}
                  <span className="field-count">
                    {editor.value.explanation.length}/600
                  </span>
                  <Textarea
                    rows={3}
                    maxLength={600}
                    placeholder="A short explanation shown after the answer is revealed."
                    value={editor.value.explanation}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        value: { ...editor.value, explanation: e.target.value },
                      })
                    }
                  />
                </label>
                <div className="editor-enabled">
                  <div>
                    <strong>Active in new games</strong>
                    <p>
                      Turn off to keep this question in the bank without using
                      it in games.
                    </p>
                  </div>
                  <Switch
                    checked={editor.value.enabled}
                    onCheckedChange={(enabled) =>
                      setEditor({
                        ...editor,
                        value: { ...editor.value, enabled },
                      })
                    }
                    aria-label="Active in new games"
                  />
                </div>
                {!!editorError.length && (
                  <Notice error>
                    <ul>
                      {editorError.map((message) => (
                        <li key={message}>{message}</li>
                      ))}
                    </ul>
                  </Notice>
                )}
                {catalog && editor.revision !== catalog.revision && (
                  <Notice error>
                    <span>
                      The bank changed while you were editing. Review the
                      current version before saving.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const latest = catalog.questions?.[editor.value.id];
                        if (editor.original && !latest) {
                          setEditorError([
                            'This question was deleted by another editor. Copy your work into a new question.',
                          ]);
                          return;
                        }
                        setEditor({
                          ...editor,
                          original: latest ?? null,
                          revision: catalog.revision,
                        });
                        setEditorError([]);
                      }}
                    >
                      Keep my draft against the latest bank
                    </button>
                  </Notice>
                )}
              </fieldset>
              <div className="editor-footer">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={requestClose}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  className="primary-button"
                  disabled={
                    disabled ||
                    (!!catalog && catalog.revision !== editor.revision)
                  }
                >
                  {busy ? (
                    <LoaderCircle className="spin" size={18} />
                  ) : (
                    <Check size={18} />
                  )}{' '}
                  Save question
                </button>
              </div>
            </form>
          )}
        </SheetContent>
      </Sheet>
      <Dialog open={discard} onOpenChange={setDiscard}>
        <DialogContent className="manager-dialog">
          <DialogTitle>Discard your changes?</DialogTitle>
          <DialogDescription>
            Your unsaved edits will be lost.
          </DialogDescription>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => setDiscard(false)}
            >
              Keep editing
            </button>
            <button
              className="primary-button"
              onClick={() => {
                setDiscard(false);
                setEditor(null);
              }}
            >
              Discard changes
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!removeTarget}
        onOpenChange={(open) => {
          if (!open && !busy) setRemoveTarget(null);
        }}
      >
        <DialogContent className="manager-dialog">
          <DialogTitle>Delete this question?</DialogTitle>
          <DialogDescription>
            {removeTarget?.question} — This removes it from future games. You
            can pause it instead to keep it in the bank.
          </DialogDescription>
          {error && <Notice error>{error}</Notice>}
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => setRemoveTarget(null)}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              className="danger-button"
              disabled={disabled}
              onClick={() => void deleteQuestion()}
            >
              {busy ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <Trash2 size={18} />
              )}{' '}
              Delete question
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {importOpen && (
        <JsonImporter
          open={importOpen}
          onClose={() => setImportOpen(false)}
          catalog={catalog}
          categories={categories}
          connected={connected}
          onImported={(message) => {
            setNotice(message);
            setImportOpen(false);
          }}
        />
      )}
    </div>
  );
}

function JsonImporter({
  open,
  onClose,
  catalog,
  categories,
  connected,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  catalog: QuestionCatalog | null;
  categories: string[];
  connected: boolean;
  onImported: (message: string) => void;
}) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'skip' | 'update'>('skip');
  const [preview, setPreview] = useState<{
    result: ImportPreview;
    revision: number;
  } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewElement = useRef<HTMLElement>(null);
  useEffect(() => {
    if (preview)
      previewElement.current?.scrollIntoView({
        block: 'start',
        behavior: 'instant',
      });
  }, [preview]);
  function changeText(value: string) {
    setText(value);
    setPreview(null);
    setError('');
  }
  async function loadFile(file?: File) {
    if (!file) return;
    setPreview(null);
    setText('');
    setError('');
    if (file.size > MAX_JSON_BYTES) {
      setError('This file is larger than 2 MB. Split it into smaller batches.');
      return;
    }
    try {
      changeText(await file.text());
    } catch {
      setError('Couldn’t read this file. Try selecting it again.');
    }
  }
  function inspect() {
    if (!catalog) return;
    setPreview({
      result: previewImport(text, catalog.questions ?? {}, mode, categories),
      revision: catalog.revision,
    });
    setError('');
  }
  async function commit() {
    if (
      !preview ||
      !catalog ||
      busy ||
      !connected ||
      preview.result.errors.length
    )
      return;
    if (preview.revision !== catalog.revision) {
      setError(
        'The bank changed after this preview. Preview again to check the latest questions.',
      );
      return;
    }
    const checked = previewImport(
      text,
      catalog.questions ?? {},
      mode,
      categories,
    );
    if (checked.errors.length) {
      setPreview({ result: checked, revision: catalog.revision });
      return;
    }
    const changes = Object.fromEntries(
      checked.rows
        .filter(
          (row) =>
            row.question && (row.action === 'add' || row.action === 'update'),
        )
        .map((row) => [row.question!.id, row.question!]),
    );
    if (!Object.keys(changes).length) return;
    setBusy(true);
    setError('');
    try {
      await saveCatalog(changes, preview.revision);
      const categoryNote = checked.newCategories.length
        ? ` New collections: ${checked.newCategories.join(', ')}.`
        : '';
      onImported(
        `Import complete: ${checked.adds} added, ${checked.updates} updated, ${checked.skips} skipped.${categoryNote}`,
      );
    } catch (e) {
      setError(managerError(e));
    } finally {
      setBusy(false);
    }
  }
  const result = preview?.result;
  const count = (result?.adds ?? 0) + (result?.updates ?? 0);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent className="manager-import" showCloseButton={!busy}>
        <div className="import-header">
          <span className="eyebrow">
            <FileJson size={16} /> BRING YOUR COLLECTION
          </span>
          <DialogTitle>Import questions from JSON</DialogTitle>
          <DialogDescription>
            Preview every change before it reaches the question bank. Up to 500
            questions or 2 MB per batch.
          </DialogDescription>
        </div>
        <div className="import-body">
          <div className="import-source">
            <div>
              <label htmlFor="question-json">Paste your JSON</label>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={busy}
              >
                <Upload size={16} /> Choose .json file
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                aria-label="Choose JSON file"
                onChange={(e) => {
                  void loadFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <Textarea
              id="question-json"
              className="json-input"
              spellCheck={false}
              rows={11}
              value={text}
              onChange={(e) => changeText(e.target.value)}
              placeholder={
                '[\n  { "id": "custom-001", "question": "...", ... }\n]'
              }
              disabled={busy}
            />
            <div className="json-help">
              <span>
                Use an array, or <code>{'{ "questions": [...] }'}</code>.
                Correct answers use 0–3 for A–D.
              </span>
              <button
                onClick={() =>
                  downloadJson(
                    JSON.parse(IMPORT_EXAMPLE),
                    'bible-party-import-example.json',
                  )
                }
              >
                <Download size={14} /> Example JSON
              </button>
            </div>
          </div>
          <div className="import-options">
            <div>
              <strong>When an ID already exists</strong>
              <p>Questions missing from this import stay in the bank.</p>
            </div>
            <CatalogSelect
              label="Existing question behavior"
              value={mode}
              onChange={(v) => {
                setMode(v as 'skip' | 'update');
                setPreview(null);
              }}
              values={[
                { value: 'skip', label: 'Keep existing · skip matching IDs' },
                {
                  value: 'update',
                  label: 'Update questions with matching IDs',
                },
              ]}
            />
          </div>
          {error && <Notice error>{error}</Notice>}
          {preview && preview.revision !== catalog?.revision && (
            <Notice error>
              The bank changed after this preview. Preview again before
              importing.
            </Notice>
          )}
          {result && (
            <section
              ref={previewElement}
              className="import-preview"
              aria-label="Import preview"
            >
              <div className="import-counts">
                <span>
                  <b>{result.adds}</b> new
                </span>
                <span>
                  <b>{result.updates}</b> updates
                </span>
                <span>
                  <b>{result.skips}</b> skipped
                </span>
                <span className={result.errors.length ? 'preview-errors' : ''}>
                  <b>{result.rows.filter((r) => r.errors.length).length}</b>{' '}
                  invalid rows
                </span>
              </div>
              {!!result.newCategories.length && !result.errors.length && (
                <Notice>
                  New collections will be registered:{' '}
                  {result.newCategories.join(', ')}.
                </Notice>
              )}
              {result.errors.map((message) => (
                <Notice error key={message}>
                  {message}
                </Notice>
              ))}
              {!result.errors.length && (
                <Notice>
                  <CheckCircle2 size={17} />{' '}
                  {count
                    ? 'Validation passed. Ready to import.'
                    : 'All IDs already exist. Nothing will be changed.'}
                </Notice>
              )}
              <div className="preview-rows">
                {result.rows.map((row) => (
                  <div
                    key={row.row}
                    className={row.errors.length ? 'invalid-row' : ''}
                  >
                    <span className="preview-row-number">{row.row}</span>
                    <div>
                      <strong>
                        {row.question?.question || 'Invalid question'}
                      </strong>
                      <small>
                        {row.question?.id ?? 'Check required fields'}
                      </small>
                      {row.errors.map((message) => (
                        <p key={message}>{message}</p>
                      ))}
                    </div>
                    <span className={`import-action action-${row.action}`}>
                      {pretty(row.action)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
        <div className="import-footer">
          <button
            className="secondary-button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <div>
            <button
              className="secondary-button"
              disabled={busy || !text.trim() || !catalog}
              onClick={inspect}
            >
              <Search size={17} />{' '}
              {preview ? 'Preview again' : 'Preview import'}
            </button>
            <button
              className="primary-button"
              disabled={
                busy ||
                !connected ||
                !count ||
                !preview ||
                !!result?.errors.length ||
                preview.revision !== catalog?.revision
              }
              onClick={() => void commit()}
            >
              {busy ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <Upload size={18} />
              )}{' '}
              Import {count || ''} {count === 1 ? 'question' : 'questions'}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
