import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Anchor,
  LogOut,
  Pencil,
  Plus,
  Radio,
  Search,
  Trash2,
  WifiOff
} from 'lucide-react';
import {
  createEquipment,
  deleteEquipment,
  fetchConfig,
  fetchEquipment,
  fetchLogs,
  fetchMe,
  getStoredToken,
  setStoredToken,
  updateEquipment,
  updateEquipmentStatus,
  type AppConfig
} from './api';
import { getBrowserSupabase } from './supabaseClient';
import { EquipmentFormModal } from './components/EquipmentFormModal';
import { LoginView } from './components/LoginView';
import { useEquipmentSocket } from './hooks/useEquipmentSocket';
import {
  EQUIPMENT_STATUSES,
  type ActivityLog,
  type EquipmentItem,
  type EquipmentStatus,
  type User,
  type WsEvent
} from './types';

function formatTimestamp(raw: string): string {
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function sortEquipment(list: EquipmentItem[]): EquipmentItem[] {
  return [...list].sort((a, b) => {
    const timeA = Date.parse(a.updated_at.includes('T') ? a.updated_at : `${a.updated_at.replace(' ', 'T')}Z`) || 0;
    const timeB = Date.parse(b.updated_at.includes('T') ? b.updated_at : `${b.updated_at.replace(' ', 'T')}Z`) || 0;
    if (timeB !== timeA) return timeB - timeA;
    return b.id - a.id;
  });
}

function statusClassName(status: EquipmentStatus): string {
  return `status-badge status-${status.toLowerCase()}`;
}

export function App() {
  const [appConfig, setAppConfig] = useState<AppConfig>({
    authMode: 'local',
    supabaseUrl: null,
    supabaseAnonKey: null
  });
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);

  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<EquipmentItem | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setAuthChecking(true);

    fetchConfig()
      .then(async (cfg) => {
        if (cancelled) return;
        setAppConfig(cfg);

        let activeToken = token;
        if (!activeToken && cfg.authMode === 'supabase') {
          const supabase = getBrowserSupabase(cfg.supabaseUrl, cfg.supabaseAnonKey);
          if (supabase) {
            const { data } = await supabase.auth.getSession();
            if (data.session?.access_token) {
              activeToken = data.session.access_token;
              setStoredToken(activeToken);
              if (!cancelled) setToken(activeToken);
              if (window.location.hash) {
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
              }
            }
          }
        }

        if (!activeToken) {
          if (!cancelled) setUser(null);
          return;
        }

        const res = await fetchMe();
        if (!cancelled) setUser(res.user);
      })
      .catch(() => {
        if (!cancelled) {
          setStoredToken(null);
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (appConfig.authMode !== 'supabase') return;
    const supabase = getBrowserSupabase(appConfig.supabaseUrl, appConfig.supabaseAnonKey);
    if (!supabase) return;

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextToken = session?.access_token ?? null;
      if (nextToken && nextToken !== getStoredToken()) {
        setStoredToken(nextToken);
        setToken(nextToken);
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, [appConfig]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoadingData(true);
    setErrorBanner(null);

    Promise.all([fetchEquipment(), fetchLogs(30)])
      .then(([eqRes, logRes]) => {
        if (cancelled) return;
        setItems(sortEquipment(eqRes.items));
        setLogs(logRes.logs);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorBanner(err instanceof Error ? err.message : 'Failed to load equipment');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleWsEvent = useCallback((event: WsEvent) => {
    if (event.event === 'equipment:created') {
      const { item, log } = event.payload;
      setItems((prev) => {
        if (prev.some((x) => x.id === item.id)) return prev;
        return sortEquipment([item, ...prev]);
      });
      if (log) {
        setLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)].slice(0, 30));
      }
      return;
    }

    if (event.event === 'equipment:updated') {
      const { item, log } = event.payload;
      setItems((prev) => {
        const exists = prev.some((x) => x.id === item.id);
        const next = exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
        return sortEquipment(next);
      });
      if (log) {
        setLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)].slice(0, 30));
      }
      return;
    }

    if (event.event === 'equipment:deleted') {
      const { id, log } = event.payload;
      setItems((prev) => prev.filter((x) => x.id !== id));
      if (log) {
        setLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)].slice(0, 30));
      }
    }
  }, []);

  const wsState = useEquipmentSocket(user ? token : null, handleWsEvent);

  const availableTypes = useMemo(() => {
    const unique = new Set(items.map((i) => i.type));
    return ['All', ...Array.from(unique).sort()];
  }, [items]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { All: items.length };
    for (const s of EQUIPMENT_STATUSES) counts[s] = 0;
    for (const item of items) {
      counts[item.status] = (counts[item.status] || 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (typeFilter !== 'All' && item.type !== typeFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.type.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, search, statusFilter, typeFilter]);

  async function handleLogout() {
    const supabase = getBrowserSupabase(appConfig.supabaseUrl, appConfig.supabaseAnonKey);
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setItems([]);
    setLogs([]);
  }

  async function handleSaveItem(payload: {
    name: string;
    type: string;
    status: EquipmentStatus;
  }) {
    if (editingItem) {
      const { item } = await updateEquipment(editingItem.id, payload);
      setItems((prev) =>
        sortEquipment(prev.map((x) => (x.id === item.id ? item : x)))
      );
    } else {
      const { item } = await createEquipment(payload);
      setItems((prev) =>
        prev.some((x) => x.id === item.id) ? prev : sortEquipment([item, ...prev])
      );
    }
  }

  async function handleQuickStatusChange(id: number, nextStatus: EquipmentStatus) {
    setErrorBanner(null);
    try {
      const { item } = await updateEquipmentStatus(id, nextStatus);
      setItems((prev) =>
        sortEquipment(prev.map((x) => (x.id === item.id ? item : x)))
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not update status');
    }
  }

  async function handleDelete(id: number) {
    setErrorBanner(null);
    try {
      await deleteEquipment(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      setPendingDeleteId(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not delete equipment');
    }
  }

  if (authChecking) {
    return (
      <div className="auth-shell">
        <div className="loading-state">Verifying operator session...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        config={appConfig}
        onAuthenticated={(authedUser, nextToken) => {
          setUser(authedUser);
          setToken(nextToken);
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark">
            <Anchor size={18} strokeWidth={2} />
          </div>
          <div>
            <h1>EyeROV Equipment Tracker</h1>
          </div>
        </div>

        <div className="topbar-right">
          <div
            className={`ws-pill ws-${wsState}`}
            title="Real-time WebSocket synchronization status"
          >
            {wsState === 'connected' ? <Radio size={14} /> : <WifiOff size={14} />}
            <span>
              {wsState === 'connected'
                ? 'Live sync'
                : wsState === 'reconnecting'
                  ? 'Reconnecting'
                  : 'Offline'}
            </span>
          </div>

          <div className="operator-chip">
            <span className="operator-name">{user.username}</span>
            <span className="operator-role">{user.role}</span>
          </div>

          <button type="button" className="btn-secondary btn-sm" onClick={handleLogout}>
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="inventory-panel">
          <div className="status-strip" role="tablist" aria-label="Filter by equipment status">
            {(['All', ...EQUIPMENT_STATUSES] as const).map((status) => (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={statusFilter === status}
                className={`status-filter-pill ${statusFilter === status ? 'is-active' : ''}`}
                onClick={() => setStatusFilter(status)}
              >
                <span>{status}</span>
                <span className="count-badge">{statusCounts[status] ?? 0}</span>
              </button>
            ))}
          </div>

          <div className="toolbar">
            <div className="toolbar-filters">
              <div className="search-box">
                <Search size={16} />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search equipment or type..."
                  aria-label="Search equipment"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Filter by equipment type"
                className="type-select"
              >
                {availableTypes.map((t) => (
                  <option key={t} value={t}>
                    {t === 'All' ? 'All types' : t}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
            >
              <Plus size={16} />
              <span>Add equipment</span>
            </button>
          </div>

          {errorBanner && (
            <div className="error-banner" role="alert">
              {errorBanner}
            </div>
          )}

          {loadingData ? (
            <div className="empty-state">Loading equipment inventory...</div>
          ) : filteredItems.length === 0 ? (
            <div className="empty-state">
              <p>No equipment matches the current filter.</p>
              {(search || statusFilter !== 'All' || typeFilter !== 'All') && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('All');
                    setTypeFilter('All');
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="equipment-table">
                <thead>
                  <tr>
                    <th>Equipment</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Last updated</th>
                    <th className="col-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="item-name">{item.name}</div>
                        <div className="item-id">ID #{item.id}</div>
                      </td>
                      <td>
                        <span className="type-tag">{item.type}</span>
                      </td>
                      <td>
                        <select
                          aria-label={`Change status for ${item.name}`}
                          value={item.status}
                          onChange={(e) =>
                            handleQuickStatusChange(item.id, e.target.value as EquipmentStatus)
                          }
                          className={statusClassName(item.status)}
                        >
                          {EQUIPMENT_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="meta-time">{formatTimestamp(item.updated_at)}</div>
                        <div className="meta-actor">by {item.updated_by}</div>
                      </td>
                      <td className="col-actions">
                        {pendingDeleteId === item.id ? (
                          <div className="confirm-delete">
                            <button
                              type="button"
                              className="btn-danger btn-xs"
                              onClick={() => handleDelete(item.id)}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="btn-secondary btn-xs"
                              onClick={() => setPendingDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Edit ${item.name}`}
                              onClick={() => {
                                setEditingItem(item);
                                setModalOpen(true);
                              }}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn-danger"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => setPendingDeleteId(item.id)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="activity-panel" aria-label="Live activity log">
          <div className="panel-header">
            <Activity size={16} />
            <h2>Live activity</h2>
          </div>

          {logs.length === 0 ? (
            <div className="activity-empty">No recent events recorded.</div>
          ) : (
            <ul className="activity-list">
              {logs.map((entry) => (
                <li key={entry.id} className="activity-item">
                  <div className="activity-title">
                    <strong>{entry.equipment_name}</strong>
                    <span className="activity-actor">{entry.actor}</span>
                  </div>
                  <div className="activity-detail">
                    {entry.action === 'status_changed' && (
                      <span>
                        {entry.from_status} → <strong>{entry.to_status}</strong>
                      </span>
                    )}
                    {entry.action === 'created' && (
                      <span>
                        Added as <strong>{entry.to_status}</strong>
                      </span>
                    )}
                    {entry.action === 'updated' && <span>Details updated</span>}
                    {entry.action === 'deleted' && (
                      <span>Removed (was {entry.from_status})</span>
                    )}
                  </div>
                  <div className="activity-time">{formatTimestamp(entry.created_at)}</div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </main>

      <EquipmentFormModal
        open={modalOpen}
        editingItem={editingItem}
        existingTypes={availableTypes.filter((t) => t !== 'All')}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveItem}
      />
    </div>
  );
}
