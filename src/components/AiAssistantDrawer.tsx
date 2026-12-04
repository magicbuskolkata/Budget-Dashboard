import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BarChart3,
  BookOpen,
  Bot,
  Check,
  Copy,
  FileText,
  Loader2,
  Mail,
  Maximize2,
  MessageSquareText,
  Minimize2,
  RotateCcw,
  TrendingUp,
  X,
} from 'lucide-react';
import type { ProcessedBudgetRow } from '../types/budget';
import { generateLocalAssistantReply } from '../utils/localAssistant';
import { MarkdownMessage } from './MarkdownMessage';

interface AiAssistantDrawerProps {
  allRows: ProcessedBudgetRow[];
  dashboardRows: ProcessedBudgetRow[];
  monthColumns: string[];
  dashboardActiveMonths: string[];
  showingAllProjects: boolean;
  activeLabel: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  isError?: boolean;
}

interface PromptStarter {
  title: string;
  prompt: string;
  icon: React.ReactNode;
}

const PROMPT_STARTERS: PromptStarter[] = [
  {
    title: 'Executive Summary',
    prompt: 'Give me an executive summary of total budget, actual spend, variance, and utilization.',
    icon: <BarChart3 size={15} />,
  },
  {
    title: 'Regional & Risk View',
    prompt: 'Compare performance across regions and highlight the top 5 highest-risk projects.',
    icon: <TrendingUp size={15} />,
  },
  {
    title: 'Underspend & Overspend',
    prompt: 'Which budget lines have the largest underspending and overspending?',
    icon: <FileText size={15} />,
  },
  {
    title: 'Draft Funder Email',
    prompt: 'Draft a concise variance update email to funders explaining Open PO commitments.',
    icon: <Mail size={15} />,
  },
  {
    title: 'Burn Rate Forecast',
    prompt: 'Analyze monthly spending trends and calculate remaining monthly burn rate needed.',
    icon: <TrendingUp size={15} />,
  },
  {
    title: 'India CSR Rules',
    prompt: 'What are India CSR compliance rules under Section 135 for unspent funds?',
    icon: <BookOpen size={15} />,
  },
];

export const AiAssistantDrawer: React.FC<AiAssistantDrawerProps> = ({
  allRows,
  dashboardRows,
  monthColumns,
  dashboardActiveMonths,
  showingAllProjects,
  activeLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const msgEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    setTimeout(() => msgEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
  };

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 128)}px`;
  }, [input]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // clipboard permission unavailable
    }
  };

  const handleSend = (override?: string) => {
    const question = (override ?? input).trim();
    if (!question || isLoading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: question,
    };

    const history = messages
      .filter((m) => !m.isError)
      .slice(-12)
      .map((m) => ({
        role: m.role === 'user' ? ('user' as const) : ('model' as const),
        text: m.text,
      }));

    setMessages((prev) => [...prev, userMsg]);
    if (!override) setInput('');
    setIsLoading(true);
    scrollToBottom();

    // Run 100% locally in-browser without any external API calls or API keys
    setTimeout(() => {
      try {
        const answer = generateLocalAssistantReply({
          question,
          history,
          allRows,
          dashboardRows,
          monthColumns,
          dashboardActiveMonths,
          showingAllProjects,
          activeLabel,
        });

        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: 'bot',
            text: answer,
          },
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to analyze financial question.';
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'bot',
            text: `**Unable to complete analysis:** ${msg}`,
            isError: true,
          },
        ]);
      } finally {
        setIsLoading(false);
        scrollToBottom();
      }
    }, 30);
  };

  const handleClear = () => {
    setMessages([]);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className="mb-ai-launcher mb-no-print"
          onClick={() => setOpen(true)}
          aria-label="Open Budget AI Assistant"
        >
          <span className="mb-ai-launcher-icon" aria-hidden="true">
            <MessageSquareText size={17} />
          </span>
          <span>Budget AI</span>
        </button>
      )}

      {open && (
        <>
          <div
            className="mb-ai-backdrop mb-no-print"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          <aside
            className={`mb-ai-drawer mb-no-print ${expanded ? 'expanded' : ''}`}
            role="dialog"
            aria-label="Budget AI Assistant"
          >
            {/* Header */}
            <div className="mb-ai-drawer-header">
              <div className="d-flex align-items-center gap-2 min-width-0">
                <div className="mb-ai-avatar" aria-hidden="true">
                  <Bot size={18} />
                </div>
                <div className="text-truncate">
                  <div className="fw-bold text-dark mb-heading" style={{ fontSize: '0.95rem', lineHeight: 1.2 }}>
                    Budget AI Assistant
                  </div>
                  <div className="text-muted text-truncate" style={{ fontSize: '0.73rem' }}>
                    Local financial analyst · Magic Bus India Foundation
                  </div>
                </div>
              </div>

              <div className="d-flex align-items-center gap-1 flex-shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    className="mb-ai-icon-btn"
                    onClick={handleClear}
                    disabled={isLoading}
                    aria-label="New conversation"
                    title="New conversation"
                  >
                    <RotateCcw size={15} />
                  </button>
                )}

                <button
                  type="button"
                  className="mb-ai-icon-btn d-none d-md-inline-flex"
                  onClick={() => setExpanded((v) => !v)}
                  aria-label={expanded ? 'Compact assistant drawer' : 'Expand assistant drawer'}
                  title={expanded ? 'Compact width' : 'Wide view'}
                >
                  {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>

                <button
                  type="button"
                  className="mb-ai-icon-btn"
                  onClick={() => setOpen(false)}
                  aria-label="Close Budget AI Assistant"
                  title="Close"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {/* Clean Typographic Context Strip */}
            <div className="mb-ai-context-strip">
              {allRows.length > 0 ? (
                <>
                  <span>{showingAllProjects ? 'All Projects' : 'Listed Active Projects'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{allRows.length.toLocaleString('en-IN')} rows loaded</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{dashboardRows.length.toLocaleString('en-IN')} in Dashboard</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-truncate">{activeLabel}</span>
                </>
              ) : (
                <>
                  <span>No workbook loaded yet</span>
                  <span aria-hidden="true">·</span>
                  <span>Local Q&amp;A, CSR compliance, and drafting ready</span>
                </>
              )}
            </div>

            {/* Conversation Stream */}
            <div className="mb-ai-stream">
              {messages.length === 0 ? (
                <div className="mb-ai-empty">
                  <div className="mb-ai-empty-hero">
                    <div className="mb-ai-empty-mark" aria-hidden="true">
                      <Bot size={22} />
                    </div>
                    <h6 className="fw-bold text-dark mb-1 mb-heading" style={{ fontSize: '1.02rem' }}>
                      Ask anything about your budgets or finance
                    </h6>
                    <p className="text-muted mb-0" style={{ fontSize: '0.82rem', lineHeight: 1.5 }}>
                      Analyze loaded budgets, compare regions and funders, look up any Project ID, forecast burn rates, or draft funder emails — runs 100% locally with no API key required.
                    </p>
                  </div>

                  <div className="mb-ai-starter-grid">
                    {PROMPT_STARTERS.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        disabled={isLoading}
                        className="mb-ai-starter-card"
                        onClick={() => handleSend(item.prompt)}
                      >
                        <div className="mb-ai-starter-title">
                          <span className="mb-ai-starter-icon" aria-hidden="true">
                            {item.icon}
                          </span>
                          <span>{item.title}</span>
                        </div>
                        <div className="mb-ai-starter-desc">{item.prompt}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="d-flex flex-column gap-3">
                  {messages.map((m) =>
                    m.role === 'user' ? (
                      <div key={m.id} className="mb-ai-msg-user">
                        {m.text}
                      </div>
                    ) : (
                      <div
                        key={m.id}
                        className={`mb-ai-msg-bot ${m.isError ? 'is-error' : ''}`}
                      >
                        <div className="mb-ai-msg-bot-label">
                          <Bot size={13} aria-hidden="true" />
                          <span>Budget AI</span>
                        </div>
                        <div className="mb-ai-msg-bot-body">
                          <MarkdownMessage text={m.text} />

                          {!m.isError && (
                            <div className="mt-2 pt-1 d-flex justify-content-end">
                              <button
                                type="button"
                                className="mb-ai-copy-btn"
                                onClick={() => handleCopy(m.id, m.text)}
                              >
                                {copiedId === m.id ? (
                                  <>
                                    <Check size={12} className="text-success" />
                                    <span className="text-success">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} />
                                    <span>Copy response</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ),
                  )}

                  {isLoading && (
                    <div className="mb-ai-msg-bot">
                      <div className="mb-ai-msg-bot-label">
                        <Loader2 size={13} className="spin text-primary" aria-hidden="true" />
                        <span>Analyzing</span>
                      </div>
                      <div className="text-muted small">
                        Calculating financial summary...
                      </div>
                    </div>
                  )}

                  <div ref={msgEndRef} />
                </div>
              )}
            </div>

            {/* Composer */}
            <div className="mb-ai-composer-wrap">
              <div className="mb-ai-composer-box">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  className="mb-ai-textarea"
                  placeholder="Ask anything — budgets, PR numbers, variance drivers, emails, formulas..."
                  value={input}
                  disabled={isLoading}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    } else if (e.key === 'Escape') {
                      setOpen(false);
                    }
                  }}
                />
                <button
                  type="button"
                  className="mb-ai-send-btn"
                  disabled={isLoading || !input.trim()}
                  onClick={() => handleSend()}
                  aria-label="Send message"
                >
                  {isLoading ? <Loader2 size={15} className="spin" /> : <ArrowUp size={16} />}
                </button>
              </div>
              <div className="mb-ai-composer-meta">
                <span>Enter to send · Shift + Enter for new line</span>
                <span>On-device analysis (No API required)</span>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
};
