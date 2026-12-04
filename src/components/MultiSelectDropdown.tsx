import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

interface MultiSelectDropdownProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (nextSelected: string[]) => void;
  placeholder?: string;
}

export const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  label,
  options,
  selected,
  onChange,
  placeholder = 'All Selected',
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, search]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggleOption = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(selected.filter((v) => v !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const summaryText =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? selected[0]
        : `${selected.length} selected`;

  return (
    <div className="mb-multiselect position-relative" ref={containerRef}>
      <label className="form-label mb-1 fw-semibold text-secondary" style={{ fontSize: '0.72rem' }}>
        {label}
      </label>
      <button
        type="button"
        className={`form-select form-select-sm text-start d-flex align-items-center justify-content-between gap-1 ${
          selected.length > 0 ? 'border-primary bg-primary-subtle bg-opacity-10' : ''
        }`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="text-truncate" style={{ fontSize: '0.78rem' }}>
          {summaryText}
        </span>
        <span className="d-inline-flex align-items-center gap-1 flex-shrink-0">
          {selected.length > 0 && (
            <span
              role="button"
              tabIndex={0}
              aria-label={`Clear ${label}`}
              className="text-muted hover-dark d-inline-flex"
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange([]);
                }
              }}
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown size={14} className="text-muted" />
        </span>
      </button>

      {open && (
        <div
          className="card shadow-lg border position-absolute start-0 end-0 mt-1"
          style={{ zIndex: 1080, minWidth: '220px' }}
        >
          <div className="p-2 border-bottom bg-light">
            <div className="input-group input-group-sm">
              <span className="input-group-text bg-white">
                <Search size={12} className="text-muted" />
              </span>
              <input
                type="text"
                className="form-control"
                placeholder={`Filter ${label.toLowerCase()}...`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
              />
            </div>
            <div className="d-flex justify-content-between align-items-center mt-1 px-1">
              <span className="text-muted" style={{ fontSize: '0.68rem' }}>
                {options.length} option{options.length === 1 ? '' : 's'}
              </span>
              <div className="d-flex gap-2">
                {options.length > 0 && options.length <= 50 && (
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 text-decoration-none"
                    style={{ fontSize: '0.68rem' }}
                    onClick={() => onChange(options.slice())}
                  >
                    Select all
                  </button>
                )}
                {selected.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 text-danger text-decoration-none"
                    style={{ fontSize: '0.68rem' }}
                    onClick={() => onChange([])}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div style={{ maxHeight: '210px', overflowY: 'auto' }} className="p-1">
            {filteredOptions.length === 0 ? (
              <div className="text-muted text-center py-2" style={{ fontSize: '0.75rem' }}>
                No matching values
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedSet.has(opt);
                return (
                  <label
                    key={opt}
                    className={`d-flex align-items-start gap-2 px-2 py-1 rounded cursor-pointer mb-option-item ${
                      checked ? 'bg-primary bg-opacity-10 fw-semibold' : ''
                    }`}
                    style={{ fontSize: '0.76rem', cursor: 'pointer' }}
                  >
                    <input
                      type="checkbox"
                      className="form-check-input mt-1 flex-shrink-0"
                      checked={checked}
                      onChange={() => toggleOption(opt)}
                    />
                    <span className="text-break">{opt}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
