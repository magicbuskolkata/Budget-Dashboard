import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Mail, X } from 'lucide-react';
import {
  buildGmailComposeUrl,
  buildMailtoUrl,
  buildOutlookComposeUrl,
  type EmailPayload,
} from '../utils/exportUtils';

interface EmailExportModalProps {
  payload: EmailPayload | null;
  onClose: () => void;
}

export const EmailExportModal: React.FC<EmailExportModalProps> = ({ payload, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!payload) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${payload.subject}\n\n${payload.body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="modal d-block"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1090 }}
      role="dialog"
      aria-modal="true"
    >
      <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content border-0 shadow-lg">
          <div className="modal-header py-2 px-3 bg-primary text-white">
            <h6 className="modal-title fw-bold d-flex align-items-center gap-2 mb-0">
              <Mail size={16} />
              <span>Email Report Summary</span>
            </h6>
            <button
              type="button"
              className="btn btn-sm btn-link text-white p-0"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
          <div className="modal-body p-3">
            <div className="mb-2">
              <label className="form-label fw-semibold small text-secondary mb-1">Subject</label>
              <input type="text" className="form-control form-control-sm" value={payload.subject} readOnly />
            </div>
            <div className="mb-3">
              <label className="form-label fw-semibold small text-secondary mb-1">
                Formatted Report Body (Annual Metrics)
              </label>
              <textarea
                className="form-control form-control-sm font-monospace"
                rows={10}
                value={payload.body}
                readOnly
                style={{ fontSize: '0.75rem' }}
              />
            </div>

            <div className="d-flex flex-wrap gap-2">
              <a
                href={buildOutlookComposeUrl(payload)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1"
              >
                <ExternalLink size={14} />
                <span>Open in Outlook Web</span>
              </a>
              <a
                href={buildGmailComposeUrl(payload)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
              >
                <ExternalLink size={14} />
                <span>Open in Gmail</span>
              </a>
              <a
                href={buildMailtoUrl(payload)}
                className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
              >
                <Mail size={14} />
                <span>Default Email App</span>
              </a>
              <button
                type="button"
                className="btn btn-outline-success btn-sm d-inline-flex align-items-center gap-1 ms-auto"
                onClick={handleCopy}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copied to Clipboard' : 'Copy Summary'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
