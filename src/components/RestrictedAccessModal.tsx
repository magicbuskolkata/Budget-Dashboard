import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, X } from 'lucide-react';
import { verifyRestrictedMenuPassword } from '../utils/restrictedAccess';

interface RestrictedAccessModalProps {
  open: boolean;
  onClose: () => void;
  onUnlocked: () => void;
}

export const RestrictedAccessModal: React.FC<RestrictedAccessModalProps> = ({
  open,
  onClose,
  onUnlocked,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setPassword('');
      setShowPassword(false);
      setErrorMessage(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMessage('Please enter the administrator password.');
      return;
    }
    if (!verifyRestrictedMenuPassword(password)) {
      setErrorMessage('Incorrect password. Access to restricted tools is denied.');
      return;
    }
    setErrorMessage(null);
    setPassword('');
    onUnlocked();
  };

  return (
    <div
      className="modal d-block"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.58)', zIndex: 1092 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="restricted-access-title"
    >
      <div className="modal-dialog modal-dialog-centered modal-sm">
        <div className="modal-content border-0 shadow-lg">
          <div className="modal-header py-2 px-3 bg-primary text-white">
            <h6
              id="restricted-access-title"
              className="modal-title fw-bold d-flex align-items-center gap-2 mb-0"
            >
              <Lock size={16} />
              <span>Admin Access Required</span>
            </h6>
            <button
              type="button"
              className="btn btn-sm btn-link text-white p-0"
              onClick={onClose}
              aria-label="Close password prompt"
            >
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="modal-body p-3">
              <p className="text-muted small mb-3">
                Enter the authorized administrator password to unlock system sync and backup tools.
              </p>

              <label htmlFor="restricted-password-input" className="form-label small fw-semibold mb-1">
                Administrator Password
              </label>
              <div className="input-group input-group-sm">
                <input
                  ref={inputRef}
                  id="restricted-password-input"
                  type={showPassword ? 'text' : 'password'}
                  className={`form-control ${errorMessage ? 'is-invalid' : ''}`}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Enter password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>

              {errorMessage && (
                <div className="text-danger small mt-2" role="alert">
                  {errorMessage}
                </div>
              )}
            </div>

            <div className="modal-footer py-2 px-3 bg-light">
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1"
              >
                <ShieldCheck size={14} />
                <span>Unlock</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
