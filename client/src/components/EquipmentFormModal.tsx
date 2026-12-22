import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  EQUIPMENT_STATUSES,
  EQUIPMENT_TYPES,
  type EquipmentItem,
  type EquipmentStatus
} from '../types';

interface EquipmentFormModalProps {
  open: boolean;
  editingItem: EquipmentItem | null;
  existingTypes: string[];
  onClose: () => void;
  onSave: (payload: { name: string; type: string; status: EquipmentStatus }) => Promise<void>;
}

export function EquipmentFormModal({
  open,
  editingItem,
  existingTypes,
  onClose,
  onSave
}: EquipmentFormModalProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState<EquipmentStatus>('Available');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingItem) {
      setName(editingItem.name);
      setType(editingItem.type);
      setStatus(editingItem.status);
    } else {
      setName('');
      setType('');
      setStatus('Available');
    }
  }, [open, editingItem]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const suggestedTypes = Array.from(new Set([...EQUIPMENT_TYPES, ...existingTypes])).sort();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Equipment name is required');
      return;
    }
    if (!type.trim()) {
      setError('Equipment type is required');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({ name: name.trim(), type: type.trim(), status });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save equipment');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="equipment-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="equipment-modal-title">
            {editingItem ? 'Edit equipment' : 'Add equipment'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <label className="field">
            <span>Equipment name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter equipment name"
              maxLength={80}
              autoFocus
              required
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span>Type</span>
              <input
                type="text"
                list="equipment-types-list"
                value={type}
                onChange={(e) => setType(e.target.value)}
                placeholder="e.g. ROV, Sonar, Sensor"
                maxLength={40}
                required
              />
              <datalist id="equipment-types-list">
                {suggestedTypes.map((itemType) => (
                  <option key={itemType} value={itemType} />
                ))}
              </datalist>
            </label>

            <label className="field">
              <span>Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as EquipmentStatus)}
              >
                {EQUIPMENT_STATUSES.map((itemStatus) => (
                  <option key={itemStatus} value={itemStatus}>
                    {itemStatus}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <div className="error-banner" role="alert">
              {error}
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingItem ? 'Save changes' : 'Add item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
